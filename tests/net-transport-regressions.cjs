'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');

const {
    parseWindowsRegQuery,
    parseMacScutilProxy,
    detectSystemProxies,
    resolveTransportChain,
    rewriteMirrorUrl,
    fetchBufferWithCascade
} = require('../src/net_transport');

// 仅用于本地单元测试的自签名 ECDSA 证书（有效期 2020-2049，SAN: mock-github.test / mock-cdn.test / 127.0.0.1）
const TEST_KEY = [
    '-----BEGIN PRIVATE KEY-----',
    'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgv8L2FSEs0bxqx8Eu',
    'Wq7Zu5wcS6PrnITkWe331kSFEWShRANCAASfIgHiY3kUduwlfh9K+I3ceHw7by68',
    'jNo0gTo/JUK1QOZAsu0kitltXard4bEaKQdakrFWTr8TBogMuzufPZfB',
    '-----END PRIVATE KEY-----'
].join('\n');

const TEST_CERT = [
    '-----BEGIN CERTIFICATE-----',
    'MIIBvzCCAWWgAwIBAgIUVHMWt5NSPkMjuye7C9I6gANNqUswCgYIKoZIzj0EAwIw',
    'GzEZMBcGA1UEAwwQbW9jay1naXRodWIudGVzdDAeFw0yMDAxMDEwMDAwMDBaFw00',
    'OTEyMzEyMzU5NTlaMBsxGTAXBgNVBAMMEG1vY2stZ2l0aHViLnRlc3QwWTATBgcq',
    'hkjOPQIBBggqhkjOPQMBBwNCAASfIgHiY3kUduwlfh9K+I3ceHw7by68jNo0gTo/',
    'JUK1QOZAsu0kitltXard4bEaKQdakrFWTr8TBogMuzufPZfBo4GGMIGDMB0GA1Ud',
    'DgQWBBSzdm/o/Fr8AEGR834LVSDnq8pInDAfBgNVHSMEGDAWgBSzdm/o/Fr8AEGR',
    '834LVSDnq8pInDAPBgNVHRMBAf8EBTADAQH/MDAGA1UdEQQpMCeCEG1vY2stZ2l0',
    'aHViLnRlc3SCDW1vY2stY2RuLnRlc3SHBH8AAAEwCgYIKoZIzj0EAwIDSAAwRQIg',
    'Abdu2BSinI2E74EyaUf1V1xgiHu1V67//6ZjmjVzZFoCIQDoTx3x14UOMLVAexp1',
    '8fz90oV4stRF4uq6x48g+nwkQQ==',
    '-----END CERTIFICATE-----'
].join('\n');

function listenServer(server) {
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            server.removeListener('error', reject);
            resolve(server.address().port);
        });
    });
}

function closeServer(server) {
    return new Promise((resolve) => {
        if (!server) return resolve();
        server.close(() => resolve());
        if (typeof server.closeAllConnections === 'function') {
            server.closeAllConnections();
        }
    });
}

async function allocateClosedLocalPort() {
    const probe = net.createServer();
    const port = await listenServer(probe);
    await closeServer(probe);
    return port;
}

/**
 * 最小 Mock SOCKS5 代理服务器：
 * - 验证 RFC 1928 握手与可选 RFC 1929 用户名密码认证
 * - 记录每次 CONNECT 的 ATYP / host / port
 * - 按 routeMap 将虚拟域名（如 mock-github.test）转发至本地测试端口
 */
