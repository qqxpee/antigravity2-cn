'use strict';

/**
 * net_transport.js — 零依赖网络传输层（Phase 1）
 *
 * 仅依赖 Node.js 内置模块，完全不耦合 Electron。
 * 支持：
 * - proxy_config/config.json 与环境变量代理链解析（SOCKS5 / HTTP / HTTPS / 直连 / 可选镜像）
 * - 最小 RFC 1928 SOCKS5 隧道（强制 ATYP=0x03 远端域名解析，支持 RFC 1929 用户名密码认证）
 * - 最小 HTTP CONNECT 隧道（兼容 http:// 与 https:// 代理）
 * - 多通道级联拉取、301/302/307/308 重定向沿用当前通道、本地代理快速跳过与硬超时保护
 */

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const tls = require('node:tls');
const http = require('node:http');
const https = require('node:https');
const child_process = require('node:child_process');
const { URL } = require('node:url');

const DEFAULT_TIMEOUT_MS = 4000;
const DEFAULT_LOCAL_PROXY_TIMEOUT_MS = 500;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_MAX_BYTES = 50 * 1024 * 1024;
const REDIRECT_CODES = new Set([301, 302, 307, 308]);
const SUPPORTED_PROXY_TYPES = new Set(['socks5', 'socks5h', 'http', 'https']);
const DEFAULT_PROXY_PORTS = { socks5: 1080, http: 80, https: 443 };
const SOCKS5_REPLY_MESSAGES = {
    0x01: '代理服务器内部错误',
    0x02: '代理规则拒绝连接',
    0x03: '目标网络不可达',
    0x04: '目标主机不可达',
    0x05: '目标拒绝连接',
    0x06: 'TTL 过期',
    0x07: '不支持的 SOCKS5 命令',
    0x08: '不支持的地址类型'
};

