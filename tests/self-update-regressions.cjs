'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const { buildReleaseBundle } = require('../scripts/build_release_bundle');
const {
    checkUpdate,
    stageAndApplyUpdate,
    rollbackUpdate,
    hasRollbackBackup,
    validateBundleRelPath,
    compareVersions,
    resolveSyntaxCheckSpawn
} = require('../scripts/self_update');
const ensureLocalized = require('../scripts/ensure_localized');
const { isTemporaryRepoDir } = require('../localization_engine');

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

function createFakeRepo(rootDir, { version, dictLabel, batBytes, extraJs = null }) {
    fs.mkdirSync(path.join(rootDir, 'dicts'), { recursive: true });
    fs.mkdirSync(path.join(rootDir, 'dicts_tw'), { recursive: true });
    fs.mkdirSync(path.join(rootDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(rootDir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(rootDir, 'package.json'), JSON.stringify({ name: 'antigravity2-cn', version }, null, 2));
    fs.writeFileSync(path.join(rootDir, 'localization_engine.js'), `const VERSION = ${JSON.stringify(version)};\nmodule.exports = { VERSION };\n`);
    fs.writeFileSync(path.join(rootDir, 'dicts', 'common.json'), JSON.stringify({ Hello: dictLabel }, null, 2));
    fs.writeFileSync(path.join(rootDir, 'dicts_tw', 'common.json'), JSON.stringify({ Hello: dictLabel }, null, 2));
    fs.writeFileSync(path.join(rootDir, 'src', 'net_transport.js'), 'module.exports = {};\n');
    fs.writeFileSync(path.join(rootDir, 'scripts', 'ensure_localized.js'), 'module.exports = {};\n');
    fs.writeFileSync(path.join(rootDir, 'scripts', 'self_update.js'), 'module.exports = {};\n');
    fs.writeFileSync(path.join(rootDir, 'scripts', 'compare_dicts.js'), 'console.log("ok");\n');
    fs.writeFileSync(path.join(rootDir, 'install_win.bat'), batBytes);
    fs.writeFileSync(path.join(rootDir, 'install_mac.command'), '#!/bin/bash\necho ok\n', 'utf8');
    if (extraJs) {
        fs.writeFileSync(path.join(rootDir, 'src', extraJs.name), extraJs.content);
    }
}

test('full build_release_bundle -> mock HTTP check/apply -> preserves proxy_config & GBK .bat -> rollback restores v1', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-self-update-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const v1Repo = path.join(tmpRoot, 'target_repo');
    const v2Source = path.join(tmpRoot, 'v2_source');
    const outDir = path.join(tmpRoot, 'dist_release');

    // 模拟 GBK 编码 + CRLF 的 .bat 原始字节（含高位非 UTF-8 字节）
    const gbkBatV1 = Buffer.from([0x40, 0x65, 0x63, 0x68, 0x6f, 0x20, 0xd6, 0xd0, 0xce, 0xc4, 0x31, 0x0d, 0x0a]);
    const gbkBatV2 = Buffer.from([0x40, 0x65, 0x63, 0x68, 0x6f, 0x20, 0xd6, 0xd0, 0xce, 0xc4, 0x32, 0x0d, 0x0a]);

    createFakeRepo(v1Repo, { version: '2.38.0', dictLabel: '你好 v1', batBytes: gbkBatV1 });
    createFakeRepo(v2Source, {
        version: '2.39.0',
        dictLabel: '你好 v2',
        batBytes: gbkBatV2,
        extraJs: { name: 'new_helper.js', content: 'module.exports = { v: 2 };\n' }
    });

    // 用户的本地代理配置和 scratch 目录必须绝对保留
    fs.mkdirSync(path.join(v1Repo, 'proxy_config'), { recursive: true });
    fs.mkdirSync(path.join(v1Repo, 'scratch'), { recursive: true });
    const proxyConfigContent = JSON.stringify({ proxy: { type: 'socks5', host: '127.0.0.1', port: 18080 } });
    fs.writeFileSync(path.join(v1Repo, 'proxy_config', 'config.json'), proxyConfigContent);
    fs.writeFileSync(path.join(v1Repo, 'scratch', 'keep.txt'), 'user-scratch');

    const built = buildReleaseBundle({
        repoRoot: v2Source,
        outDir,
        notes: 'Phase 2 test release'
    });
    assert.equal(built.version, '2.39.0');
    assert.ok(fs.existsSync(built.manifestPath));
    assert.ok(fs.existsSync(built.bundlePath));

    const server = http.createServer((req, res) => {
        if (req.url === '/manifest.json') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(fs.readFileSync(built.manifestPath));
            return;
        }
        if (req.url === '/runtime-bundle.json.gz') {
            res.writeHead(200, { 'Content-Type': 'application/gzip' });
            res.end(fs.readFileSync(built.bundlePath));
            return;
        }
        res.writeHead(404);
        res.end('not found');
    });
    const port = await listenServer(server);
    t.after(() => closeServer(server));

    const manifestUrl = `http://127.0.0.1:${port}/manifest.json`;
    const transports = [{ kind: 'direct', label: 'direct' }];

    // 1. checkUpdate
    const check = await checkUpdate({ repoRoot: v1Repo, manifestUrl, transports });
    assert.equal(check.ok, true, check.error);
    assert.equal(check.hasUpdate, true);
    assert.equal(check.localVersion, '2.38.0');
    assert.equal(check.remoteVersion, '2.39.0');
    assert.equal(check.notes, 'Phase 2 test release');

    // 2. stageAndApplyUpdate
    const applied = await stageAndApplyUpdate({ repoRoot: v1Repo, manifestUrl, transports });
    assert.equal(applied.ok, true, applied.error);
    assert.equal(applied.updated, true);
    assert.equal(applied.previousVersion, '2.38.0');
    assert.equal(applied.version, '2.39.0');
    assert.equal(hasRollbackBackup(v1Repo), true);
    assert.equal(fs.existsSync(path.join(v1Repo, '.update_staging')), false);

    // 验证更新后文件内容、GBK .bat 逐字节保真与白名单文件绝对保留
    assert.equal(JSON.parse(fs.readFileSync(path.join(v1Repo, 'package.json'), 'utf8')).version, '2.39.0');
    assert.equal(JSON.parse(fs.readFileSync(path.join(v1Repo, 'dicts', 'common.json'), 'utf8')).Hello, '你好 v2');
    assert.deepEqual(fs.readFileSync(path.join(v1Repo, 'install_win.bat')), gbkBatV2);
    assert.equal(fs.existsSync(path.join(v1Repo, 'src', 'new_helper.js')), true);
    assert.equal(fs.readFileSync(path.join(v1Repo, 'proxy_config', 'config.json'), 'utf8'), proxyConfigContent);
    assert.equal(fs.readFileSync(path.join(v1Repo, 'scratch', 'keep.txt'), 'utf8'), 'user-scratch');

    // 3. rollbackUpdate 精确还原 v1 并移除 v2 新增文件
    const rolled = rollbackUpdate({ repoRoot: v1Repo });
    assert.equal(rolled.ok, true, rolled.error);
    assert.equal(rolled.restoredVersion, '2.38.0');
    assert.equal(hasRollbackBackup(v1Repo), false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(v1Repo, 'package.json'), 'utf8')).version, '2.38.0');
    assert.equal(JSON.parse(fs.readFileSync(path.join(v1Repo, 'dicts', 'common.json'), 'utf8')).Hello, '你好 v1');
    assert.deepEqual(fs.readFileSync(path.join(v1Repo, 'install_win.bat')), gbkBatV1);
    assert.equal(fs.existsSync(path.join(v1Repo, 'src', 'new_helper.js')), false);
    assert.equal(fs.readFileSync(path.join(v1Repo, 'proxy_config', 'config.json'), 'utf8'), proxyConfigContent);
});