function createMockSocks5Server({ routeMap, requiredAuth = null }) {
    const records = [];
    const activeSockets = new Set();

    const server = net.createServer((client) => {
        activeSockets.add(client);
        client.on('close', () => activeSockets.delete(client));
        client.on('error', () => {});

        let stage = 'greeting';
        let buf = Buffer.alloc(0);

        const consume = () => {
            if (stage === 'greeting') {
                if (buf.length < 2) return;
                const ver = buf[0];
                const nmethods = buf[1];
                if (buf.length < 2 + nmethods) return;
                const methods = Array.from(buf.subarray(2, 2 + nmethods));
                buf = buf.subarray(2 + nmethods);
                if (ver !== 0x05) {
                    client.destroy();
                    return;
                }
                if (requiredAuth) {
                    if (!methods.includes(0x02)) {
                        client.end(Buffer.from([0x05, 0xFF]));
                        return;
                    }
                    client.write(Buffer.from([0x05, 0x02]));
                    stage = 'auth';
                } else {
                    client.write(Buffer.from([0x05, 0x00]));
                    stage = 'connect';
                }
            }

            if (stage === 'auth') {
                if (buf.length < 2) return;
                const ulen = buf[1];
                if (buf.length < 2 + ulen + 1) return;
                const user = buf.subarray(2, 2 + ulen).toString('utf8');
                const plen = buf[2 + ulen];
                if (buf.length < 3 + ulen + plen) return;
                const pass = buf.subarray(3 + ulen, 3 + ulen + plen).toString('utf8');
                buf = buf.subarray(3 + ulen + plen);
                const ok = user === requiredAuth.username && pass === requiredAuth.password;
                client.write(Buffer.from([0x01, ok ? 0x00 : 0x01]));
                if (!ok) {
                    client.end();
                    return;
                }
                stage = 'connect';
            }

            if (stage === 'connect') {
                if (buf.length < 4) return;
                const atyp = buf[3];
                let host = '';
                let portOffset = 0;
                if (atyp === 0x03) {
                    if (buf.length < 5) return;
                    const len = buf[4];
                    if (buf.length < 5 + len + 2) return;
                    host = buf.subarray(5, 5 + len).toString('utf8');
                    portOffset = 5 + len;
                } else if (atyp === 0x01) {
                    if (buf.length < 10) return;
                    host = Array.from(buf.subarray(4, 8)).join('.');
                    portOffset = 8;
                } else {
                    client.end(Buffer.from([0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
                    return;
                }
                const port = buf.readUInt16BE(portOffset);
                const leftover = buf.subarray(portOffset + 2);
                buf = Buffer.alloc(0);
                stage = 'tunnel';

                records.push({ atyp, host, port });
                const target = routeMap[host] || { host: '127.0.0.1', port };
                const upstream = net.connect({ host: target.host, port: target.port }, () => {
                    client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0]));
                    if (leftover.length > 0) upstream.write(leftover);
                    client.removeListener('data', onData);
                    client.pipe(upstream);
                    upstream.pipe(client);
                });
                activeSockets.add(upstream);
                upstream.on('close', () => activeSockets.delete(upstream));
                upstream.on('error', () => {
                    client.destroy();
                });
            }
        };

        const onData = (chunk) => {
            buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);
            consume();
        };
        client.on('data', onData);
    });

    const destroyAll = () => {
        for (const s of activeSockets) s.destroy();
        activeSockets.clear();
    };

    return { server, records, destroyAll };
}

/**
 * 最小 Mock HTTP CONNECT 代理服务器（支持可选 Basic 认证）
 */
function createMockHttpConnectProxy({ routeMap, requiredAuth = null }) {
    const records = [];
    const activeSockets = new Set();

    const server = http.createServer((req, res) => {
        res.statusCode = 405;
        res.end('CONNECT only');
    });

    server.on('connect', (req, clientSocket, head) => {
        activeSockets.add(clientSocket);
        clientSocket.on('close', () => activeSockets.delete(clientSocket));
        clientSocket.on('error', () => {});

        if (requiredAuth) {
            const expected = 'Basic ' + Buffer.from(`${requiredAuth.username}:${requiredAuth.password}`).toString('base64');
            if (req.headers['proxy-authorization'] !== expected) {
                clientSocket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n');
                return;
            }
        }

        const [host, rawPort] = req.url.split(':');
        const port = Number(rawPort);
        records.push({ host, port, authHeader: req.headers['proxy-authorization'] || null });

        const target = routeMap[host] || { host: '127.0.0.1', port };
        const upstream = net.connect({ host: target.host, port: target.port }, () => {
            clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
            if (head && head.length > 0) upstream.write(head);
            clientSocket.pipe(upstream);
            upstream.pipe(clientSocket);
        });
        activeSockets.add(upstream);
        upstream.on('close', () => activeSockets.delete(upstream));
        upstream.on('error', () => clientSocket.destroy());
    });

    const destroyAll = () => {
        for (const s of activeSockets) s.destroy();
        activeSockets.clear();
    };

    return { server, records, destroyAll };
}

