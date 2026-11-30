const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const autoheal = require('../scripts/autoheal');
const setup = require('../scripts/autoheal_setup');

const quietLogger = () => autoheal.createLogger({ quiet: true, logFile: null });

function makeInstallDir(t, { withAsar = true, content = 'official-asar' } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-autoheal-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const resources = path.join(dir, 'resources');
    fs.mkdirSync(resources, { recursive: true });
    if (withAsar) fs.writeFileSync(path.join(resources, 'app.asar'), content);
    return dir;
}

function baseDeps(overrides = {}) {
    return {
        quickRunning: () => false,
        updaterRunning: () => false,
        isRunning: () => false,
        resolveEffectivePrefs: () => ({ useTw: false, brandTitle: 'english', inherited: false }),
        saveLocalizationPref: () => {},
        spawnSync: () => {
            throw new Error('spawnSync 不应在本次用例中被调用');
        },
        ...overrides
    };
}

test('parseArgs：默认守护模式与参数校验', () => {
    const defaults = autoheal.parseArgs([]);
    assert.equal(defaults.mode, 'daemon');
    assert.equal(defaults.interval, 2);
    assert.equal(defaults.dryRun, false);

    const once = autoheal.parseArgs(['--once', '--dry-run', '--tw', '--interval', '5', '--brand-title', 'hidden']);
    assert.equal(once.mode, 'once');
    assert.equal(once.dryRun, true);
    assert.equal(once.explicitTw, true);
    assert.equal(once.interval, 5);
    assert.equal(once.brandTitle, 'hidden');

    assert.equal(autoheal.parseArgs(['--status']).mode, 'status');
    assert.equal(autoheal.parseArgs(['--stop']).mode, 'stop');
    assert.throws(() => autoheal.parseArgs(['--tw', '--sc']), /不能同时指定/);
    assert.throws(() => autoheal.parseArgs(['--interval', 'abc']), /--interval/);
    assert.throws(() => autoheal.parseArgs(['--unknown']), /未识别的参数/);
    assert.equal(autoheal.parseArgs(['--interval=0.1']).interval, 0.5);
});

test('decideAction：状态到动作的映射', () => {
    const base = { asarExists: true, localized: false, current: false, appRunning: false, updaterRunning: false, dryRun: false };
    assert.equal(autoheal.decideAction({ ...base, asarExists: false }), 'skip');
    assert.equal(autoheal.decideAction({ ...base, localized: true, current: true }), 'ok');
    assert.equal(autoheal.decideAction({ ...base, updaterRunning: true }), 'wait-updater');
    assert.equal(autoheal.decideAction({ ...base, appRunning: true }), 'wait-app');
    assert.equal(autoheal.decideAction(base), 'heal');
    assert.equal(autoheal.decideAction({ ...base, dryRun: true }), 'would-heal');
    // 已汉化但引擎/词库已更新时，仍需刷新。
    assert.equal(autoheal.decideAction({ ...base, localized: true, current: false }), 'heal');
});

test('checkOnce：dry-run 只报告动作，不写入任何文件', (t) => {
    const dir = makeInstallDir(t, { content: autoheal.SIGNATURE });
    let spawned = 0;
    const result = autoheal.checkOnce(
        { installDir: dir, dryRun: true, logger: quietLogger() },
        baseDeps({
            isLocalizationCurrent: () => false,
            spawnSync: () => { spawned++; return { status: 0 }; }
        })
    );
    assert.equal(result.action, 'would-heal');
    assert.equal(spawned, 0);
});

test('checkOnce：已汉化且为最新时不做任何操作', (t) => {
    const dir = makeInstallDir(t, { content: autoheal.SIGNATURE });
    const result = autoheal.checkOnce(
        { installDir: dir, logger: quietLogger() },
        baseDeps({
            isLocalized: () => true,
            isLocalizationCurrent: () => true,
            quickRunning: () => { throw new Error('已汉化时不应查询进程'); }
        })
    );
    assert.equal(result.action, 'ok');
});

test('checkOnce：客户端运行中或更新器运行中都会等待', (t) => {
    const dir = makeInstallDir(t);
    const waitingApp = autoheal.checkOnce(
        { installDir: dir, logger: quietLogger() },
        baseDeps({ isLocalized: () => false, quickRunning: () => true })
    );
    assert.equal(waitingApp.action, 'wait-app');

    const waitingUpdater = autoheal.checkOnce(
        { installDir: dir, logger: quietLogger() },
        baseDeps({ isLocalized: () => false, quickRunning: () => false, updaterRunning: () => true })
    );
    assert.equal(waitingUpdater.action, 'wait-updater');
});