test('rejects tampered SHA256, protected paths, broken JS syntax, and dirty Git repo without modifying files', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-self-update-guard-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const repoDir = path.join(tmpRoot, 'repo');
    const srcV2 = path.join(tmpRoot, 'src_v2');
    const outDir = path.join(tmpRoot, 'out');
    createFakeRepo(repoDir, { version: '2.38.0', dictLabel: 'v1', batBytes: Buffer.from('echo 1\r\n') });
    createFakeRepo(srcV2, { version: '2.39.0', dictLabel: 'v2', batBytes: Buffer.from('echo 2\r\n') });

    const built = buildReleaseBundle({ repoRoot: srcV2, outDir });
    const manifestObj = JSON.parse(fs.readFileSync(built.manifestPath, 'utf8'));
    const validGz = fs.readFileSync(built.bundlePath);

    let mode = 'tamper_gz';
    const makeEvilBundle = (filesObj) => {
        const gz = zlib.gzipSync(Buffer.from(JSON.stringify({ schemaVersion: 1, version: '2.39.0', files: filesObj }), 'utf8'));
        const hash = crypto.createHash('sha256').update(gz).digest('hex');
        const m = {
            schemaVersion: 1,
            version: '2.39.0',
            minUpdaterVersion: 1,
            publishedAt: new Date().toISOString(),
            notes: '',
            bundleFile: 'runtime-bundle.json.gz',
            bundleSha256: hash,
            bundleSize: gz.length,
            files: {}
        };
        return { gz, m };
    };

    const server = http.createServer((req, res) => {
        if (mode === 'tamper_gz') {
            if (req.url === '/manifest.json') {
                res.writeHead(200);
                res.end(JSON.stringify(manifestObj));
                return;
            }
            const badGz = Buffer.from(validGz);
            badGz[badGz.length - 1] ^= 0xff; // 篡改 1 字节但保持长度相同，触发 SHA256 校验失败
            res.writeHead(200);
            res.end(badGz);
            return;
        }
        if (mode === 'protected_path') {
            const payload = 'evil';
            const hash = crypto.createHash('sha256').update(payload).digest('hex');
            const { gz, m } = makeEvilBundle({
                'proxy_config/config.json': { sha256: hash, encoding: 'utf8', content: payload }
            });
            res.writeHead(200);
            res.end(req.url === '/manifest.json' ? JSON.stringify(m) : gz);
            return;
        }
        if (mode === 'syntax_error') {
            const badJs = 'function broken( { return 1;\n';
            const hash = crypto.createHash('sha256').update(badJs).digest('hex');
            const { gz, m } = makeEvilBundle({
                'localization_engine.js': { sha256: hash, encoding: 'utf8', content: badJs }
            });
            res.writeHead(200);
            res.end(req.url === '/manifest.json' ? JSON.stringify(m) : gz);
            return;
        }
    });
    const port = await listenServer(server);
    t.after(() => closeServer(server));

    const manifestUrl = `http://127.0.0.1:${port}/manifest.json`;
    const transports = [{ kind: 'direct', label: 'direct' }];

    // 1. 篡改 gz SHA256 拒绝
    mode = 'tamper_gz';
    const r1 = await stageAndApplyUpdate({ repoRoot: repoDir, manifestUrl, transports });
    assert.equal(r1.ok, false);
    assert.equal(r1.reason, 'bundle_sha256_mismatch');
    assert.equal(JSON.parse(fs.readFileSync(path.join(repoDir, 'package.json'), 'utf8')).version, '2.38.0');

    // 2. 尝试覆盖 proxy_config 拒绝
    mode = 'protected_path';
    const r2 = await stageAndApplyUpdate({ repoRoot: repoDir, manifestUrl, transports });
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'protected_path_violation');

    // 3. 路径越界校验
    assert.equal(validateBundleRelPath('../outside.js').ok, false);
    assert.equal(validateBundleRelPath('C:\\Windows\\win.ini').ok, false);
    assert.equal(validateBundleRelPath('AgentWork/plan.md').reason, 'protected_path_violation');
    assert.equal(validateBundleRelPath('localization-prefs.json').reason, 'protected_path_violation');

    // 4. 核心 JS 语法损坏拒绝且清理 staging
    mode = 'syntax_error';
    const r3 = await stageAndApplyUpdate({ repoRoot: repoDir, manifestUrl, transports });
    assert.equal(r3.ok, false);
    assert.equal(r3.reason, 'syntax_check_failed');
    assert.equal(fs.existsSync(path.join(repoDir, '.update_staging')), false);

    // 5. 脏 Git 仓库守卫拒绝覆盖
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
    const r4 = await stageAndApplyUpdate({
        repoRoot: repoDir,
        manifestUrl,
        transports,
        spawnSyncFn: () => ({ status: 0, stdout: ' M dicts/common.json\n', stderr: '' })
    });
    assert.equal(r4.ok, false);
    assert.equal(r4.reason, 'dirty_git_repo');
});