test('resolveTransportChain honors priority order, installDir fallback, env case-insensitivity, dedup, and mirror gate', (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-net-chain-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const repoRoot = path.join(tmpRoot, 'repo');
    const installDir = path.join(tmpRoot, 'install');
    fs.mkdirSync(path.join(repoRoot, 'proxy_config'), { recursive: true });
    fs.mkdirSync(installDir, { recursive: true });

    fs.writeFileSync(path.join(repoRoot, 'proxy_config', 'config.json'), JSON.stringify({
        proxy: { type: 'socks5', host: '127.0.0.1', port: 18080 },
        updates: {
            allow_insecure_mirrors: true,
            mirrors: ['https://mirror-a.example/', 'https://mirror-b.example/{url}']
        }
    }));

    const chain1 = resolveTransportChain({
        repoRoot,
        installDir,
        env: {
            https_proxy: 'socks5://127.0.0.1:18080', // 与 proxy_config 重复，应去重
            http_proxy: 'http://user:pass@127.0.0.1:7890',
            ALL_PROXY: 'socks5h://127.0.0.1:10808'
        },
        systemProxies: []
    });

    assert.equal(chain1.length, 6);
    assert.equal(chain1[0].label, 'proxy_config (socks5://127.0.0.1:18080)');
    assert.equal(chain1[1].label, 'env:HTTP_PROXY (http://127.0.0.1:7890)');
    assert.equal(chain1[1].username, 'user');
    assert.equal(chain1[1].password, 'pass');
    assert.equal(chain1[2].label, 'env:ALL_PROXY (socks5://127.0.0.1:10808)');
    assert.equal(chain1[3].kind, 'direct');
    assert.equal(chain1[4].kind, 'mirror');
    assert.equal(chain1[4].mirrorBase, 'https://mirror-a.example/');
    assert.equal(chain1[5].kind, 'mirror');
    assert.equal(
        rewriteMirrorUrl(chain1[4].mirrorBase, 'https://github.com/qqxpee/antigravity2-cn/releases/latest/download/manifest.json'),
        'https://mirror-a.example/https://github.com/qqxpee/antigravity2-cn/releases/latest/download/manifest.json'
    );
    assert.equal(
        rewriteMirrorUrl(chain1[5].mirrorBase, 'https://github.com/a/b'),
        'https://mirror-b.example/https://github.com/a/b'
    );

    // 删除 repoRoot/proxy_config/config.json 后，回退到 installDir/config.json，且 allow_insecure_mirrors=false 时不追加镜像
    fs.unlinkSync(path.join(repoRoot, 'proxy_config', 'config.json'));
    fs.writeFileSync(path.join(installDir, 'config.json'), JSON.stringify({
        proxy: { type: 'http', host: '127.0.0.1', port: 10809 },
        updates: {
            allow_insecure_mirrors: false,
            mirrors: ['https://blocked-mirror.example/']
        }
    }));

    const chain2 = resolveTransportChain({ repoRoot, installDir, env: {}, systemProxies: [] });
    assert.deepEqual(
        chain2.map((c) => c.label),
        ['install_config (http://127.0.0.1:10809)', 'direct']
    );
});

