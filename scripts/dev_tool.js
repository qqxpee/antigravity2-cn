/**
 * Antigravity Reverse-Engineering & Diagnostics Dev Tool
 * 统一多功能诊断开发套件
 * 
 * 用法:
 *   node scripts/dev_tool.js port                                  # 查看当前 language_server 进程 PID 与端口
 *   node scripts/dev_tool.js search <keyword>                      # 在当前运行的 live main.js 中搜索关键字
 *   node scripts/dev_tool.js slice <pos> [len]                     # 查看 live main.js 指定位置的代码片段
 *   node scripts/dev_tool.js scan-marketplace [--update-baseline]  # 扫描本地插件/MCP 市场缓存，并与基准及词典进行增量对比
 *   node scripts/dev_tool.js scan-ui [--update-baseline]           # 扫描全量界面与悬浮提示词条，并与版本基准及汉化词典进行 Diff 对比
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');
const child_process = require('child_process');

function getLanguageServerCandidates() {
    const candidates = [];
    try {
        if (process.platform === 'win32') {
            const out = child_process.execSync(
                'powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'language_server.exe\'\\" | Select-Object ProcessId, CommandLine | ConvertTo-Json"',
                { encoding: 'utf-8', stdio: 'pipe', timeout: 5000 }
            );
            if (!out || !out.trim()) return candidates;
            let procs = JSON.parse(out.trim());
            if (!Array.isArray(procs)) procs = [procs];

            for (const proc of procs) {
                const pid = Number(proc && proc.ProcessId);
                if (!Number.isInteger(pid) || pid <= 0) continue;
                const cmd = typeof proc.CommandLine === 'string' ? proc.CommandLine : '';
                let ports = [];
                try {
                    const netOut = child_process.execSync(
                        `powershell -NoProfile -Command "Get-NetTCPConnection -OwningProcess ${pid} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty LocalPort"`,
                        { encoding: 'utf-8', stdio: 'pipe', timeout: 5000 }
                    );
                    ports = netOut.trim().split(/\r?\n/).map(p => parseInt(p.trim(), 10)).filter(p => Number.isInteger(p) && p > 0);
                } catch (portErr) {
                    console.warn(`[!] 查询进程 ${pid} 监听端口失败: ${portErr.message}`);
                }
                candidates.push({ pid, ports, cmd });
            }
        } else {
            const psOut = child_process.execSync('ps -ww -ax -o pid=,command=', { encoding: 'utf-8', stdio: 'pipe', timeout: 5000 });
            const lines = psOut.split(/\r?\n/).filter(l => l.includes('language_server') && (l.includes('--https_server_port') || l.includes('--override_ide_name antigravity')));
            for (const line of lines) {
                const m = line.trim().match(/^(\d+)\s+(.+)$/);
                if (!m) continue;
                const pid = parseInt(m[1], 10);
                if (!Number.isInteger(pid) || pid <= 0) continue;
                const cmd = m[2];
                const ports = [];
                try {
                    const lsofOut = child_process.execSync(`lsof -nP -iTCP -sTCP:LISTEN -a -p ${pid}`, { encoding: 'utf-8', stdio: 'pipe', timeout: 5000 });
                    for (const pm of lsofOut.matchAll(/:(\d+)\s+\(LISTEN\)/g)) {
                        const portNum = parseInt(pm[1], 10);
                        if (Number.isInteger(portNum) && portNum > 0 && !ports.includes(portNum)) ports.push(portNum);
                    }
                } catch (portErr) {
                    let fallbackOk = false;
                    if (process.platform === 'linux') {
                        try {
                            const ssOut = child_process.execSync('ss -H -ltnp', { encoding: 'utf-8', stdio: 'pipe', timeout: 5000 });
                            const pidToken = `pid=${pid},`;
                            const pidTokenEnd = `pid=${pid})`;
                            for (const ssLine of ssOut.split(/\r?\n/)) {
                                if (!ssLine.includes(pidToken) && !ssLine.includes(pidTokenEnd)) continue;
                                const cols = ssLine.trim().split(/\s+/);
                                const localAddr = cols[3] || '';
                                const portMatch = localAddr.match(/:(\d+)$/);
                                if (portMatch) {
                                    const portNum = parseInt(portMatch[1], 10);
                                    if (Number.isInteger(portNum) && portNum > 0 && !ports.includes(portNum)) ports.push(portNum);
                                }
                            }
                            fallbackOk = true;
                        } catch (_ssErr) {}
                    }
                    if (!fallbackOk) {
                        console.warn(`[!] 查询进程 ${pid} 监听端口失败: ${portErr.message}`);
                    }
                }
                candidates.push({ pid, ports, cmd });
            }
        }
    } catch (e) {
        console.warn(`[!] 枚举 language_server 进程失败: ${e.message}`);
    }
    return candidates;
}

async function probeMainJs(url, isHttps, timeoutMs = 1500) {
    const client = isHttps ? https : http;
    const opts = isHttps ? { rejectUnauthorized: false, timeout: timeoutMs } : { timeout: timeoutMs };
    return new Promise(resolve => {
        const req = client.get(url, opts, res => {
            res.on('error', () => resolve(false));
            res.resume();
            resolve(res.statusCode === 200);
        });
        req.on('error', () => resolve(false));
        req.on('timeout', () => { req.destroy(); resolve(false); });
    });
}

async function findWebPort(ports) {
    for (const port of ports) {
        if (await probeMainJs(`https://127.0.0.1:${port}/main.js`, true)) {
            return { port, protocol: 'https' };
        }
        if (await probeMainJs(`http://127.0.0.1:${port}/main.js`, false)) {
            return { port, protocol: 'http' };
        }
    }
    return null;
}

async function findActiveLanguageServer() {
    const candidates = getLanguageServerCandidates();
    if (candidates.length === 0) return null;
    for (const info of candidates) {
        const web = await findWebPort(info.ports);
        if (web) return { info, httpsPort: web.port, protocol: web.protocol, origin: `${web.protocol}://127.0.0.1:${web.port}` };
    }
    return { info: candidates[0], httpsPort: null, protocol: null, origin: null };
}

function fetchUrl(url, timeoutMs = 15000) {
    const isHttps = url.startsWith('https://');
    const client = isHttps ? https : http;
    const opts = isHttps ? { rejectUnauthorized: false, timeout: timeoutMs } : { timeout: timeoutMs };
    return new Promise((resolve, reject) => {
        const req = client.get(url, opts, res => {
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error(`HTTP ${res.statusCode} (${url})`));
            }
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('error', reject);
            res.on('aborted', () => reject(new Error(`响应中断 (${url})`)));
            res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
        });
        req.on('timeout', () => req.destroy(new Error(`请求超时 (${timeoutMs}ms): ${url}`)));
        req.on('error', reject);
    });
}

async function requireActiveServer() {
    const active = await findActiveLanguageServer();
    if (!active) {
        console.error('[!] 未检测到正在运行的 language_server.exe。请先启动 Antigravity 客户端！');
        process.exitCode = 1;
        return null;
    }
    if (!active.httpsPort) {
        console.error('[!] 无法探测到 language_server 的 HTTPS 端口。');
        process.exitCode = 1;
        return null;
    }
    return active;
}

function loadDictNormalizedKeys(dictsDir, { lowercase = false, strict = false } = {}) {
    const keySet = new Set();
    const lowerSet = new Set();
    let hasError = false;
    if (!fs.existsSync(dictsDir)) return { exists: false, keySet, lowerSet, hasError };

    for (const f of fs.readdirSync(dictsDir).filter(x => x.endsWith('.json'))) {
        try {
            const data = JSON.parse(fs.readFileSync(path.join(dictsDir, f), 'utf8'));
            if (!data || typeof data !== 'object' || Array.isArray(data)) {
                throw new Error('词典根节点必须为 JSON 对象');
            }
            for (const k of Object.keys(data)) {
                const nk = normalizeUiText(k);
                keySet.add(nk);
                if (lowercase) lowerSet.add(nk.toLowerCase());
            }
        } catch (e) {
            console.warn(`[!] 读取词典 ${f} 失败: ${e.message}`);
            hasError = true;
            if (strict) throw e;
        }
    }
    return { exists: true, keySet, lowerSet, hasError };
}

async function cmdPort() {
    const active = await findActiveLanguageServer();
    if (!active) {
        console.error('[!] 未检测到正在运行的 language_server.exe 进程。');
        process.exitCode = 1;
        return;
    }
    const { info, httpsPort, origin } = active;
    console.log(`[+] 检测到 language_server.exe (PID: ${info.pid})`);
    console.log(`[+] 监听端口列表: ${info.ports.join(', ')}`);

    if (httpsPort) {
        console.log(`[+] Live Web/SPA 端口: ${origin || `https://127.0.0.1:${httpsPort}`}`);
    } else {
        console.log(`[-] 未能连接至任何 HTTPS/HTTP Web 端口`);
        process.exitCode = 1;
    }
}

async function cmdSearch(keyword, contextLen = 300) {
    if (!keyword) {
        console.error('用法: node scripts/dev_tool.js search <keyword> [contextLen]');
        process.exitCode = 1;
        return;
    }
    const clen = Number(contextLen);
    if (!Number.isInteger(clen) || clen < 0) {
        console.error(`用法: contextLen 必须为非负整数 (收到: ${contextLen})`);
        process.exitCode = 1;
        return;
    }
    const active = await requireActiveServer();
    if (!active) return;
    const { httpsPort } = active;
    const baseUrl = active.origin || `https://127.0.0.1:${httpsPort}`;

    console.log(`[*] 正在从 ${baseUrl}/main.js 下载并搜索: "${keyword}"...`);
    const js = await fetchUrl(`${baseUrl}/main.js`);
    console.log(`[*] main.js 大小: ${(js.length / 1024 / 1024).toFixed(2)} MB`);

    let matchCount = 0;
    let idx = 0;
    while ((idx = js.indexOf(keyword, idx)) !== -1) {
        matchCount++;
        console.log(`\n=================== 匹配项 #${matchCount} (位置: ${idx}) ===================`);
        const start = Math.max(0, idx - clen);
        const end = Math.min(js.length, idx + keyword.length + clen);
        console.log(js.slice(start, end));
        idx += keyword.length;
    }

    console.log(`\n[*] 搜索完毕，共找到 ${matchCount} 处匹配。`);
}

async function cmdSlice(startPos, length = 500) {
    const start = Number(startPos);
    const len = Number(length);
    if (!Number.isInteger(start) || start < 0 || !Number.isInteger(len) || len <= 0) {
        console.error('用法: node scripts/dev_tool.js slice <startPos>=0 [length>0]');
        process.exitCode = 1;
        return;
    }
    const active = await requireActiveServer();
    if (!active) return;

    const baseUrl = active.origin || `https://127.0.0.1:${active.httpsPort}`;
    const js = await fetchUrl(`${baseUrl}/main.js`);
    console.log(js.slice(start, start + len));
}

function getMarketplaceCacheRoot() {
    return path.join(os.homedir(), '.gemini', 'antigravity', 'cache', 'marketplaces');
}

async function cmdScanMarketplace(args = []) {
    const updateBaseline = args.includes('--update-baseline');
    const mpRoot = getMarketplaceCacheRoot();
    if (!fs.existsSync(mpRoot)) {
        console.error(`[!] 未找到本地插件市场缓存目录: ${mpRoot}（请先启动 Antigravity 并打开一次插件市场）`);
        process.exitCode = 1;
        return;
    }

    const entries = [];
    const marketplaces = fs.readdirSync(mpRoot, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name)
        .sort();

    for (const mpName of marketplaces) {
        const jsonPath = path.join(mpRoot, mpName, 'marketplace.json');
        if (!fs.existsSync(jsonPath)) continue;
        const catalog = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        const plugins = Array.isArray(catalog.plugins) ? catalog.plugins : [];
        for (const p of plugins) {
            if (!p || !p.name) continue;
            entries.push({
                id: `${mpName}/${p.name}`,
                marketplace: mpName,
                name: p.name,
                displayName: p.displayName || p.name,
                version: p.version || '',
                description: normalizeUiText(p.description || '')
            });
        }
    }

    entries.sort((a, b) => a.id.localeCompare(b.id));
    if (entries.length === 0) {
        console.error(`[!] 本地市场缓存中未发现任何插件条目: ${mpRoot}`);
        process.exitCode = 1;
        return;
    }

    console.log(`[√] 已从本地缓存 (${mpRoot}) 扫描 ${marketplaces.length} 个市场，共 ${entries.length} 个插件/MCP 条目。`);

    const baselinePath = path.join(__dirname, 'marketplace_catalog_baseline.json');
    let baselineReadFailed = false;
    let added = [];
    let removed = [];
    let changed = [];

    if (fs.existsSync(baselinePath)) {
        try {
            const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
            if (!Array.isArray(baseline)) {
                throw new Error('marketplace_catalog_baseline.json 必须为 JSON 数组');
            }
            const baseMap = new Map(baseline.map(b => [b.id, b]));
            const curMap = new Map(entries.map(e => [e.id, e]));

            added = entries.filter(e => !baseMap.has(e.id));
            removed = baseline.filter(b => !curMap.has(b.id));
            changed = entries.filter(e => {
                const prev = baseMap.get(e.id);
                return prev && normalizeUiText(prev.description || '') !== e.description;
            });

            console.log('\n------------------ 插件/MCP 市场增量对比 ------------------');
            console.log(`当前条目数: ${entries.length} | Git 基准数: ${baseline.length}`);
            if (added.length === 0 && removed.length === 0 && changed.length === 0) {
                console.log('[√] 与基准清单完全一致，未发现新增、下线或描述变更！');
            } else {
                console.log(`[+] 新增: ${added.length} | [~] 描述变更: ${changed.length} | [-] 移除: ${removed.length}`);
                for (const item of added.slice(0, 30)) console.log(`    + [${item.id}] ${item.displayName}`);
                for (const item of changed.slice(0, 30)) console.log(`    ~ [${item.id}] ${item.displayName}`);
                for (const item of removed.slice(0, 30)) console.log(`    - [${item.id}] ${item.displayName}`);
            }
        } catch (e) {
            baselineReadFailed = true;
            console.warn('[!] 读取市场基准文件对比失败:', e.message);
            process.exitCode = 1;
        }
    } else {
        console.log('\n[i] 尚未建立市场基准文件 (scripts/marketplace_catalog_baseline.json)。');
    }

    const dictsDir = path.join(__dirname, '..', 'dicts');
    const dictResult = loadDictNormalizedKeys(dictsDir);
    if (dictResult.hasError) {
        process.exitCode = 1;
    }

    let untranslated = [];
    if (dictResult.exists) {
        untranslated = entries.filter(e => e.description && !dictResult.keySet.has(e.description));
        console.log('\n------------------ 插件/MCP 词典汉化覆盖检查 ------------------');
        if (untranslated.length === 0) {
            console.log(`[√] 完美！当前全量 ${entries.length} 个插件/MCP 描述均已收录在中文词典中！`);
        } else {
            console.log(`[!] 发现 ${untranslated.length} 项插件/MCP 描述尚未在词典中找到翻译:`);
            for (const m of untranslated.slice(0, 40)) {
                console.log(`    * [${m.id}] ${m.displayName}: ${m.description}`);
            }
            if (untranslated.length > 40) {
                console.log(`    ... 以及另外 ${untranslated.length - 40} 项`);
            }
        }
    }

    if (added.length > 0 || changed.length > 0 || removed.length > 0 || untranslated.length > 0) {
        const scratchDir = path.join(__dirname, '..', 'scratch');
        fs.mkdirSync(scratchDir, { recursive: true });
        const diffOutPath = path.join(scratchDir, 'marketplace_catalog_diff.json');
        fs.writeFileSync(diffOutPath, JSON.stringify({
            updatedAt: new Date().toISOString().slice(0, 10),
            total: entries.length,
            added,
            changed,
            removed,
            untranslated
        }, null, 2), 'utf8');
        console.log(`[√] 市场差异与未翻译清单已输出至: ${diffOutPath}`);
    }

    if (updateBaseline) {
        if (baselineReadFailed || dictResult.hasError) {
            throw new Error('检测到基准或词典读取异常，已中止 --update-baseline 以防损坏基准文件');
        }
        fs.writeFileSync(baselinePath, JSON.stringify(entries, null, 2), 'utf8');
        console.log(`\n[√] 已将当前 ${entries.length} 个插件/MCP 条目写入基准文件: ${baselinePath}`);
    } else {
        console.log('\n提示: 翻译完成后，可加上参数 --update-baseline 将当前市场清单保存为新的对比基准。');
    }
}

function normalizeUiText(text) {
    if (!text) return '';
    return text.replace(/\s+/g, ' ')
               .trim()
               .replace(/[‘’]/g, "'")
               .replace(/[“”]/g, '"')
               .replace(/…/g, '...');
}

function isNaturalUiString(s) {
    if (!s || typeof s !== 'string') return false;
    const t = s.trim();
    if (t.length < 2 || t.length > 600) return false;
    const withoutLeadingPlaceholders = t.replace(/^(?:\{\d+\}\s*)+/, '');
    if (!/^[A-Z0-9\[]/.test(withoutLeadingPlaceholders)) return false;
    if (!/[a-zA-Z]{2,}/.test(t)) return false;
    if (/^M[\s\d.-]/.test(t)) return false;
    if (/^(https?:|file:|mailto:|data:|chrome:|antigravity:|vscode:|ws:|wss:|go\/|b\/)/i.test(t)) return false;
    if (/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(t)) return false;
    if (!t.includes(' ')) {
        if (!/^[A-Z][a-z]{2,20}[.…!?:]?$/.test(t)) return false;
    } else {
        const withoutPlaceholders = t.replace(/\{\d+\}/g, 'X');
        if (/[{}[\]<>$\\|=+;`~^]/.test(withoutPlaceholders) && !/^\[(Dev Mode|Beta|Experimental)\]/i.test(t)) return false;
        if (/\b(function|return|const|var|let|import|export|typeof|undefined|null|true|false|Promise|Error|Object|Array|String|Number)\b/.test(withoutPlaceholders)) return false;
        if (/\b(flex|items-center|justify-|bg-|text-|border-|px-|py-|mt-|mb-|w-|h-|rounded|hidden|block|inline|relative|absolute|shrink-0|truncate|select-none|cursor-pointer|outline-none)\b/.test(withoutPlaceholders)) return false;
        const words = withoutPlaceholders.split(/\s+/);
        if (words.some(w => w.length > 40)) return false;
    }
    return true;
}

function normalizeTemplateLiteral(raw) {
    let out = '';
    let idx = 0;
    let slot = 0;
    while (idx < raw.length) {
        if (raw[idx] === '\\' && idx + 1 < raw.length) {
            out += raw.slice(idx, idx + 2);
            idx += 2;
            continue;
        }
        if (raw[idx] === '$' && raw[idx + 1] === '{') {
            let depth = 1;
            let j = idx + 2;
            while (j < raw.length && depth > 0) {
                if (raw[j] === '\\') { j += 2; continue; }
                if (raw[j] === '"' || raw[j] === "'" || raw[j] === '`') {
                    const q = raw[j++];
                    while (j < raw.length && raw[j] !== q) {
                        if (raw[j] === '\\') j += 2;
                        else j++;
                    }
                } else if (raw[j] === '{') {
                    depth++;
                } else if (raw[j] === '}') {
                    depth--;
                }
                j++;
            }
            if (depth !== 0) return null;
            out += `{${slot++}}`;
            idx = j;
            continue;
        }
        out += raw[idx++];
    }
    return out;
}

function extractUiStringsFromBundle(js) {
    const extracted = new Map();
    const addCandidate = (raw, category) => {
        if (!raw) return;
        let s = raw
            .replace(/\\n/g, ' ')
            .replace(/\\"/g, '"')
            .replace(/\\'/g, "'")
            .replace(/\\u2026/g, '...')
            .replace(/\\u2014/g, '—')
            .replace(/\\u2013/g, '–')
            .trim();
        s = normalizeUiText(s);
        if (!isNaturalUiString(s)) return;
        if (!extracted.has(s)) extracted.set(s, new Set());
        extracted.get(s).add(category);
    };

    const propRegex = /(?:(?:"(aria-label|data-tooltip-content)")|\b(label|sublabel|title|placeholder|description|shortDescription|tooltip|tooltipText|tooltipContent|ariaLabel|emptyMessage|emptyText|errorMessage|helperText|confirmText|cancelText|buttonText|heading|subheading|subtitle|header|content|message|detail))\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    let m;
    while ((m = propRegex.exec(js)) !== null) {
        const prop = m[1] || m[2];
        const val = m[3] !== undefined ? m[3] : m[4];
        addCandidate(val, `prop:${prop}`);
    }

    const condPropRegex = /(?:(?:"(aria-label|data-tooltip-content)")|\b(label|sublabel|title|placeholder|description|shortDescription|tooltip|tooltipText|tooltipContent|ariaLabel|emptyMessage|emptyText|errorMessage|helperText|confirmText|cancelText|buttonText|heading|subheading|subtitle|header|content|message|detail))\s*:\s*[^,?{}]+?\?\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    while ((m = condPropRegex.exec(js)) !== null) {
        const prop = m[1] || m[2];
        addCandidate(m[3] ?? m[4], `condProp:${prop}`);
        addCandidate(m[5] ?? m[6], `condProp:${prop}`);
    }

    const ternaryRegex = /(?:return|\b[a-zA-Z0-9_$]+\s*=)\s*[^;{}()]+?\?\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    while ((m = ternaryRegex.exec(js)) !== null) {
        addCandidate(m[1] ?? m[2], 'ternary');
        addCandidate(m[3] ?? m[4], 'ternary');
    }

    const ceRegex = /createElement\(\s*(?:[A-Za-z0-9_$.]+|"[a-z0-9-]+")\s*,\s*(?:null|void 0|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|[A-Za-z0-9_$.]+)\s*,([\s\S]{1,400}?)\)/g;
    while ((m = ceRegex.exec(js)) !== null) {
        const childrenChunk = m[1];
        const strMatches = childrenChunk.matchAll(/(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g);
        for (const sm of strMatches) {
            const idxInChunk = sm.index;
            const before = childrenChunk.slice(Math.max(0, idxInChunk - 25), idxInChunk);
            if (/(?:className|name|variant|size|id|key|type|role|href|target|rel|place|to|mode|style|stroke|fill|d|viewBox|data-[a-z-]+)\s*:\s*$/.test(before)) {
                continue;
            }
            addCandidate(sm[1] ?? sm[2], 'jsx:child');
        }
    }

    // 4. createElement 直接传递字符串子节点 (避免子节点包含括号如 "(invoked with /browser)" 时被 ceRegex 误截断)
    const directCeRegex = /createElement\(\s*(?:[A-Za-z0-9_$.]+|"[a-z0-9-]+")\s*,\s*(?:null|void 0|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|[A-Za-z0-9_$.]+)\s*,\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    while ((m = directCeRegex.exec(js)) !== null) {
        addCandidate(m[1] ?? m[2], 'jsx:child');
    }

    // 5. 条件属性单侧字符串匹配 (覆盖形如 description: cond ? "str" : expr 及 cond ? expr : "str" 的非对称三元表达式)
    const condPropSingleRegex = /(?:(?:"(aria-label|data-tooltip-content)")|\b(label|sublabel|title|placeholder|description|shortDescription|tooltip|tooltipText|tooltipContent|ariaLabel|emptyMessage|emptyText|errorMessage|helperText|confirmText|cancelText|buttonText|heading|subheading|subtitle|header|content|message|detail))\s*:\s*[^,?{}]+?\?\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    while ((m = condPropSingleRegex.exec(js)) !== null) {
        const prop = m[1] || m[2];
        addCandidate(m[3] ?? m[4], `condProp:${prop}`);
    }
    const condPropRightRegex = /(?:(?:"(aria-label|data-tooltip-content)")|\b(label|sublabel|title|placeholder|description|shortDescription|tooltip|tooltipText|tooltipContent|ariaLabel|emptyMessage|emptyText|errorMessage|helperText|confirmText|cancelText|buttonText|heading|subheading|subtitle|header|content|message|detail))\s*:\s*[^,{}]+?\?[^:{}]+?:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    while ((m = condPropRightRegex.exec(js)) !== null) {
        const prop = m[1] || m[2];
        addCandidate(m[3] ?? m[4], `condProp:${prop}`);
    }
    const getterPropRegex = /\bget\s+(label|sublabel|title|placeholder|description|shortDescription|tooltip|tooltipText|tooltipContent|ariaLabel|emptyMessage|emptyText|heading|subheading|subtitle|header|content|message|detail)\(\)\s*\{\s*return\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
    while ((m = getterPropRegex.exec(js)) !== null) {
        addCandidate(m[2] ?? m[3], `getter:${m[1]}`);
    }

    // 6. 反引号模板字面量（属性与 createElement 直接子节点）
    const templatePropRegex = /(?:(?:"(aria-label|data-tooltip-content)")|\b(label|sublabel|title|placeholder|description|shortDescription|tooltip|tooltipText|tooltipContent|ariaLabel|emptyMessage|emptyText|errorMessage|helperText|confirmText|cancelText|buttonText|heading|subheading|subtitle|header|content|message|detail))\s*:\s*`((?:[^`\\]|\\.)*)`/g;
    while ((m = templatePropRegex.exec(js)) !== null) {
        const tpl = normalizeTemplateLiteral(m[3]);
        if (tpl && tpl.length <= 600 && !tpl.trimStart().startsWith('<')) {
            addCandidate(tpl, `tplProp:${m[1] || m[2]}`);
        }
    }

    const templateCeRegex = /createElement\(\s*(?:[A-Za-z0-9_$.]+|"[a-z0-9-]+")\s*,\s*(?:null|void 0|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|[A-Za-z0-9_$.]+)\s*,\s*`((?:[^`\\]|\\.)*)`/g;
    while ((m = templateCeRegex.exec(js)) !== null) {
        const tpl = normalizeTemplateLiteral(m[1]);
        if (tpl && tpl.length <= 600 && !tpl.trimStart().startsWith('<')) {
            addCandidate(tpl, 'tpl:jsx');
        }
    }

    return extracted;
}

function extractUiStringsFromI18nCatalog(catalog, extracted = new Map()) {
    if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
        return extracted;
    }
    for (const entry of Object.values(catalog)) {
        const raw = entry && typeof entry.message === 'string' ? entry.message : '';
        if (!raw) continue;
        // 跳过 ICU 复数/选择语法模板，避免将源码条件表达式写入词条基线
        if (/^\{\s*[A-Z0-9_]+\s*,\s*(?:plural|select|selectordinal)\s*,/i.test(raw)) continue;

        let hasPlaceholder = false;
        let s = raw.replace(/\$(?:START|END)_[A-Z0-9_]+\$/g, () => {
            hasPlaceholder = true;
            return '';
        });
        let slot = 0;
        const seenVars = new Map();
        s = s.replace(/\$([A-Z0-9_]+)\$/g, (_m, name) => {
            hasPlaceholder = true;
            if (!seenVars.has(name)) seenVars.set(name, slot++);
            return `{${seenVars.get(name)}}`;
        });

        s = normalizeUiText(s);
        if (!isNaturalUiString(s)) continue;
        if (!extracted.has(s)) extracted.set(s, new Set());
        extracted.get(s).add(hasPlaceholder ? 'i18n:tpl' : 'i18n:plain');
    }
    return extracted;
}

async function cmdScanUi(args = []) {
    const active = await requireActiveServer();
    if (!active) return;
    const { httpsPort } = active;
    const baseUrl = active.origin || `https://127.0.0.1:${httpsPort}`;
    const updateBaseline = args.includes('--update-baseline');

    let appVersion = 'unknown';
    try {
        const indexHtml = await fetchUrl(`${baseUrl}/`);
        const verMatch = indexHtml.match(/"appVersion"\s*:\s*"([^"]+)"/);
        if (verMatch) appVersion = verMatch[1];
    } catch (e) {
        console.warn(`[!] 获取客户端版本号失败: ${e.message}`);
    }

    console.log(`[*] 正在从客户端 (v${appVersion}) ${baseUrl}/main.js 提取全量界面与悬浮提示词条...`);
    const js = await fetchUrl(`${baseUrl}/main.js`);
    const extracted = extractUiStringsFromBundle(js);
    const bundleCount = extracted.size;

    let i18nCount = 0;
    try {
        const i18nRaw = await fetchUrl(`${baseUrl}/i18n/en.json`, 8000);
        if (i18nRaw && i18nRaw.trimStart().startsWith('{')) {
            const i18nCatalog = JSON.parse(i18nRaw);
            const before = extracted.size;
            extractUiStringsFromI18nCatalog(i18nCatalog, extracted);
            i18nCount = Object.keys(i18nCatalog).length;
            console.log(`[√] 检测到官方 i18n 词库 (/i18n/en.json: ${i18nCount} 条)，合并去重后新增提取 ${extracted.size - before} 条。`);
        }
    } catch (e) {
        console.log(`[i] 未获取到 /i18n/en.json（旧版客户端可忽略）: ${e.message}`);
    }

    const allStrings = [...extracted.keys()].sort();
    console.log(`[√] 提取完成！共扫描到 ${allStrings.length} 条界面与悬浮提示词条 (main.js: ${bundleCount}${i18nCount ? `, i18n/en.json: ${i18nCount} 原始键` : ''})。`);

    // 加载现有全量中文字典
    const dictsDir = path.join(__dirname, '..', 'dicts');
    const dictResult = loadDictNormalizedKeys(dictsDir, { lowercase: true });
    if (dictResult.hasError) {
        process.exitCode = 1;
    }
    const dictSet = dictResult.keySet;
    const dictLowerSet = dictResult.lowerSet;

    // 与 Git 基准文件 (scripts/ui_strings_baseline.json) 对比
    const baselinePath = path.join(__dirname, 'ui_strings_baseline.json');
    let addedStrings = allStrings;
    let baselineReadFailed = false;
    if (fs.existsSync(baselinePath)) {
        try {
            const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
            if (!baselineData || typeof baselineData !== 'object') {
                throw new Error('ui_strings_baseline.json 解析结果为空或非对象');
            }
            const baseList = Array.isArray(baselineData) ? baselineData : (Array.isArray(baselineData.strings) ? baselineData.strings : null);
            if (!baseList) {
                throw new Error('ui_strings_baseline.json 缺少 strings 数组');
            }
            const baseSet = new Set(baseList);
            const curSet = new Set(allStrings);

            addedStrings = allStrings.filter(s => !baseSet.has(s));
            const removedStrings = baseList.filter(s => !curSet.has(s));

            console.log('\n------------------ 版本升级增量对比 (UI Diff) ------------------');
            console.log(`基准版本: v${baselineData.version || '未知'} (${baseList.length} 条) | 当前版本: v${appVersion} (${allStrings.length} 条)`);
            if (addedStrings.length === 0 && removedStrings.length === 0) {
                console.log('[√] 与基准版本词条完全一致，本次未检测到任何界面词条变动！');
            } else {
                console.log(`[+] 新增界面/悬浮提示词条: ${addedStrings.length} 条 | [-] 移除旧词条: ${removedStrings.length} 条`);
            }
        } catch (e) {
            baselineReadFailed = true;
            console.warn('[!] 读取 UI 基准文件失败:', e.message);
            process.exitCode = 1;
        }
    } else {
        console.log('\n[i] 尚未建立 UI 词条基准文件 (scripts/ui_strings_baseline.json)。');
    }

    // 检查新增词条中有多少尚未翻译（区分静态词条与含 {0} 占位符的动态模板）
    const untranslatedRaw = addedStrings
        .filter(s => !dictSet.has(s) && !dictLowerSet.has(s.toLowerCase()))
        .map(s => ({
            str: s,
            cats: [...(extracted.get(s) || [])].join(','),
            kind: /\{\d+\}/.test(s) ? 'template' : 'static'
        }));
    const untranslatedStatic = untranslatedRaw.filter(x => x.kind === 'static');
    const untranslatedTemplates = untranslatedRaw.filter(x => x.kind === 'template');
    const untranslatedNew = [...untranslatedStatic, ...untranslatedTemplates];

    console.log('\n------------------ 新增词条汉化覆盖检查 ------------------');
    if (untranslatedNew.length === 0) {
        console.log('[√] 完美！所有新增界面与悬浮提示词条均已在中文词典中完成覆盖！');
    } else {
        if (untranslatedStatic.length === 0) {
            console.log('[√] 所有新增静态界面词条均已在 dicts/*.json 中覆盖！');
        } else {
            console.log(`[!] 发现 ${untranslatedStatic.length} 条新增未翻译【静态词条】（建议排查入词典）:`);
            for (const item of untranslatedStatic.slice(0, 40)) {
                console.log(`    * [${item.cats}] ${item.str}`);
            }
            if (untranslatedStatic.length > 40) {
                console.log(`    ... 以及另外 ${untranslatedStatic.length - 40} 条静态词条`);
            }
        }
        if (untranslatedTemplates.length > 0) {
            console.log(`[i] 另有 ${untranslatedTemplates.length} 条新增【动态模板】（含 {0} 占位符，按需检查 src/preload_runtime.js 的 DYNAMIC_RULES）:`);
            for (const item of untranslatedTemplates.slice(0, 15)) {
                console.log(`    ~ [${item.cats}] ${item.str}`);
            }
            if (untranslatedTemplates.length > 15) {
                console.log(`    ... 以及另外 ${untranslatedTemplates.length - 15} 条动态模板`);
            }
        }
        const scratchDir = path.join(__dirname, '..', 'scratch');
        fs.mkdirSync(scratchDir, { recursive: true });
        const diffOutPath = path.join(scratchDir, 'untranslated_ui_diff.json');
        fs.writeFileSync(diffOutPath, JSON.stringify(untranslatedNew, null, 2), 'utf8');
        console.log(`[√] 增量待翻译清单已输出至: ${diffOutPath}`);
    }

    if (updateBaseline) {
        if (baselineReadFailed || dictResult.hasError) {
            throw new Error('检测到基准或词典读取异常，已中止 --update-baseline 以防损坏基准文件');
        }
        const payload = {
            version: appVersion,
            updatedAt: new Date().toISOString().slice(0, 10),
            count: allStrings.length,
            strings: allStrings
        };
        fs.writeFileSync(baselinePath, JSON.stringify(payload, null, 2), 'utf8');
        console.log(`\n[√] 已将当前 v${appVersion} 全量 ${allStrings.length} 条 UI 词条写入基准文件: ${baselinePath}`);
    } else {
        console.log('\n提示: 翻译完成后，可加上参数 --update-baseline 将当前版本保存为新的对比基准。');
    }
}

async function main() {
    const [,, command, ...args] = process.argv;
    switch (command) {
        case 'port':
            await cmdPort();
            break;
        case 'search':
            await cmdSearch(args[0], args[1]);
            break;
        case 'slice':
            await cmdSlice(args[0], args[1]);
            break;
        case 'scan-marketplace':
            await cmdScanMarketplace(args);
            break;
        case 'scan-ui':
            await cmdScanUi(args);
            break;
        default:
            console.log('Antigravity 逆向与排查综合工具集 (dev_tool.js)');
            console.log('可用命令:');
            console.log('  node scripts/dev_tool.js port                                  - 检测语言服务器 PID 与端口');
            console.log('  node scripts/dev_tool.js search <keyword>                      - 在运行中的 live main.js 中搜索关键字');
            console.log('  node scripts/dev_tool.js slice <pos> [len]                     - 查看 live main.js 指定位置切片');
            console.log('  node scripts/dev_tool.js scan-marketplace [--update-baseline]  - 扫描本地插件/MCP 市场缓存，并与基准及词典进行增量对比');
            console.log('  node scripts/dev_tool.js scan-ui [--update-baseline]           - 扫描全量界面与悬浮提示词条，并与基准及词典进行增量对比');
            break;
    }
}

if (require.main === module) {
    main().catch(err => {
        console.error('[错误]', err.message);
        process.exitCode = 1;
    });
}

module.exports = {
    normalizeUiText,
    isNaturalUiString,
    extractUiStringsFromBundle,
    extractUiStringsFromI18nCatalog
};