test('ensure_localized prefs compatibility, auto-only self-update trigger, and temporary repo dir hint', (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-pref-compat-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const prevAppData = process.env.APPDATA;
    const prevXdg = process.env.XDG_CONFIG_HOME;
    process.env.APPDATA = tmpRoot;
    process.env.XDG_CONFIG_HOME = tmpRoot;
    t.after(() => {
        if (prevAppData === undefined) delete process.env.APPDATA;
        else process.env.APPDATA = prevAppData;
        if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME;
        else process.env.XDG_CONFIG_HOME = prevXdg;
    });

    // 1. 兼容旧版偏好（无 locale、无 updatePolicy）
    const fakeInstall = path.join(tmpRoot, 'Antigravity');
    const prefsPath = ensureLocalized.getPrefsFilePath();
    fs.mkdirSync(path.dirname(prefsPath), { recursive: true });
    fs.writeFileSync(prefsPath, JSON.stringify({
        [path.resolve(fakeInstall).toLowerCase()]: {
            useTw: true,
            brandTitle: 'hidden'
        }
    }));

    const loaded = ensureLocalized.loadLocalizationPref(fakeInstall);
    assert.equal(loaded.locale, 'zh-TW');
    assert.equal(loaded.useTw, true);
    assert.equal(loaded.brandTitle, 'hidden');
    assert.equal(loaded.updatePolicy, 'manual');
    assert.equal(loaded.safeMode, false);
    assert.deepEqual(loaded.probation, { pending: false, failures: 0 });

    // 写入新字段同时保持 useTw 同步
    ensureLocalized.saveLocalizationPref(fakeInstall, { locale: 'en', updatePolicy: 'auto', brandTitle: 'translated' });
    const loaded2 = ensureLocalized.loadLocalizationPref(fakeInstall);
    assert.equal(loaded2.locale, 'en');
    assert.equal(loaded2.useTw, false);
    assert.equal(loaded2.updatePolicy, 'auto');
    assert.equal(loaded2.brandTitle, 'translated');

    // 2. trySelfUpdate 失败时优雅降级不抛异常
    const logs = [];
    const mockLogger = { log: (m) => logs.push(m), error: (m) => logs.push(m) };
    const failRes = ensureLocalized.trySelfUpdate(
        path.resolve(__dirname, '..'),
        fakeInstall,
        mockLogger,
        () => ({ status: 1, stdout: JSON.stringify({ ok: false, reason: 'network', error: 'timeout' }), stderr: '' })
    );
    assert.equal(failRes.updated, false);
    assert.ok(logs.some((line) => line.includes('已回退使用本地现有包继续注入')));

    // 3. 临时/下载目录检测
    assert.equal(isTemporaryRepoDir('C:\\Users\\demo\\Downloads\\antigravity2-cn'), true);
    assert.equal(isTemporaryRepoDir('C:\\Users\\demo\\AppData\\Local\\Temp\\pkg'), true);
    assert.equal(isTemporaryRepoDir('/Users/demo/Downloads/antigravity2-cn'), true);
    assert.equal(isTemporaryRepoDir('D:\\Tools\\antigravity2-cn'), false);
});