test('SOCKS5 tunnel uses ATYP=0x03 domain resolution and preserves proxy across HTTP 302 redirects (HTTP + HTTPS TLS + auth)', async (t) => {
    const payload = Buffer.from(JSON.stringify({ version: '2.39.0', ok: true }));

    // 1. Mock 明文 HTTP 302 跳转服务（虚拟域名 mock-github.test -> mock-cdn.test）
    const httpServer = http.createServer((req, res) => {
        if (req.url === '/releases/latest/download/manifest.json') {
            res.writeHead(302, { Location: 'http://mock-cdn.test:80/assets/manifest.json' });
            res.end();
            return;
        }
        if (req.url === '/assets/manifest.json') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(payload);
            return;
        }
        res.writeHead(404);
        res.end('not found');
    });
    const httpPort = await listenServer(httpServer);
    t.after(() => closeServer(httpServer));

    // 2. Mock HTTPS 302 跳转服务（测试 SOCKS5 -> tls.connect(servername) -> https.request）
    const tlsServerNames = [];
    const httpsServer = https.createServer({
        key: TEST_KEY,
        cert: TEST_CERT,
        SNICallback: (servername, cb) => {
            tlsServerNames.push(servername);
            cb(null, null);
        }
    }, (req, res) => {
        if (req.url === '/releases/latest/download/manifest.json') {
            res.writeHead(302, { Location: 'https://mock-cdn.test/assets/manifest.json' });
            res.end();
            return;
        }
        if (req.url === '/assets/manifest.json') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(payload);
            return;
        }
        res.writeHead(404);
        res.end('not found');
    });
    const httpsPort = await listenServer(httpsServer);
    t.after(() => closeServer(httpsServer));

    // 3. 无认证 SOCKS5 代理（路由 HTTP 虚拟域名）
    const socksNoAuth = createMockSocks5Server({
        routeMap: {
            'mock-github.test': { host: '127.0.0.1', port: httpPort },
            'mock-cdn.test': { host: '127.0.0.1', port: httpPort }
        }
    });
    const socksNoAuthPort = await listenServer(socksNoAuth.server);
    t.after(async () => {
        socksNoAuth.destroyAll();
        await closeServer(socksNoAuth.server);
    });

    const httpRes = await fetchBufferWithCascade('http://mock-github.test/releases/latest/download/manifest.json', {
        transports: [{
            kind: 'proxy',
            type: 'socks5',
            host: '127.0.0.1',
            port: socksNoAuthPort,
            username: '',
            password: '',
            label: `proxy_config (socks5://127.0.0.1:${socksNoAuthPort})`
        }]
    });

    assert.equal(httpRes.ok, true, httpRes.error);
    assert.equal(httpRes.statusCode, 200);
    assert.deepEqual(httpRes.buffer, payload);
    assert.equal(httpRes.transportLabel, `proxy_config (socks5://127.0.0.1:${socksNoAuthPort})`);
    assert.equal(socksNoAuth.records.length, 2);
    assert.equal(socksNoAuth.records[0].atyp, 0x03);
    assert.equal(socksNoAuth.records[0].host, 'mock-github.test');
    assert.equal(socksNoAuth.records[1].atyp, 0x03);
    assert.equal(socksNoAuth.records[1].host, 'mock-cdn.test');

    // 4. 带用户名密码认证的 SOCKS5 代理 + HTTPS TLS 302 跳转
    const socksAuth = createMockSocks5Server({
        requiredAuth: { username: 'aguser', password: 'secret' },
        routeMap: {
            'mock-github.test': { host: '127.0.0.1', port: httpsPort },
            'mock-cdn.test': { host: '127.0.0.1', port: httpsPort }
        }
    });
    const socksAuthPort = await listenServer(socksAuth.server);
    t.after(async () => {
        socksAuth.destroyAll();
        await closeServer(socksAuth.server);
    });

    const httpsRes = await fetchBufferWithCascade('https://mock-github.test/releases/latest/download/manifest.json', {
        transports: [{
            kind: 'proxy',
            type: 'socks5',
            host: '127.0.0.1',
            port: socksAuthPort,
            username: 'aguser',
            password: 'secret',
            label: `proxy_config (socks5://127.0.0.1:${socksAuthPort})`
        }],
        tlsOptions: { ca: TEST_CERT }
    });

    assert.equal(httpsRes.ok, true, httpsRes.error);
    assert.equal(httpsRes.statusCode, 200);
    assert.deepEqual(httpsRes.buffer, payload);
    assert.deepEqual(
        socksAuth.records.map((r) => ({ atyp: r.atyp, host: r.host, port: r.port })),
        [
            { atyp: 0x03, host: 'mock-github.test', port: 443 },
            { atyp: 0x03, host: 'mock-cdn.test', port: 443 }
        ]
    );
    assert.deepEqual(tlsServerNames, ['mock-github.test', 'mock-cdn.test']);
});

test('HTTP CONNECT tunnel establishes TLS over http:// proxy with Basic auth and follows 302', async (t) => {
    const expectedBody = Buffer.from('connect-tunnel-ok');
    const httpsServer = https.createServer({ key: TEST_KEY, cert: TEST_CERT }, (req, res) => {
        if (req.url === '/hop1') {
            res.writeHead(307, { Location: 'https://mock-cdn.test/hop2' });
            res.end();
            return;
        }
        res.writeHead(200);
        res.end(expectedBody);
    });
    const httpsPort = await listenServer(httpsServer);
    t.after(() => closeServer(httpsServer));

    const httpProxy = createMockHttpConnectProxy({
        requiredAuth: { username: 'puser', password: 'ppass' },
        routeMap: {
            'mock-github.test': { host: '127.0.0.1', port: httpsPort },
            'mock-cdn.test': { host: '127.0.0.1', port: httpsPort }
        }
    });
    const proxyPort = await listenServer(httpProxy.server);
    t.after(async () => {
        httpProxy.destroyAll();
        await closeServer(httpProxy.server);
    });

    const res = await fetchBufferWithCascade('https://mock-github.test/hop1', {
        transports: [{
            kind: 'proxy',
            type: 'http',
            host: '127.0.0.1',
            port: proxyPort,
            username: 'puser',
            password: 'ppass',
            label: `env:HTTPS_PROXY (http://127.0.0.1:${proxyPort})`
        }],
        tlsOptions: { ca: TEST_CERT }
    });

    assert.equal(res.ok, true, res.error);
    assert.deepEqual(res.buffer, expectedBody);
    assert.equal(httpProxy.records.length, 2);
    assert.equal(httpProxy.records[0].host, 'mock-github.test');
    assert.equal(httpProxy.records[1].host, 'mock-cdn.test');
});