function stripBrackets(host) {
    if (typeof host !== 'string') return '';
    return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function isLocalHost(host) {
    const h = stripBrackets(String(host || '').trim()).toLowerCase();
    return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h.startsWith('127.');
}

function normalizeProxyType(rawType) {
    const t = String(rawType || '').trim().toLowerCase();
    if (!SUPPORTED_PROXY_TYPES.has(t)) return null;
    return t === 'socks5h' ? 'socks5' : t;
}

function formatHostForUrl(host) {
    return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

function buildProxyLabel(source, proxy) {
    return `${source} (${proxy.type}://${formatHostForUrl(proxy.host)}:${proxy.port})`;
}

function readJsonIfExists(filePath) {
    if (!filePath) return null;
    let raw;
    try {
        raw = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
        if (err && err.code === 'ENOENT') return null;
        return null;
    }
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        // 配置文件损坏时跳过该来源，降级至环境变量/直连，避免阻断自更新
        return null;
    }
}

function parseProxyObject(proxyObj, source) {
    if (!proxyObj || typeof proxyObj !== 'object') return null;
    const type = normalizeProxyType(proxyObj.type);
    const host = stripBrackets(String(proxyObj.host || '').trim());
    const port = Number(proxyObj.port);
    if (!type || !host || !Number.isInteger(port) || port < 1 || port > 65535) {
        return null;
    }
    const username = typeof proxyObj.username === 'string' && proxyObj.username.length > 0
        ? proxyObj.username
        : '';
    const password = typeof proxyObj.password === 'string' ? proxyObj.password : '';
    const entry = { kind: 'proxy', type, host, port, username, password, source };
    entry.label = buildProxyLabel(source, entry);
    return entry;
}

function parseProxyUrl(rawValue, source) {
    if (typeof rawValue !== 'string') return null;
    const trimmed = rawValue.trim();
    if (!trimmed) return null;
    let parsed;
    try {
        parsed = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`);
    } catch {
        return null;
    }
    const type = normalizeProxyType(parsed.protocol.replace(/:$/, ''));
    const host = stripBrackets(parsed.hostname || '');
    if (!type || !host) return null;
    const port = parsed.port ? Number(parsed.port) : DEFAULT_PROXY_PORTS[type];
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    let username = '';
    let password = '';
    try {
        username = parsed.username ? decodeURIComponent(parsed.username) : '';
        password = parsed.password ? decodeURIComponent(parsed.password) : '';
    } catch {
        username = parsed.username || '';
        password = parsed.password || '';
    }
    const entry = { kind: 'proxy', type, host, port, username, password, source };
    entry.label = buildProxyLabel(source, entry);
    return entry;
}

function getEnvCaseInsensitive(envObj, targetKey) {
    if (!envObj || typeof envObj !== 'object') return '';
    const upper = targetKey.toUpperCase();
    // 优先匹配精确大写键，再回退忽略大小写扫描
    if (typeof envObj[upper] === 'string' && envObj[upper].trim()) {
        return envObj[upper].trim();
    }
    for (const [k, v] of Object.entries(envObj)) {
        if (k.toUpperCase() === upper && typeof v === 'string' && v.trim()) {
            return v.trim();
        }
    }
    return '';
}

function normalizeMirrorBase(rawValue) {
    if (typeof rawValue !== 'string') return null;
    const trimmed = rawValue.trim();
    if (!trimmed) return null;
    const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const probe = new URL(candidate.replace('{url}', 'https://example.com/'));
        if (probe.protocol !== 'http:' && probe.protocol !== 'https:') return null;
        if (!probe.hostname) return null;
        return candidate;
    } catch {
        return null;
    }
}

function parseWindowsProxyServer(rawServer) {
    if (typeof rawServer !== 'string') return [];
    const trimmed = rawServer.trim();
    if (!trimmed) return [];
    const entries = [];
    if (trimmed.includes('=')) {
        const byScheme = Object.create(null);
        for (const part of trimmed.split(';')) {
            const eqIdx = part.indexOf('=');
            if (eqIdx === -1) continue;
            const k = part.slice(0, eqIdx).trim().toLowerCase();
            const v = part.slice(eqIdx + 1).trim();
            if (k && v && !byScheme[k]) byScheme[k] = v;
        }
        const ordered = [
            ['https', 'http://'],
            ['http', 'http://'],
            ['socks5', 'socks5://'],
            ['socks', 'socks5://']
        ];
        for (const [key, defaultPrefix] of ordered) {
            const rawVal = byScheme[key];
            if (!rawVal) continue;
            const candidate = rawVal.includes('://') ? rawVal : (defaultPrefix + rawVal);
            const parsed = parseProxyUrl(candidate, 'system_proxy');
            if (parsed) entries.push(parsed);
        }
        return entries;
    }
    const single = parseProxyUrl(trimmed, 'system_proxy');
    return single ? [single] : [];
}

function parseWindowsRegQuery(output) {
    if (typeof output !== 'string' || !output.trim()) return [];
    const enableMatch = output.match(/^\s*ProxyEnable\s+REG_DWORD\s+(0x[0-9a-f]+|\d+)\s*$/im);
    if (!enableMatch) return [];
    const rawEnable = enableMatch[1].toLowerCase();
    const enabled = rawEnable.startsWith('0x') ? parseInt(rawEnable, 16) : parseInt(rawEnable, 10);
    if (enabled !== 1) return [];
    const serverMatch = output.match(/^\s*ProxyServer\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/im);
    if (!serverMatch) return [];
    return parseWindowsProxyServer(serverMatch[1]);
}

function parseMacScutilProxy(output) {
    if (typeof output !== 'string' || !output.trim()) return [];
    const kv = Object.create(null);
    let depth = 0;
    for (const rawLine of output.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.endsWith('{')) {
            depth++;
            continue;
        }
        if (line === '}') {
            if (depth > 0) depth--;
            continue;
        }
        if (depth !== 1) continue;
        const sep = line.indexOf(':');
        if (sep === -1) continue;
        const k = line.slice(0, sep).trim();
        const v = line.slice(sep + 1).trim();
        if (k) kv[k] = v;
    }
    const entries = [];
    const pushIfEnabled = (enableKey, hostKey, portKey, type) => {
        if (kv[enableKey] !== '1') return;
        const host = stripBrackets(kv[hostKey] || '');
        const port = kv[portKey] ? Number(kv[portKey]) : DEFAULT_PROXY_PORTS[type];
        if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return;
        const parsed = parseProxyObject({ type, host, port }, 'system_proxy');
        if (parsed) entries.push(parsed);
    };
    // macOS HTTPSProxy 为用于 HTTPS 流量的 HTTP CONNECT 代理
    pushIfEnabled('HTTPSEnable', 'HTTPSProxy', 'HTTPSPort', 'http');
    pushIfEnabled('HTTPEnable', 'HTTPProxy', 'HTTPPort', 'http');
    pushIfEnabled('SOCKSEnable', 'SOCKSProxy', 'SOCKSPort', 'socks5');
    return entries;
}

function detectSystemProxies({
    platform = process.platform,
    execFileSyncFn = child_process.execFileSync
} = {}) {
    try {
        if (platform === 'win32') {
            const out = execFileSyncFn('reg', [
                'query',
                'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
            ], {
                encoding: 'utf8',
                timeout: 1500,
                windowsHide: true,
                stdio: ['ignore', 'pipe', 'ignore']
            });
            return parseWindowsRegQuery(out);
        }
        if (platform === 'darwin') {
            const out = execFileSyncFn('scutil', ['--proxy'], {
                encoding: 'utf8',
                timeout: 1500,
                stdio: ['ignore', 'pipe', 'ignore']
            });
            return parseMacScutilProxy(out);
        }
    } catch {
        // 系统代理查询工具不可用或超时时安全回退为空，避免阻断后续直连/镜像通道
        return [];
    }
    return [];
}

function resolveTransportChain({
    repoRoot,
    installDir,
    env,
    systemProxies,
    updateChannel = 'auto',
    updateMirrorUrl = '',
    updateProxyUrl = ''
} = {}) {
    const mode = typeof updateChannel === 'string' ? updateChannel.trim().toLowerCase() : 'auto';
    if (mode === 'direct') {
        return [{ kind: 'direct', label: 'direct (forced)' }];
    }
    if (mode === 'mirror') {
        const mirrorBase = normalizeMirrorBase(updateMirrorUrl);
        if (!mirrorBase) return [];
        return [{
            kind: 'mirror',
            mirrorBase,
            label: `mirror (${mirrorBase})`
        }];
    }
    if (mode === 'proxy') {
        const customProxy = parseProxyUrl(updateProxyUrl, 'custom_proxy');
        if (!customProxy) return [];
        return [customProxy];
    }

    const chain = [];
    const seenProxies = new Set();
    const addProxy = (entry) => {
        if (!entry) return;
        const key = `${entry.type}|${entry.host.toLowerCase()}|${entry.port}|${entry.username}`;
        if (seenProxies.has(key)) return;
        seenProxies.add(key);
        chain.push(entry);
    };

    // 1. 优先读取 <repoRoot>/proxy_config/config.json，不存在则尝试 <installDir>/config.json
    let configData = null;
    let configSource = null;
    if (repoRoot) {
        const repoConfigPath = path.join(repoRoot, 'proxy_config', 'config.json');
        if (fs.existsSync(repoConfigPath)) {
            configData = readJsonIfExists(repoConfigPath);
            configSource = 'proxy_config';
        }
    }
    if (!configData && installDir) {
        const installConfigPath = path.join(installDir, 'config.json');
        if (fs.existsSync(installConfigPath)) {
            configData = readJsonIfExists(installConfigPath);
            configSource = 'install_config';
        }
    }
    if (configData && configData.proxy) {
        addProxy(parseProxyObject(configData.proxy, configSource));
    }

    // 2. 环境变量 HTTPS_PROXY / HTTP_PROXY / ALL_PROXY（忽略大小写）
    const envSource = env !== undefined ? env : process.env;
    for (const key of ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY']) {
        const raw = getEnvCaseInsensitive(envSource, key);
        if (raw) {
            addProxy(parseProxyUrl(raw, `env:${key}`));
        }
    }

    // 2.5 操作系统系统代理（Windows Internet Settings 注册表 / macOS scutil --proxy）
    const sysList = systemProxies !== undefined ? systemProxies : detectSystemProxies();
    if (Array.isArray(sysList)) {
        for (const item of sysList) {
            if (typeof item === 'string') {
                addProxy(parseProxyUrl(item, 'system_proxy'));
            } else if (item && item.kind === 'proxy') {
                addProxy(item);
            } else if (item && typeof item === 'object') {
                addProxy(parseProxyObject(item, 'system_proxy'));
            }
        }
    }

    // 3. 直连
    chain.push({ kind: 'direct', label: 'direct' });

    // 4. 可选镜像（仅显式允许且列表非空时追加在末尾）
    const updates = configData && configData.updates;
    if (updates && updates.allow_insecure_mirrors === true && Array.isArray(updates.mirrors) && updates.mirrors.length > 0) {
        const seenMirrors = new Set();
        for (const item of updates.mirrors) {
            if (typeof item !== 'string') continue;
            const trimmed = item.trim();
            if (!trimmed || seenMirrors.has(trimmed)) continue;
            try {
                const probe = new URL(trimmed.replace('{url}', 'https://example.com/'));
                if (probe.protocol !== 'http:' && probe.protocol !== 'https:') continue;
            } catch {
                continue;
            }
            seenMirrors.add(trimmed);
            chain.push({
                kind: 'mirror',
                mirrorBase: trimmed,
                label: `mirror (${trimmed})`
            });
        }
    }

    return chain;
}

function rewriteMirrorUrl(mirrorBase, targetUrl) {
    if (mirrorBase.includes('{url}')) {
        return mirrorBase.split('{url}').join(targetUrl);
    }
    return `${mirrorBase.replace(/\/+$/, '')}/${targetUrl}`;
}

function makeError(message, code, statusCode) {
    const err = new Error(message);
    if (code) err.code = code;
    if (statusCode) err.statusCode = statusCode;
    return err;
}

function getRemainingMs(deadlineAt, totalTimeoutMs) {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 0) {
        throw makeError(`请求超时 (${totalTimeoutMs}ms)`, 'ETIMEDOUT');
    }
    return remaining;
}

/**
 * 轻量级缓冲读取器：确保握手阶段精确消费字节，并在 detach() 时把多余字节 unshift 回 socket。
 */
function createSocketReader(socket) {
    let buffer = Buffer.alloc(0);
    let closedErr = null;
    let waiter = null;

    const flushWaiter = () => {
        if (!waiter) return;
        if (waiter.mode === 'exact') {
            if (buffer.length >= waiter.length) {
                const chunk = buffer.subarray(0, waiter.length);
                buffer = buffer.subarray(waiter.length);
                const { resolve, timer } = waiter;
                waiter = null;
                clearTimeout(timer);
                resolve(chunk);
                return;
            }
        } else if (waiter.mode === 'until') {
            const idx = buffer.indexOf(waiter.delimiter);
            if (idx !== -1) {
                const end = idx + waiter.delimiter.length;
                const chunk = buffer.subarray(0, end);
                buffer = buffer.subarray(end);
                const { resolve, timer } = waiter;
                waiter = null;
                clearTimeout(timer);
                resolve(chunk);
                return;
            }
            if (buffer.length > waiter.maxBytes) {
                const { reject, timer } = waiter;
                waiter = null;
                clearTimeout(timer);
                reject(makeError(`代理响应头超过上限 (${waiter.maxBytes} 字节)`, 'EPROTO'));
                return;
            }
        }
        if (closedErr) {
            const { reject, timer } = waiter;
            waiter = null;
            clearTimeout(timer);
            reject(closedErr);
        }
    };

    const onData = (chunk) => {
        buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
        flushWaiter();
    };
    const onError = (err) => {
        if (!closedErr) closedErr = err;
        flushWaiter();
    };
    const onEnd = () => {
        if (!closedErr) closedErr = makeError('代理连接在握手完成前关闭', 'ECONNRESET');
        flushWaiter();
    };
    const onClose = () => {
        if (!closedErr) closedErr = makeError('代理连接已关闭', 'ECONNRESET');
        flushWaiter();
    };

    socket.on('data', onData);
    socket.on('error', onError);
    socket.on('end', onEnd);
    socket.on('close', onClose);

    const readExact = (length, deadlineAt, totalTimeoutMs) => new Promise((resolve, reject) => {
        let remaining;
        try {
            remaining = getRemainingMs(deadlineAt, totalTimeoutMs);
        } catch (err) {
            reject(err);
            return;
        }
        if (buffer.length >= length) {
            const chunk = buffer.subarray(0, length);
            buffer = buffer.subarray(length);
            resolve(chunk);
            return;
        }
        if (closedErr) {
            reject(closedErr);
            return;
        }
        const timer = setTimeout(() => {
            if (waiter) {
                waiter = null;
                reject(makeError(`请求超时 (${totalTimeoutMs}ms)`, 'ETIMEDOUT'));
            }
        }, remaining);
        waiter = { mode: 'exact', length, resolve, reject, timer };
    });

    const readUntil = (delimiter, maxBytes, deadlineAt, totalTimeoutMs) => new Promise((resolve, reject) => {
        let remaining;
        try {
            remaining = getRemainingMs(deadlineAt, totalTimeoutMs);
        } catch (err) {
            reject(err);
            return;
        }
        const idx = buffer.indexOf(delimiter);
        if (idx !== -1) {
            const end = idx + delimiter.length;
            const chunk = buffer.subarray(0, end);
            buffer = buffer.subarray(end);
            resolve(chunk);
            return;
        }
        if (buffer.length > maxBytes) {
            reject(makeError(`代理响应头超过上限 (${maxBytes} 字节)`, 'EPROTO'));
            return;
        }
        if (closedErr) {
            reject(closedErr);
            return;
        }
        const timer = setTimeout(() => {
            if (waiter) {
                waiter = null;
                reject(makeError(`请求超时 (${totalTimeoutMs}ms)`, 'ETIMEDOUT'));
            }
        }, remaining);
        waiter = { mode: 'until', delimiter, maxBytes, resolve, reject, timer };
    });

    const detach = () => {
        if (waiter) {
            clearTimeout(waiter.timer);
            waiter = null;
        }
        socket.removeListener('data', onData);
        socket.removeListener('error', onError);
        socket.removeListener('end', onEnd);
        socket.removeListener('close', onClose);
        if (buffer.length > 0 && !socket.destroyed) {
            const leftover = buffer;
            buffer = Buffer.alloc(0);
            socket.unshift(leftover);
        }
    };

    return { readExact, readUntil, detach };
}

function connectTcp({ host, port, deadlineAt, totalTimeoutMs, localProxyTimeoutMs, isLocalProxy }) {
    return new Promise((resolve, reject) => {
        let remaining;
        try {
            remaining = getRemainingMs(deadlineAt, totalTimeoutMs);
        } catch (err) {
            reject(err);
            return;
        }
        const connectBudget = isLocalProxy ? Math.min(remaining, localProxyTimeoutMs) : remaining;
        const socket = net.connect({ host, port });
        let settled = false;

        const finish = (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            socket.removeListener('connect', onConnect);
            socket.removeListener('error', onError);
            if (err) {
                socket.destroy();
                reject(err);
            } else {
                resolve(socket);
            }
        };

        const onConnect = () => finish(null);
        const onError = (err) => {
            if (isLocalProxy && err && err.code === 'ECONNREFUSED') {
                finish(makeError(`本地代理 ${formatHostForUrl(host)}:${port} 未运行`, 'ECONNREFUSED'));
                return;
            }
            finish(makeError(
                `连接 ${formatHostForUrl(host)}:${port} 失败: ${(err && (err.code || err.message)) || '未知错误'}`,
                err && err.code
            ));
        };

        const timer = setTimeout(() => {
            if (isLocalProxy && connectBudget <= localProxyTimeoutMs) {
                // Windows 回环端口未监听时 TCP SYN 重试可能耗时 >1s，此处在 500ms 内快速判定未运行
                finish(makeError(`本地代理 ${formatHostForUrl(host)}:${port} 未运行`, 'ECONNREFUSED'));
            } else {
                finish(makeError(`请求超时 (${totalTimeoutMs}ms)`, 'ETIMEDOUT'));
            }
        }, connectBudget);

        socket.once('connect', onConnect);
        socket.once('error', onError);
    });
}

function upgradeToTls(socket, servername, deadlineAt, totalTimeoutMs, tlsOptions) {
    return new Promise((resolve, reject) => {
        let remaining;
        try {
            remaining = getRemainingMs(deadlineAt, totalTimeoutMs);
        } catch (err) {
            socket.destroy();
            reject(err);
            return;
        }
        const tlsOpts = Object.assign({}, tlsOptions || {}, { socket });
        if (servername && net.isIP(servername) === 0) {
            tlsOpts.servername = servername;
        }
        const tlsSocket = tls.connect(tlsOpts);
        let settled = false;

        const finish = (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            tlsSocket.removeListener('secureConnect', onSecure);
            tlsSocket.removeListener('error', onError);
            if (err) {
                tlsSocket.destroy();
                reject(err);
            } else {
                resolve(tlsSocket);
            }
        };

        const onSecure = () => finish(null);
        const onError = (err) => finish(makeError(
            `TLS 握手失败 (${servername}): ${(err && (err.code || err.message)) || '未知错误'}`,
            err && err.code
        ));
        const timer = setTimeout(() => {
            finish(makeError(`请求超时 (${totalTimeoutMs}ms)`, 'ETIMEDOUT'));
        }, remaining);

        tlsSocket.once('secureConnect', onSecure);
        tlsSocket.once('error', onError);
    });
}

async function openSocks5Tunnel(proxy, targetHost, targetPort, deadlineAt, opts) {
    const cleanHost = stripBrackets(targetHost);
    const hostBuf = Buffer.from(cleanHost, 'utf8');
    if (hostBuf.length === 0 || hostBuf.length > 255) {
        throw makeError(`无效的目标域名: ${targetHost}`, 'EINVAL');
    }

    const socket = await connectTcp({
        host: proxy.host,
        port: proxy.port,
        deadlineAt,
        totalTimeoutMs: opts.timeoutMs,
        localProxyTimeoutMs: opts.localProxyTimeoutMs,
        isLocalProxy: isLocalHost(proxy.host)
    });
    const reader = createSocketReader(socket);

    try {
        // 1. 协商认证方式 (RFC 1928 §3)
        const hasAuth = Boolean(proxy.username);
        const greeting = hasAuth
            ? Buffer.from([0x05, 0x02, 0x00, 0x02])
            : Buffer.from([0x05, 0x01, 0x00]);
        socket.write(greeting);

        const greetResp = await reader.readExact(2, deadlineAt, opts.timeoutMs);
        if (greetResp[0] !== 0x05) {
            throw makeError(`SOCKS5 协议版本异常: 0x${greetResp[0].toString(16)}`, 'EPROTO');
        }
        const chosenMethod = greetResp[1];
        if (chosenMethod === 0xFF) {
            throw makeError('SOCKS5 代理拒绝所有认证方式', 'EACCES');
        }
        if (chosenMethod === 0x02) {
            if (!hasAuth) {
                throw makeError('SOCKS5 代理需要用户名密码认证', 'EACCES');
            }
            const userBuf = Buffer.from(proxy.username, 'utf8');
            const passBuf = Buffer.from(proxy.password || '', 'utf8');
            if (userBuf.length > 255 || passBuf.length > 255) {
                throw makeError('SOCKS5 用户名或密码超过 255 字节', 'EINVAL');
            }
            const authPacket = Buffer.concat([
                Buffer.from([0x01, userBuf.length]),
                userBuf,
                Buffer.from([passBuf.length]),
                passBuf
            ]);
            socket.write(authPacket);
            const authResp = await reader.readExact(2, deadlineAt, opts.timeoutMs);
            if (authResp[1] !== 0x00) {
                throw makeError(`SOCKS5 用户名密码认证失败 (status=0x${authResp[1].toString(16)})`, 'EACCES');
            }
        } else if (chosenMethod !== 0x00) {
            throw makeError(`SOCKS5 代理返回不支持的认证方式: 0x${chosenMethod.toString(16)}`, 'EPROTO');
        }

        // 2. 发送 CONNECT 请求，强制 ATYP=0x03 域名解析（防本地 DNS 污染）
        const connectReq = Buffer.alloc(7 + hostBuf.length);
        connectReq[0] = 0x05; // VER
        connectReq[1] = 0x01; // CMD = CONNECT
        connectReq[2] = 0x00; // RSV
        connectReq[3] = 0x03; // ATYP = DOMAINNAME
        connectReq[4] = hostBuf.length;
        hostBuf.copy(connectReq, 5);
        connectReq.writeUInt16BE(targetPort, 5 + hostBuf.length);
        socket.write(connectReq);

        const head = await reader.readExact(4, deadlineAt, opts.timeoutMs);
        if (head[0] !== 0x05) {
            throw makeError(`SOCKS5 CONNECT 响应版本异常: 0x${head[0].toString(16)}`, 'EPROTO');
        }
        if (head[1] !== 0x00) {
            const detail = SOCKS5_REPLY_MESSAGES[head[1]] || `错误码 0x${head[1].toString(16)}`;
            throw makeError(`SOCKS5 CONNECT 失败: ${detail}`, 'ECONNREFUSED');
        }

        // 消费 BND.ADDR + BND.PORT
        const atyp = head[3];
        if (atyp === 0x01) {
            await reader.readExact(6, deadlineAt, opts.timeoutMs);
        } else if (atyp === 0x03) {
            const lenBuf = await reader.readExact(1, deadlineAt, opts.timeoutMs);
            await reader.readExact(lenBuf[0] + 2, deadlineAt, opts.timeoutMs);
        } else if (atyp === 0x04) {
            await reader.readExact(18, deadlineAt, opts.timeoutMs);
        } else {
            throw makeError(`SOCKS5 CONNECT 响应地址类型异常: 0x${atyp.toString(16)}`, 'EPROTO');
        }

        reader.detach();
        return socket;
    } catch (err) {
        reader.detach();
        socket.destroy();
        throw err;
    }
}

function buildProxyAuthHeader(proxy) {
    if (!proxy.username) return null;
    const token = Buffer.from(`${proxy.username}:${proxy.password || ''}`, 'utf8').toString('base64');
    return `Basic ${token}`;
}

async function openHttpConnectTunnel(proxy, targetHost, targetPort, deadlineAt, opts) {
    let socket = await connectTcp({
        host: proxy.host,
        port: proxy.port,
        deadlineAt,
        totalTimeoutMs: opts.timeoutMs,
        localProxyTimeoutMs: opts.localProxyTimeoutMs,
        isLocalProxy: isLocalHost(proxy.host)
    });
    if (proxy.type === 'https') {
        socket = await upgradeToTls(socket, proxy.host, deadlineAt, opts.timeoutMs, opts.proxyTlsOptions);
    }

    const reader = createSocketReader(socket);
    try {
        const authority = `${formatHostForUrl(stripBrackets(targetHost))}:${targetPort}`;
        const lines = [
            `CONNECT ${authority} HTTP/1.1`,
            `Host: ${authority}`,
            'Proxy-Connection: Keep-Alive'
        ];
        const auth = buildProxyAuthHeader(proxy);
        if (auth) lines.push(`Proxy-Authorization: ${auth}`);
        socket.write(`${lines.join('\r\n')}\r\n\r\n`);

        const headerBuf = await reader.readUntil(Buffer.from('\r\n\r\n'), 16384, deadlineAt, opts.timeoutMs);
        const statusLine = headerBuf.toString('latin1').split('\r\n')[0] || '';
        const match = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine);
        if (!match) {
            throw makeError(`HTTP CONNECT 响应异常: ${statusLine}`, 'EPROTO');
        }
        const code = Number(match[1]);
        if (code !== 200) {
            const tunnelErr = makeError(`HTTP CONNECT 隧道建立失败: HTTP ${code}`, 'ECONNREFUSED');
            tunnelErr.isProxyTunnelError = true;
            tunnelErr.proxyStatusCode = code;
            throw tunnelErr;
        }

        reader.detach();
        return socket;
    } catch (err) {
        reader.detach();
        socket.destroy();
        throw err;
    }
}

async function performSingleHop(urlObj, transport, opts, deadlineAt) {
    const isHttps = urlObj.protocol === 'https:';
    const targetHost = stripBrackets(urlObj.hostname);
    const targetPort = urlObj.port ? Number(urlObj.port) : (isHttps ? 443 : 80);
    const reqPath = `${urlObj.pathname || '/'}${urlObj.search || ''}`;

    const headers = Object.assign({
        'Host': urlObj.host,
        'User-Agent': 'antigravity2-cn-updater',
        'Accept': '*/*',
        'Connection': 'close'
    }, opts.headers || {});

    let reqModule = isHttps ? https : http;
    let requestOptions = {
        hostname: targetHost,
        port: targetPort,
        path: reqPath,
        method: 'GET',
        headers,
        agent: false
    };
    let prebuiltSocket = null;

    if (transport.kind === 'proxy') {
        if (transport.type === 'socks5') {
            const rawSocket = await openSocks5Tunnel(transport, targetHost, targetPort, deadlineAt, opts);
            prebuiltSocket = isHttps
                ? await upgradeToTls(rawSocket, targetHost, deadlineAt, opts.timeoutMs, opts.tlsOptions)
                : rawSocket;
            requestOptions.agent = null;
            requestOptions.createConnection = () => prebuiltSocket;
        } else if (isHttps) {
            const rawSocket = await openHttpConnectTunnel(transport, targetHost, targetPort, deadlineAt, opts);
            prebuiltSocket = await upgradeToTls(rawSocket, targetHost, deadlineAt, opts.timeoutMs, opts.tlsOptions);
            requestOptions.agent = null;
            requestOptions.createConnection = () => prebuiltSocket;
        } else {
            // 明文 HTTP 目标经由 HTTP/HTTPS 正向代理（绝对 URI 形式）
            let proxySocket = await connectTcp({
                host: transport.host,
                port: transport.port,
                deadlineAt,
                totalTimeoutMs: opts.timeoutMs,
                localProxyTimeoutMs: opts.localProxyTimeoutMs,
                isLocalProxy: isLocalHost(transport.host)
            });
            if (transport.type === 'https') {
                proxySocket = await upgradeToTls(proxySocket, transport.host, deadlineAt, opts.timeoutMs, opts.proxyTlsOptions);
            }
            prebuiltSocket = proxySocket;
            reqModule = http;
            const auth = buildProxyAuthHeader(transport);
            const fwdHeaders = Object.assign({}, headers, { Host: urlObj.host });
            if (auth) fwdHeaders['Proxy-Authorization'] = auth;
            requestOptions = {
                hostname: transport.host,
                port: transport.port,
                path: urlObj.href,
                method: 'GET',
                headers: fwdHeaders,
                agent: null,
                createConnection: () => prebuiltSocket
            };
        }
    } else if (isHttps && opts.tlsOptions) {
        Object.assign(requestOptions, opts.tlsOptions);
    }

    return new Promise((resolve, reject) => {
        let remaining;
        try {
            remaining = getRemainingMs(deadlineAt, opts.timeoutMs);
        } catch (err) {
            if (prebuiltSocket && !prebuiltSocket.destroyed) prebuiltSocket.destroy();
            reject(err);
            return;
        }

        let settled = false;
        let req;
        let activeRes = null;

        const finish = (err, result) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (err) {
                if (activeRes) activeRes.destroy();
                if (req) req.destroy();
                if (prebuiltSocket && !prebuiltSocket.destroyed) prebuiltSocket.destroy();
                reject(err);
            } else {
                resolve(result);
            }
        };

        const timer = setTimeout(() => {
            finish(makeError(`请求超时 (${opts.timeoutMs}ms)`, 'ETIMEDOUT'));
        }, remaining);

        try {
            req = reqModule.request(requestOptions, (res) => {
                activeRes = res;
                const statusCode = res.statusCode || 0;
                const location = res.headers && typeof res.headers.location === 'string'
                    ? res.headers.location
                    : null;

                if (REDIRECT_CODES.has(statusCode)) {
                    res.on('error', () => {});
                    res.resume();
                    finish(null, { statusCode, location, buffer: null });
                    return;
                }

                const chunks = [];
                let totalBytes = 0;
                res.on('data', (chunk) => {
                    totalBytes += chunk.length;
                    if (totalBytes > opts.maxBytes) {
                        finish(makeError(`响应体积超过上限 (${opts.maxBytes} 字节)`, 'EMSGSIZE', statusCode));
                        return;
                    }
                    chunks.push(chunk);
                });
                res.on('end', () => {
                    finish(null, { statusCode, location, buffer: Buffer.concat(chunks, totalBytes) });
                });
                res.on('error', (err) => {
                    finish(makeError(`读取响应失败: ${(err && err.message) || '未知错误'}`, err && err.code, statusCode));
                });
            });
        } catch (err) {
            finish(makeError(`发起请求失败: ${(err && err.message) || '未知错误'}`, err && err.code));
            return;
        }

        req.on('error', (err) => {
            finish(makeError(`网络请求失败: ${(err && (err.code || err.message)) || '未知错误'}`, err && err.code));
        });
        req.end();
    });
}

async function fetchViaTransport(initialUrl, transport, opts) {
    const deadlineAt = Date.now() + opts.timeoutMs;
    let currentUrl = transport.kind === 'mirror'
        ? rewriteMirrorUrl(transport.mirrorBase, initialUrl)
        : initialUrl;

    for (let hop = 0; hop <= opts.maxRedirects; hop += 1) {
        let urlObj;
        try {
            urlObj = new URL(currentUrl);
        } catch {
            throw makeError(`无效的重定向目标地址: ${currentUrl}`, 'EINVAL');
        }
        if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
            throw makeError(`不支持的协议: ${urlObj.protocol}`, 'EINVAL');
        }

        const res = await performSingleHop(urlObj, transport, opts, deadlineAt);
        if (REDIRECT_CODES.has(res.statusCode)) {
            if (hop >= opts.maxRedirects) {
                throw makeError(`重定向次数超过上限 (${opts.maxRedirects})`, 'ELOOP', res.statusCode);
            }
            if (!res.location) {
                throw makeError(`HTTP ${res.statusCode} 重定向缺少 Location 响应头`, 'EPROTO', res.statusCode);
            }
            currentUrl = new URL(res.location, currentUrl).href;
            continue;
        }

        if (res.statusCode < 200 || res.statusCode >= 300) {
            throw makeError(`HTTP ${res.statusCode}`, 'EHTTP', res.statusCode);
        }

        return {
            buffer: res.buffer,
            statusCode: res.statusCode,
            finalUrl: currentUrl
        };
    }

    throw makeError(`重定向次数超过上限 (${opts.maxRedirects})`, 'ELOOP');
}

async function fetchBufferWithCascade(targetUrl, options = {}) {
    let parsedUrl;
    try {
        parsedUrl = new URL(String(targetUrl || ''));
    } catch {
        return {
            ok: false,
            buffer: null,
            statusCode: 0,
            transportLabel: null,
            error: `无效的请求地址: ${targetUrl}`,
            attempts: []
        };
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return {
            ok: false,
            buffer: null,
            statusCode: 0,
            transportLabel: null,
            error: `不支持的请求协议: ${parsedUrl.protocol}`,
            attempts: []
        };
    }

    const opts = {
        timeoutMs: Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
            ? options.timeoutMs
            : DEFAULT_TIMEOUT_MS,
        localProxyTimeoutMs: Number.isFinite(options.localProxyTimeoutMs) && options.localProxyTimeoutMs > 0
            ? options.localProxyTimeoutMs
            : DEFAULT_LOCAL_PROXY_TIMEOUT_MS,
        maxRedirects: Number.isInteger(options.maxRedirects) && options.maxRedirects >= 0
            ? options.maxRedirects
            : DEFAULT_MAX_REDIRECTS,
        maxBytes: Number.isFinite(options.maxBytes) && options.maxBytes > 0
            ? options.maxBytes
            : DEFAULT_MAX_BYTES,
        headers: options.headers || null,
        tlsOptions: options.tlsOptions || null,
        proxyTlsOptions: options.proxyTlsOptions || null
    };

    const rawChain = Array.isArray(options.transports)
        ? options.transports
        : resolveTransportChain({
            repoRoot: options.repoRoot,
            installDir: options.installDir,
            env: options.env,
            systemProxies: options.systemProxies,
            updateChannel: options.updateChannel,
            updateMirrorUrl: options.updateMirrorUrl,
            updateProxyUrl: options.updateProxyUrl
        });
    const chain = options.allowMirrors === false
        ? rawChain.filter((item) => item && item.kind !== 'mirror')
        : rawChain;

    const attempts = [];
    let lastStatusCode = 0;

    for (const transport of chain) {
        if (!transport || !transport.kind) continue;
        const label = transport.label || transport.kind;
        const startedAt = Date.now();
        try {
            const result = await fetchViaTransport(parsedUrl.href, transport, opts);
            attempts.push({
                transport: label,
                ok: true,
                statusCode: result.statusCode,
                durationMs: Date.now() - startedAt
            });
            return {
                ok: true,
                buffer: result.buffer,
                statusCode: result.statusCode,
                finalUrl: result.finalUrl,
                transportLabel: label,
                attempts
            };
        } catch (err) {
            const isTunnelError = Boolean(err && err.isProxyTunnelError);
            const statusCode = (!isTunnelError && err && err.statusCode) || 0;
            if (statusCode) lastStatusCode = statusCode;
            attempts.push({
                transport: label,
                ok: false,
                statusCode: statusCode || undefined,
                durationMs: Date.now() - startedAt,
                error: (err && err.message) || String(err)
            });
            // 仅在真正连通源站并收到权威 HTTP 404 时中止级联（排除镜像、代理 CONNECT 隧道失败以及明文 HTTP 正向代理自回 404）
            const isAuthoritativeOrigin = transport.kind === 'direct'
                || (transport.kind === 'proxy' && parsedUrl.protocol === 'https:');
            if (err && err.code === 'EHTTP' && !isTunnelError && statusCode === 404 && isAuthoritativeOrigin) {
                break;
            }
        }
    }

    const summary = attempts.length > 0
        ? attempts.map((a) => `[${a.transport}] ${a.error}`).join('；')
        : '未配置任何可用网络通道';

    return {
        ok: false,
        buffer: null,
        statusCode: lastStatusCode,
        transportLabel: null,
        error: summary,
        attempts
    };
}

module.exports = {
    DEFAULT_TIMEOUT_MS,
    DEFAULT_LOCAL_PROXY_TIMEOUT_MS,
    DEFAULT_MAX_REDIRECTS,
    normalizeMirrorBase,
    parseProxyUrl,
    parseWindowsProxyServer,
    parseWindowsRegQuery,
    parseMacScutilProxy,
    detectSystemProxies,
    resolveTransportChain,
    rewriteMirrorUrl,
    fetchBufferWithCascade
};