test('checkOnce：客户端未运行时以 --no-kill 调用引擎并在成功后记录偏好', (t) => {
    const dir = makeInstallDir(t);
    let localizedCalls = 0;
    let spawnedArgs = null;
    let savedPref = null;

    const result = autoheal.checkOnce(
        { installDir: dir, explicitSc: true, logger: quietLogger() },
        baseDeps({
            isLocalized: () => {
                localizedCalls++;
                return localizedCalls > 1; // 首次检测为英文，注入成功后为中文
            },
            saveLocalizationPref: (installDir, pref) => { savedPref = { installDir, pref }; },
            spawnSync: (exe, args) => {
                spawnedArgs = { exe, args };
                return { status: 0, stdout: 'ok', stderr: '' };
            }
        })
    );

    assert.equal(result.action, 'healed');
    assert.ok(spawnedArgs.args.includes('--no-kill'));
    assert.ok(spawnedArgs.args.includes('--install-dir'));
    assert.equal(spawnedArgs.args[spawnedArgs.args.indexOf('--install-dir') + 1], dir);
    assert.equal(savedPref.installDir, dir);
    assert.equal(savedPref.pref.brandTitle, 'english');
});

test('checkOnce：引擎失败时返回 heal-failed 供下一轮重试', (t) => {
    const dir = makeInstallDir(t);
    const result = autoheal.checkOnce(
        { installDir: dir, logger: quietLogger() },
        baseDeps({
            isLocalized: () => false,
            spawnSync: () => ({ status: 1, stdout: '', stderr: 'boom' })
        })
    );
    assert.equal(result.action, 'heal-failed');
});

test('checkOnce：asar 未变化时走 stat 快速路径，不读取文件内容', (t) => {
    const dir = makeInstallDir(t, { content: autoheal.SIGNATURE });
    const stat = fs.statSync(path.join(dir, 'resources', 'app.asar'));
    const key = `${stat.size}:${stat.mtimeMs}`;
    const result = autoheal.checkOnce(
        { installDir: dir, skipIfUnchanged: true, lastKey: key, logger: quietLogger() },
        baseDeps({
            isLocalized: () => { throw new Error('快速路径不应读取 app.asar 内容'); }
        })
    );
    assert.equal(result.action, 'unchanged');

    const changed = autoheal.checkOnce(
        { installDir: dir, skipIfUnchanged: true, lastKey: 'stale', logger: quietLogger() },
        baseDeps({ isLocalized: () => true, isLocalizationCurrent: () => true })
    );
    assert.equal(changed.action, 'ok');
});

test('checkOnce：app.asar 缺失时安全跳过', (t) => {
    const dir = makeInstallDir(t, { withAsar: false });
    const result = autoheal.checkOnce(
        { installDir: dir, logger: quietLogger() },
        baseDeps({ detectInstallDir: () => dir })
    );
    assert.equal(result.action, 'skip');
});

test('buildEngineArgs：繁简偏好与品牌标题被正确传递', () => {
    const args = autoheal.buildEngineArgs('C:\\Antigravity', { useTw: true, brandTitle: 'translated' });
    assert.deepEqual(args, ['--brand-title', 'translated', '--no-kill', '--install-dir', 'C:\\Antigravity', '--tw']);
});

test('rotateLog：超过上限时轮转为 .1', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-log-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const logFile = path.join(dir, 'autoheal.log');
    fs.writeFileSync(logFile, 'x'.repeat(200), 'utf8');
    autoheal.rotateLog(logFile, 100);
    assert.equal(fs.existsSync(logFile), false);
    assert.equal(fs.readFileSync(`${logFile}.1`, 'utf8').length, 200);
});

test('createLogger：写入带时间戳的日志行', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-logline-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const logFile = path.join(dir, 'autoheal.log');
    const logger = autoheal.createLogger({ quiet: true, logFile, now: () => new Date(2026, 0, 2, 3, 4, 5) });
    logger.info('测试日志');
    const text = fs.readFileSync(logFile, 'utf8');
    assert.match(text, /^\[2026-01-02 03:04:05\] \[信息\] 测试日志/);
});

test('autoheal_setup：VBS 内容转义正确且包含守护参数', () => {
    const vbs = setup.buildVbs({
        nodePath: 'C:\\Program Files\\nodejs\\node.exe',
        scriptPath: 'C:\\repo\\scripts\\autoheal.js',
        repoRoot: 'C:\\repo',
        daemonArgs: ['--daemon', '--quiet', '--tw']
    });
    assert.match(vbs, /sh\.CurrentDirectory = "C:\\repo"/);
    assert.match(vbs, /sh\.Run """C:\\Program Files\\nodejs\\node\.exe"" ""C:\\repo\\scripts\\autoheal\.js"" --daemon --quiet --tw", 0, False/);
    assert.ok(vbs.includes('\r\n'));
});

test('autoheal_setup：daemon 参数由安装选项生成', () => {
    assert.deepEqual(setup.buildDaemonArgs({}), ['--daemon', '--quiet']);
    assert.deepEqual(
        setup.buildDaemonArgs({ interval: 5, explicitTw: true, brandTitle: 'hidden', installDir: 'D:\\AG' }),
        ['--daemon', '--quiet', '--interval', '5', '--tw', '--brand-title', 'hidden', '--install-dir', 'D:\\AG']
    );
    assert.throws(() => setup.parseArgs(['--tw', '--sc']), /不能同时指定/);
    assert.equal(setup.parseArgs(['--install']).action, 'install');
    assert.equal(setup.parseArgs(['--uninstall']).action, 'uninstall');
});