test('unlistening local proxy fails fast (<500ms budget) with clear diagnostic and cascades to direct', async (t) => {
    const deadPort = await allocateClosedLocalPort();

    const targetServer = http.createServer((req, res) => {
        res.writeHead(200);
        res.end('direct-fallback-ok');
    });
    const targetPort = await listenServer(targetServer);
    t.after(() => closeServer(targetServer));

    const startedAt = Date.now();
    const res = await fetchBufferWithCascade(`http://127.0.0.1:${targetPort}/manifest.json`, {
        timeoutMs: 4000,
        localProxyTimeoutMs: 300,
        transports: [
            {
                kind: 'proxy',
                type: 'socks5',
                host: '127.0.0.1',
                port: deadPort,
                username: '',
                password: '',
                label: `proxy_config (socks5://127.0.0.1:${deadPort})`
            },
            { kind: 'direct', label: 'direct' }
        ]
    });
    const elapsedMs = Date.now() - startedAt;

    assert.equal(res.ok, true, res.error);
    assert.equal(res.buffer.toString('utf8'), 'direct-fallback-ok');
    assert.equal(res.transportLabel, 'direct');
    assert.equal(res.attempts.length, 2);
    assert.equal(res.attempts[0].ok, false);
    assert.match(res.attempts[0].error, new RegExp(`本地代理 127\\.0\\.0\\.1:${deadPort} 未运行`));
    assert.equal(res.attempts[1].ok, true);
    assert.ok(elapsedMs < 1500, `Expected fast local proxy skip, got ${elapsedMs}ms`);
});

test('hard timeout aborts hung connections without throwing and reports clear diagnostics', async (t) => {
    const hungSockets = new Set();
    const hungServer = net.createServer((socket) => {
        hungSockets.add(socket);
        socket.on('close', () => hungSockets.delete(socket));
        socket.on('error', () => {});
        // 故意不返回任何字节，模拟黑洞/超时连接
    });
    const hungPort = await listenServer(hungServer);
    t.after(async () => {
        for (const s of hungSockets) s.destroy();
        await closeServer(hungServer);
    });

    const startedAt = Date.now();
    const res = await fetchBufferWithCascade(`http://127.0.0.1:${hungPort}/slow`, {
        timeoutMs: 250,
        transports: [{ kind: 'direct', label: 'direct' }]
    });
    const elapsedMs = Date.now() - startedAt;

    assert.equal(res.ok, false);
    assert.equal(res.buffer, null);
    assert.equal(res.transportLabel, null);
    assert.equal(res.attempts.length, 1);
    assert.equal(res.attempts[0].ok, false);
    assert.match(res.attempts[0].error, /请求超时 \(250ms\)/);
    assert.match(res.error, /\[direct\].*请求超时 \(250ms\)/);
    assert.ok(elapsedMs < 1200, `Expected timeout around 250ms, took ${elapsedMs}ms`);
});