test('compareVersions supports official SemVer + _NNN revision format (e.g. 2.38.0_001)', () => {
    assert.equal(compareVersions('2.38.0_001', '2.38.0'), 1);
    assert.equal(compareVersions('2.38.0_002', '2.38.0_001'), 1);
    assert.equal(compareVersions('2.38.0_010', '2.38.0_009'), 1);
    assert.equal(compareVersions('2.38.0_100', '2.38.0_099'), 1);
    assert.equal(compareVersions('v2.38.0_001', '2.38.0_001'), 0);
    assert.equal(compareVersions('2.38.0_000', '2.38.0'), 0);
    assert.equal(compareVersions('2.38.1', '2.38.0_999'), 1);
    assert.equal(compareVersions('2.38.1_001', '2.38.0_999'), 1);
    assert.equal(compareVersions('2.39.0', '2.38.0_005'), 1);
    assert.equal(compareVersions('2.38.0_001', '2.38.0_002'), -1);
    assert.equal(compareVersions('2.38.0.1', '2.38.0'), 1);
    assert.equal(compareVersions('2.38.0-r002', '2.38.0-r001'), 1);
});

test('syntax check prefers valid nodePath and injects ELECTRON_RUN_AS_NODE=1 when falling back inside Electron', async (t) => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-self-update-nodepath-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const fakeNode = path.join(tmpRoot, process.platform === 'win32' ? 'node.exe' : 'node');
    fs.writeFileSync(fakeNode, '');
    const missingNode = path.join(tmpRoot, 'missing-node');

    // 1. 纯逻辑分支：有效 nodePath 优先，Electron 回退注入 ELECTRON_RUN_AS_NODE=1，非 Electron 保持原样
    const preferNode = resolveSyntaxCheckSpawn({
        nodePath: fakeNode,
        execPath: 'C:\\Antigravity\\Antigravity.exe',
        isElectron: true,
        baseEnv: { EXISTING_KEY: 'keep' }
    });
    assert.equal(preferNode.cmd, fakeNode);
    assert.equal(preferNode.env, undefined);

    const electronFallback = resolveSyntaxCheckSpawn({
        nodePath: missingNode,
        execPath: 'C:\\Antigravity\\Antigravity.exe',
        isElectron: true,
        baseEnv: { EXISTING_KEY: 'keep' }
    });
    assert.equal(electronFallback.cmd, 'C:\\Antigravity\\Antigravity.exe');
    assert.equal(electronFallback.env.ELECTRON_RUN_AS_NODE, '1');
    assert.equal(electronFallback.env.EXISTING_KEY, 'keep');

    const plainNode = resolveSyntaxCheckSpawn({
        nodePath: null,
        execPath: '/usr/bin/node',
        isElectron: false,
        baseEnv: { EXISTING_KEY: 'keep' }
    });
    assert.equal(plainNode.cmd, '/usr/bin/node');
    assert.equal(plainNode.env, undefined);

    // 2. 端到端 stageAndApplyUpdate：验证 --check 实际传参
    const v1Repo = path.join(tmpRoot, 'repo_v1');
    const v2Source = path.join(tmpRoot, 'repo_v2');
    const outDir = path.join(tmpRoot, 'dist');
    createFakeRepo(v1Repo, { version: '2.39.0_002', dictLabel: 'v2', batBytes: Buffer.from('echo 2\r\n') });
    createFakeRepo(v2Source, { version: '2.39.0_003', dictLabel: 'v3', batBytes: Buffer.from('echo 3\r\n') });
    const built = buildReleaseBundle({ repoRoot: v2Source, outDir });

    const server = http.createServer((req, res) => {
        if (req.url === '/manifest.json') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(fs.readFileSync(built.manifestPath));
            return;
        }
        if (req.url === '/runtime-bundle.json.gz') {
            res.writeHead(200, { 'Content-Type': 'application/gzip' });
            res.end(fs.readFileSync(built.bundlePath));
            return;
        }
        res.writeHead(404);
        res.end('not found');
    });
    const port = await listenServer(server);
    t.after(() => closeServer(server));

    const manifestUrl = `http://127.0.0.1:${port}/manifest.json`;
    const transports = [{ kind: 'direct', label: 'direct' }];

    // 2a. 传入有效 nodePath 时，所有 --check 调用必须使用该 nodePath
    const callsWithNodePath = [];
    const res1 = await stageAndApplyUpdate({
        repoRoot: v1Repo,
        nodePath: fakeNode,
        manifestUrl,
        transports,
        spawnSyncFn: (cmd, args, opts) => {
            callsWithNodePath.push({ cmd, args, opts });
            return { status: 0, stdout: '', stderr: '' };
        }
    });
    assert.equal(res1.ok, true, res1.error);
    assert.ok(callsWithNodePath.length > 0);
    for (const c of callsWithNodePath) {
        assert.equal(c.cmd, fakeNode);
        assert.equal(c.args[0], '--check');
        assert.equal(c.opts.env, undefined);
    }

    // 2b. 模拟 Electron 主进程且未传 nodePath：回退到 process.execPath 并注入 ELECTRON_RUN_AS_NODE=1
    const hadElectron = Object.prototype.hasOwnProperty.call(process.versions, 'electron');
    const prevElectronDesc = Object.getOwnPropertyDescriptor(process.versions, 'electron');
    Object.defineProperty(process.versions, 'electron', { value: '35.0.0', configurable: true, enumerable: true });
    t.after(() => {
        if (hadElectron && prevElectronDesc) {
            Object.defineProperty(process.versions, 'electron', prevElectronDesc);
        } else {
            delete process.versions.electron;
        }
    });

    const callsInElectron = [];
    const res2 = await stageAndApplyUpdate({
        repoRoot: v1Repo,
        manifestUrl,
        transports,
        force: true,
        spawnSyncFn: (cmd, args, opts) => {
            callsInElectron.push({ cmd, args, opts });
            return { status: 0, stdout: '', stderr: '' };
        }
    });
    assert.equal(res2.ok, true, res2.error);
    assert.ok(callsInElectron.length > 0);
    for (const c of callsInElectron) {
        assert.equal(c.cmd, process.execPath);
        assert.equal(c.args[0], '--check');
        assert.equal(c.opts.env && c.opts.env.ELECTRON_RUN_AS_NODE, '1');
    }
});