test('cascades to mirror when direct fails and enforces maxRedirects limit', async (t) => {
    const mirrorServer = http.createServer((req, res) => {
        if (req.url === '/https://example.invalid/manifest.json') {
            res.writeHead(200);
            res.end('mirror-ok');
            return;
        }
        if (req.url.startsWith('/loop')) {
            res.writeHead(302, { Location: '/loop' });
            res.end();
            return;
        }
        res.writeHead(502);
        res.end('bad gateway');
    });
    const port = await listenServer(mirrorServer);
    t.after(() => closeServer(mirrorServer));

    // 1. Direct 返回 502 后自动降级到 mirror
    const mirrorRes = await fetchBufferWithCascade('https://example.invalid/manifest.json', {
        transports: [
            { kind: 'mirror', mirrorBase: `http://127.0.0.1:${port}/bad/`, label: 'mirror (bad)' },
            { kind: 'mirror', mirrorBase: `http://127.0.0.1:${port}/`, label: 'mirror (good)' }
        ]
    });
    assert.equal(mirrorRes.ok, true);
    assert.equal(mirrorRes.buffer.toString('utf8'), 'mirror-ok');
    assert.equal(mirrorRes.attempts.length, 2);
    assert.match(mirrorRes.attempts[0].error, /HTTP 502/);

    // 2. 无限重定向在 maxRedirects(5) 后准确中止
    const loopRes = await fetchBufferWithCascade(`http://127.0.0.1:${port}/loop`, {
        maxRedirects: 5,
        transports: [{ kind: 'direct', label: 'direct' }]
    });
    assert.equal(loopRes.ok, false);
    assert.match(loopRes.attempts[0].error, /重定向次数超过上限 \(5\)/);

    // 3. 非镜像通道收到权威 HTTP 404 时立即中止，不再白跑全部镜像
    const notFoundServer = http.createServer((req, res) => {
        res.writeHead(404);
        res.end('Not Found');
    });
    const nfPort = await listenServer(notFoundServer);
    t.after(() => closeServer(notFoundServer));

    const nfRes = await fetchBufferWithCascade(`http://127.0.0.1:${nfPort}/manifest.json`, {
        transports: [
            { kind: 'direct', label: 'direct' },
            { kind: 'mirror', mirrorBase: `http://127.0.0.1:${port}/`, label: 'mirror (should-not-run)' }
        ]
    });
    assert.equal(nfRes.ok, false);
    assert.equal(nfRes.statusCode, 404);
    assert.equal(nfRes.attempts.length, 1);

    // 4. updateChannel === 'mirror' 严格仅走指定镜像（即使配置了本地代理也绝不回退走代理）
    const mirrorOnly = resolveTransportChain({
        env: { HTTPS_PROXY: 'socks5://127.0.0.1:18080' },
        updateChannel: 'mirror',
        updateMirrorUrl: 'ghfast.top'
    });
    assert.equal(mirrorOnly.length, 1);
    assert.equal(mirrorOnly[0].kind, 'mirror');
    assert.equal(mirrorOnly[0].mirrorBase, 'https://ghfast.top');

    // 无效镜像地址不偷偷降级直连/代理
    const badMirror = resolveTransportChain({
        env: { HTTPS_PROXY: 'socks5://127.0.0.1:18080' },
        updateChannel: 'mirror',
        updateMirrorUrl: 'javascript:alert(1)'
    });
    assert.equal(badMirror.length, 0);

    // updateChannel === 'proxy' 严格走自定义代理
    const customProxy = resolveTransportChain({
        env: { HTTPS_PROXY: 'http://127.0.0.1:7890' },
        updateChannel: 'proxy',
        updateProxyUrl: 'socks5://127.0.0.1:10808'
    });
    assert.equal(customProxy.length, 1);
    assert.equal(customProxy[0].kind, 'proxy');
    assert.equal(customProxy[0].port, 10808);

    // updateChannel === 'direct' 强制仅直连
    const directOnly = resolveTransportChain({
        env: { HTTPS_PROXY: 'socks5://127.0.0.1:18080' },
        systemProxies: ['http://127.0.0.1:18080'],
        updateChannel: 'direct'
    });
    assert.equal(directOnly.length, 1);
    assert.equal(directOnly[0].kind, 'direct');
});

test('auto-detects Windows & macOS OS system proxy in auto mode without overriding explicit channels', async (t) => {
    // 1. Windows 注册表单一地址格式 (Clash / v2rayN 常见)
    const winSingle = parseWindowsRegQuery([
        '',
        'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
        '    ProxyEnable    REG_DWORD    0x1',
        '    ProxyServer    REG_SZ    127.0.0.1:18080',
        ''
    ].join('\r\n'));
    assert.equal(winSingle.length, 1);
    assert.equal(winSingle[0].label, 'system_proxy (http://127.0.0.1:18080)');

    // 2. Windows 注册表分协议格式（优先 https -> http -> socks）
    const winMulti = parseWindowsRegQuery([
        '    ProxyEnable    REG_DWORD    0x1',
        '    ProxyServer    REG_SZ    http=127.0.0.1:7890;https=127.0.0.1:7891;socks=127.0.0.1:7892'
    ].join('\r\n'));
    assert.deepEqual(
        winMulti.map((p) => p.label),
        [
            'system_proxy (http://127.0.0.1:7891)',
            'system_proxy (http://127.0.0.1:7890)',
            'system_proxy (socks5://127.0.0.1:7892)'
        ]
    );

    // 3. ProxyEnable = 0x0 时返回空
    assert.deepEqual(parseWindowsRegQuery('    ProxyEnable    REG_DWORD    0x0\r\n    ProxyServer    REG_SZ    127.0.0.1:18080\r\n'), []);

    // 4. macOS scutil --proxy 解析（包含嵌套 ExceptionsList 块不应干扰）
    const macProxies = parseMacScutilProxy([
        '<dictionary> {',
        '  ExceptionsList : <array> {',
        '    0 : *.local',
        '    1 : 169.254/16',
        '  }',
        '  HTTPEnable : 1',
        '  HTTPPort : 7890',
        '  HTTPProxy : 127.0.0.1',
        '  HTTPSEnable : 1',
        '  HTTPSPort : 7890',
        '  HTTPSProxy : 127.0.0.1',
        '  SOCKSEnable : 1',
        '  SOCKSPort : 7891',
        '  SOCKSProxy : 127.0.0.1',
        '}'
    ].join('\n'));
    assert.deepEqual(
        macProxies.map((p) => p.label),
        [
            'system_proxy (http://127.0.0.1:7890)',
            'system_proxy (http://127.0.0.1:7890)',
            'system_proxy (socks5://127.0.0.1:7891)'
        ]
    );

    // 5. detectSystemProxies 注入 execFileSyncFn 测试 win32 / darwin / 异常回退
    const winDetected = detectSystemProxies({
        platform: 'win32',
        execFileSyncFn: () => '    ProxyEnable    REG_DWORD    0x1\r\n    ProxyServer    REG_SZ    127.0.0.1:18080\r\n'
    });
    assert.equal(winDetected[0].label, 'system_proxy (http://127.0.0.1:18080)');
    assert.deepEqual(detectSystemProxies({ platform: 'win32', execFileSyncFn: () => { throw new Error('ENOENT'); } }), []);

    // 6. auto 链路顺序：env -> system_proxy（去重） -> direct；显式 mirror/direct 不受系统代理影响
    const chain = resolveTransportChain({
        env: { HTTPS_PROXY: 'http://127.0.0.1:7890' },
        systemProxies: macProxies
    });
    assert.deepEqual(
        chain.map((c) => c.label),
        [
            'env:HTTPS_PROXY (http://127.0.0.1:7890)',
            'system_proxy (socks5://127.0.0.1:7891)',
            'direct'
        ]
    );

    // 7. 端到端验证：无 proxy_config / 无 env 时，fetchBufferWithCascade 自动走 system_proxy 拉取 HTTPS
    const expectedBody = Buffer.from('system-proxy-auto-ok');
    const httpsServer = https.createServer({ key: TEST_KEY, cert: TEST_CERT }, (_req, res) => {
        res.writeHead(200);
        res.end(expectedBody);
    });
    const httpsPort = await listenServer(httpsServer);
    t.after(() => closeServer(httpsServer));

    const httpProxy = createMockHttpConnectProxy({
        routeMap: {
            'mock-github.test': { host: '127.0.0.1', port: httpsPort }
        }
    });
    const proxyPort = await listenServer(httpProxy.server);
    t.after(async () => {
        httpProxy.destroyAll();
        await closeServer(httpProxy.server);
    });

    const res = await fetchBufferWithCascade('https://mock-github.test/manifest.json', {
        env: {},
        systemProxies: [`http://127.0.0.1:${proxyPort}`],
        tlsOptions: { ca: TEST_CERT }
    });
    assert.equal(res.ok, true, res.error);
    assert.deepEqual(res.buffer, expectedBody);
    assert.equal(res.transportLabel, `system_proxy (http://127.0.0.1:${proxyPort})`);
    assert.equal(httpProxy.records.length, 1);
    assert.equal(httpProxy.records[0].host, 'mock-github.test');
});