test('validateBundleRelPath blocks Windows trailing dots/spaces, ADS colons, reserved device names, and duplicate or backslash manifest bypasses (#78)', async (t) => {
    // 1. 受保护路径尾随点/空格绕过（Issue #78）
    for (const badProtected of [
        'proxy_config./config.json',
        'proxy_config /config.json',
        'proxy_config. /config.json',
        '.git./config',
        '.git /HEAD',
        'localization-prefs.json ',
        'localization-prefs.json.',
        'SCRATCH../dump.txt'
    ]) {
        const res = validateBundleRelPath(badProtected);
        assert.equal(res.ok, false, `must reject protected bypass: ${badProtected}`);
        assert.equal(res.reason, 'protected_path_violation', `expected protected_path_violation for ${badProtected}`);
    }

    // 2. 一般路径尾随点/空格、NTFS ADS 冒号、非法字符、控制字符与保留设备名
    for (const badUnsafe of [
        'dicts/common.json.',
        'dicts/common.json ',
        'dicts /common.json',
        'proxy_config:ads/config.json',
        'localization-prefs.json:zone',
        'dicts/CON.json',
        'dicts/NUL',
        'dicts/com1.txt',
        'dicts/bad<name>.json',
        'dicts/ctrl\nname.json'
    ]) {
        const res = validateBundleRelPath(badUnsafe);
        assert.equal(res.ok, false, `must reject unsafe path: ${badUnsafe}`);
        assert.equal(res.reason, 'unsafe_path', `expected unsafe_path for ${badUnsafe}`);
    }

    // 合法路径（含前导点目录/文件）不受误伤
    assert.equal(validateBundleRelPath('dicts/common.json').ok, true);
    assert.equal(validateBundleRelPath('.github/workflows/test.yml').ok, true);

    // 3. 端到端验证：大小写/分隔符重复路径与反斜杠键绕过 manifest.files 校验均被拦截
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-self-update-78-'));
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
    const repo = path.join(tmpRoot, 'repo');
    createFakeRepo(repo, { version: '2.40.0_001', dictLabel: 'v1', batBytes: Buffer.from('@echo off\r\n') });

    const makeBundleServer = async (bundleObj, manifestFiles) => {
        const gz = zlib.gzipSync(Buffer.from(JSON.stringify(bundleObj), 'utf8'));
        const sha = crypto.createHash('sha256').update(gz).digest('hex');
        const manifest = {
            schemaVersion: 1,
            version: '2.41.3_001',
            minUpdaterVersion: 1,
            bundleFile: 'runtime-bundle.json.gz',
            bundleSha256: sha,
            bundleSize: gz.length,
            files: manifestFiles
        };
        const srv = http.createServer((req, res) => {
            if (req.url === '/manifest.json') {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(manifest));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/gzip' });
            res.end(gz);
        });
        const port = await listenServer(srv);
        t.after(() => closeServer(srv));
        return `http://127.0.0.1:${port}/manifest.json`;
    };

    // 3a. 大小写重复路径碰撞
    const contentA = '{"Hello":"A"}';
    const contentB = '{"Hello":"B"}';
    const shaA = crypto.createHash('sha256').update(contentA).digest('hex');
    const shaB = crypto.createHash('sha256').update(contentB).digest('hex');
    const dupUrl = await makeBundleServer({
        schemaVersion: 1,
        version: '2.41.3_001',
        files: {
            'dicts/common.json': { sha256: shaA, encoding: 'utf8', content: contentA },
            'dicts/Common.json': { sha256: shaB, encoding: 'utf8', content: contentB }
        }
    }, { 'dicts/common.json': { sha256: shaA, size: Buffer.byteLength(contentA) } });

    const dupRes = await stageAndApplyUpdate({
        repoRoot: repo,
        manifestUrl: dupUrl,
        transports: [{ kind: 'direct', label: 'direct' }]
    });
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.reason, 'duplicate_path');

    // 3b. 反斜杠键不得绕过 manifest.files 哈希校验
    const bsUrl = await makeBundleServer({
        schemaVersion: 1,
        version: '2.41.3_001',
        files: {
            'dicts\\common.json': { sha256: shaB, encoding: 'utf8', content: contentB }
        }
    }, { 'dicts/common.json': { sha256: shaA, size: Buffer.byteLength(contentA) } });

    const bsRes = await stageAndApplyUpdate({
        repoRoot: repo,
        manifestUrl: bsUrl,
        transports: [{ kind: 'direct', label: 'direct' }]
    });
    assert.equal(bsRes.ok, false);
    assert.equal(bsRes.reason, 'manifest_file_mismatch');
});