test('proxy CONNECT 404 and plaintext HTTP proxy 404 continue cascading, while authoritative TLS-verified origin 404 stops early (#79)', async (t) => {
    // 1. Mock 代理：对任何 CONNECT 请求直接返回 HTTP 404（代理侧拒绝，未到达源站）
    const connect404Proxy = http.createServer((_req, res) => {
        res.writeHead(404);
        res.end('Proxy Not Found');
    });
    connect404Proxy.on('connect', (_req, clientSocket) => {
        clientSocket.write('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n');
        clientSocket.end();
    });
    const proxy404Port = await listenServer(connect404Proxy);
    t.after(() => closeServer(connect404Proxy));

    // Mock 源站与镜像（均为 200 OK）
    const originOk = https.createServer({ key: TEST_KEY, cert: TEST_CERT }, (_req, res) => {
        res.writeHead(200);
        res.end('direct-https-ok');
    });
    const originOkPort = await listenServer(originOk);
    t.after(() => closeServer(originOk));

    const mirrorOk = http.createServer((_req, res) => {
        res.writeHead(200);
        res.end('mirror-fallback-ok');
    });
    const mirrorOkPort = await listenServer(mirrorOk);
    t.after(() => closeServer(mirrorOk));

    // 1a. CONNECT 404 后必须继续尝试后续 direct 与 mirror，不可提前终止（Issue #79）
    const cascadeToDirect = await fetchBufferWithCascade(`https://127.0.0.1:${originOkPort}/manifest.json`, {
        tlsOptions: { ca: TEST_CERT },
        transports: [
            { kind: 'proxy', type: 'http', host: '127.0.0.1', port: proxy404Port, label: 'proxy (connect-404)' },
            { kind: 'direct', label: 'direct' }
        ]
    });
    assert.equal(cascadeToDirect.ok, true, cascadeToDirect.error);
    assert.equal(cascadeToDirect.buffer.toString('utf8'), 'direct-https-ok');
    assert.equal(cascadeToDirect.transportLabel, 'direct');
    assert.equal(cascadeToDirect.attempts.length, 2);
    assert.match(cascadeToDirect.attempts[0].error, /HTTP CONNECT 隧道建立失败: HTTP 404/);
    assert.equal(cascadeToDirect.attempts[0].statusCode, undefined);

    // 1b. CONNECT 404 后继续走到 mirror 也能成功
    const cascadeToMirror = await fetchBufferWithCascade('https://example.invalid/manifest.json', {
        transports: [
            { kind: 'proxy', type: 'http', host: '127.0.0.1', port: proxy404Port, label: 'proxy (connect-404)' },
            { kind: 'mirror', mirrorBase: `http://127.0.0.1:${mirrorOkPort}/`, label: 'mirror' }
        ]
    });
    assert.equal(cascadeToMirror.ok, true, cascadeToMirror.error);
    assert.equal(cascadeToMirror.buffer.toString('utf8'), 'mirror-fallback-ok');
    assert.equal(cascadeToMirror.attempts.length, 2);

    // 1c. 全链路失败时，代理 CONNECT 404 不得污染最终 statusCode
    const allFail = await fetchBufferWithCascade('https://example.invalid/manifest.json', {
        transports: [
            { kind: 'proxy', type: 'http', host: '127.0.0.1', port: proxy404Port, label: 'proxy (connect-404)' }
        ]
    });
    assert.equal(allFail.ok, false);
    assert.equal(allFail.statusCode, 0);

    // 2. 明文 HTTP 走正向代理返回 404（无法区分代理自回还是源站）时，也不得阻塞后续直连
    const plainOrigin = http.createServer((_req, res) => {
        res.writeHead(200);
        res.end('plain-direct-ok');
    });
    const plainOriginPort = await listenServer(plainOrigin);
    t.after(() => closeServer(plainOrigin));

    const plainRes = await fetchBufferWithCascade(`http://127.0.0.1:${plainOriginPort}/manifest.json`, {
        transports: [
            { kind: 'proxy', type: 'http', host: '127.0.0.1', port: proxy404Port, label: 'http-proxy (404)' },
            { kind: 'direct', label: 'direct' }
        ]
    });
    assert.equal(plainRes.ok, true, plainRes.error);
    assert.equal(plainRes.buffer.toString('utf8'), 'plain-direct-ok');
    assert.equal(plainRes.attempts.length, 2);

    // 3. 经代理成功建立 TLS 隧道后，由真实 HTTPS 源站返回 404 仍视为权威 404 并立即中止，不继续轮询镜像
    const origin404 = https.createServer({ key: TEST_KEY, cert: TEST_CERT }, (_req, res) => {
        res.writeHead(404);
        res.end('Origin Not Found');
    });
    const origin404Port = await listenServer(origin404);
    t.after(() => closeServer(origin404));

    const okProxy = createMockHttpConnectProxy({
        routeMap: {
            'mock-github.test': { host: '127.0.0.1', port: origin404Port }
        }
    });
    const okProxyPort = await listenServer(okProxy.server);
    t.after(async () => {
        okProxy.destroyAll();
        await closeServer(okProxy.server);
    });

    const auth404Res = await fetchBufferWithCascade('https://mock-github.test/manifest.json', {
        tlsOptions: { ca: TEST_CERT },
        transports: [
            { kind: 'proxy', type: 'http', host: '127.0.0.1', port: okProxyPort, label: 'proxy (ok-tunnel)' },
            { kind: 'mirror', mirrorBase: `http://127.0.0.1:${mirrorOkPort}/`, label: 'mirror (should-not-run)' }
        ]
    });
    assert.equal(auth404Res.ok, false);
    assert.equal(auth404Res.statusCode, 404);
    assert.equal(auth404Res.attempts.length, 1);
});
