#!/usr/bin/env node
/**
 * Antigravity 汉化自动修复守护进程（Windows）
 *
 * 背景：Antigravity 内置 electron-updater（autoDownload / autoInstallOnAppQuit），
 * 退出软件时会在后台静默覆盖 resources/app.asar，导致汉化丢失。
 * 启动器 ensure_localized.js 只能覆盖“通过启动器打开”的场景；
 * 本守护进程常驻后台，在 app.asar 被官方更新替换后、且客户端未运行时立即重新注入汉化，
 * 因此从任务栏、开始菜单或桌面图标直接打开也会保持中文。
 *
 * 用法：
 *   node scripts/autoheal.js --daemon            常驻守护（默认 2 秒轮询）
 *   node scripts/autoheal.js --once              只检查并修复一次
 *   node scripts/autoheal.js --once --dry-run    只报告将要执行的动作，不写入任何文件
 *   node scripts/autoheal.js --stop              停止后台守护进程
 *   node scripts/autoheal.js --status            查看守护进程与汉化状态
 *
 * 选项：
 *   --interval <秒>          轮询间隔，默认 2（客户端运行中会自动加快到 1 秒）
 *   --tw / --sc              强制繁体 / 简体（默认沿用上次安装偏好）
 *   --brand-title <值>       english / hidden / translated（默认沿用上次偏好）
 *   --install-dir <路径>     手动指定 Antigravity 安装目录
 *   --quiet                  不输出到控制台（仍写入日志文件）
 *
 * 安全约束：
 *   - 始终以 --no-kill 调用引擎，绝不主动结束正在运行的 Antigravity 进程；
 *   - 检测到客户端或官方更新安装器正在运行时不写入任何文件；
 *   - 使用 PID 文件保证单实例，日志超过 512KB 自动轮转。
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const child_process = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ENGINE_PATH = path.join(ROOT, 'localization_engine.js');
const SIGNATURE = '/* --- ANTIGRAVITY CHINESE LOCALIZATION START --- */';

const DEFAULT_INTERVAL_SECONDS = 2;
const RUNNING_INTERVAL_SECONDS = 1;
const LOG_MAX_BYTES = 512 * 1024;

const {
    detectInstallDir,
    isRunning,
    isLocalized,
    isLocalizationCurrent,
    saveLocalizationPref,
    resolveEffectivePrefs
} = require('./ensure_localized');

function getStateDir(env = process.env) {
    const base = process.platform === 'win32'
        ? (env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'))
        : (env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'));
    return path.join(base, 'antigravity-cn');
}

const STATE_DIR = getStateDir();
const PID_FILE = path.join(STATE_DIR, 'autoheal.pid');
const LOG_FILE = path.join(STATE_DIR, 'autoheal.log');

function formatTime(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
        `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function rotateLog(logFile, maxBytes = LOG_MAX_BYTES) {
    try {
        if (!fs.existsSync(logFile)) return;
        if (fs.statSync(logFile).size < maxBytes) return;
        const rotated = `${logFile}.1`;
        try { fs.unlinkSync(rotated); } catch (e) { /* 首次轮转时不存在 */ }
        fs.renameSync(logFile, rotated);
    } catch (e) {
        /* 日志轮转失败不应影响守护逻辑 */
    }
}

function createLogger(options = {}) {
    const quiet = Boolean(options.quiet);
    const logFile = options.logFile === undefined ? LOG_FILE : options.logFile;
    const echo = options.echo || ((line) => console.log(line));
    const now = options.now || (() => new Date());

    const write = (level, message) => {
        const line = `[${formatTime(now())}] [${level}] ${message}`;
        if (!quiet) {
            try { echo(line); } catch (e) { /* 控制台不可用时忽略 */ }
        }
        if (!logFile) return;
        try {
            fs.mkdirSync(path.dirname(logFile), { recursive: true });
            rotateLog(logFile);
            fs.appendFileSync(logFile, `${line}${os.EOL}`, 'utf8');
        } catch (e) {
            /* 日志写入失败不应影响守护逻辑 */
        }
    };

    return {
        info: (message) => write('信息', message),
        warn: (message) => write('警告', message),
        error: (message) => write('错误', message)
    };
}

function parseArgs(argv) {
    let mode = 'daemon';
    let interval = DEFAULT_INTERVAL_SECONDS;
    let explicitTw = false;
    let explicitSc = false;
    let installDir = null;
    let brandTitle = null;
    let dryRun = false;
    let quiet = false;
    let echo = true;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--daemon') {
            mode = 'daemon';
        } else if (arg === '--once') {
            mode = 'once';
        } else if (arg === '--stop') {
            mode = 'stop';
        } else if (arg === '--status') {
            mode = 'status';
        } else if (arg === '--dry-run') {
            dryRun = true;
        } else if (arg === '--quiet') {
            quiet = true;
        } else if (arg === '--no-echo') {
            echo = false;
        } else if (arg === '--tw') {
            explicitTw = true;
        } else if (arg === '--sc') {
            explicitSc = true;
        } else if (arg === '--interval') {
            if (i + 1 >= argv.length || !/^\d+(\.\d+)?$/.test(argv[i + 1])) {
                throw new Error('--interval 需要一个以秒为单位的数字，例如 --interval 2');
            }
            interval = Math.max(0.5, Number(argv[++i]));
        } else if (arg.startsWith('--interval=')) {
            const value = arg.slice('--interval='.length);
            if (!/^\d+(\.\d+)?$/.test(value)) {
                throw new Error('--interval= 需要一个以秒为单位的数字，例如 --interval=2');
            }
            interval = Math.max(0.5, Number(value));
        } else if (arg === '--install-dir') {
            if (i + 1 >= argv.length || !argv[i + 1] || argv[i + 1].startsWith('--')) {
                throw new Error('--install-dir 缺少有效的路径参数！');
            }
            installDir = argv[++i];
        } else if (arg.startsWith('--install-dir=')) {
            installDir = arg.slice('--install-dir='.length) || null;
            if (!installDir) throw new Error('--install-dir= 路径不能为空！');
        } else if (arg === '--brand-title') {
            if (i + 1 >= argv.length || !argv[i + 1] || argv[i + 1].startsWith('--')) {
                throw new Error('--brand-title 缺少有效的参数值（支持 english / hidden / translated）！');
            }
            brandTitle = argv[++i];
        } else if (arg.startsWith('--brand-title=')) {
            brandTitle = arg.slice('--brand-title='.length) || null;
            if (!brandTitle) throw new Error('--brand-title= 参数值不能为空！');
        } else {
            throw new Error(`未识别的参数: ${arg}（可用参数见 scripts/autoheal.js 顶部注释）`);
        }
    }

    if (explicitTw && explicitSc) {
        throw new Error('不能同时指定 --tw 与 --sc。');
    }

    return { mode, interval, explicitTw, explicitSc, installDir, brandTitle, dryRun, quiet, echo };
}

/**
 * 纯决策函数：根据当前状态决定本轮要做什么，便于单元测试。
 * 返回值：
 *   skip        app.asar 不存在（客户端未安装 / 正在更新）
 *   ok          已汉化且为最新
 *   wait-app    未汉化，但客户端正在运行（等退出后再修复）
 *   wait-updater 官方更新安装器正在运行（等它结束）
 *   heal        需要（且允许）立即修复
 *   would-heal  dry-run 模式下需要修复
 */
function decideAction({ asarExists, localized, current, appRunning, updaterRunning, dryRun }) {
    if (!asarExists) return 'skip';
    if (localized && current) return 'ok';
    if (updaterRunning) return 'wait-updater';
    if (appRunning) return 'wait-app';
    return dryRun ? 'would-heal' : 'heal';
}

function readPid() {
    try {
        const pid = Number.parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
        return Number.isInteger(pid) && pid > 0 ? pid : null;
    } catch (e) {
        return null;
    }
}

function isPidAlive(pid) {
    if (!pid) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        return e.code === 'EPERM';
    }
}

function acquirePidFile() {
    const existing = readPid();
    if (isPidAlive(existing)) {
        return { ok: false, pid: existing };
    }
    try {
        fs.mkdirSync(STATE_DIR, { recursive: true });
        fs.writeFileSync(PID_FILE, String(process.pid), 'utf8');
        return { ok: true, pid: process.pid };
    } catch (e) {
        return { ok: false, pid: null, error: e.message };
    }
}

function releasePidFile() {
    try {
        if (readPid() === process.pid) fs.unlinkSync(PID_FILE);
    } catch (e) {
        /* 进程退出时清理失败无影响，下次启动会覆盖 */
    }
}

function stopDaemon() {
    const pid = readPid();
    if (!isPidAlive(pid)) {
        try { fs.unlinkSync(PID_FILE); } catch (e) { /* 文件不存在 */ }
        return { stopped: false, reason: 'not-running' };
    }
    try {
        process.kill(pid, 'SIGTERM');
    } catch (e) {
        try {
            child_process.execFileSync('taskkill', ['/pid', String(pid), '/f'], { stdio: 'ignore', timeout: 8000 });
        } catch (err) {
            return { stopped: false, reason: err.message, pid };
        }
    }
    try { fs.unlinkSync(PID_FILE); } catch (e) { /* 已删除 */ }
    return { stopped: true, pid };
}

function quickRunning(execFileSyncFn = child_process.execFileSync) {
    try {
        const out = execFileSyncFn(
            'tasklist',
            ['/fi', 'imagename eq Antigravity.exe', '/nh'],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 5000 }
        );
        return String(out || '').toLowerCase().includes('antigravity.exe');
    } catch (e) {
        /* 查询失败时按“正在运行”处理，宁可不修复也不要损坏文件 */
        return true;
    }
}

function updaterRunning(execFileSyncFn = child_process.execFileSync, env = process.env) {
    if (process.platform !== 'win32') return false;
    const updaterDir = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'antigravity-updater') : null;
    if (!updaterDir || !fs.existsSync(updaterDir)) return false;
    try {
        const out = execFileSyncFn(
            'powershell',
            [
                '-NoProfile',
                '-Command',
                "Get-CimInstance Win32_Process -Filter \"Name='Antigravity-x64.exe' or Name='installer.exe'\" | " +
                "ForEach-Object { if ($_.ExecutablePath) { $_.ExecutablePath } }"
            ],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 8000 }
        );
        const needle = updaterDir.toLowerCase();
        return String(out || '')
            .split(/\r?\n/)
            .map((line) => line.trim().toLowerCase())
            .some((line) => line && line.includes(needle));
    } catch (e) {
        return false;
    }
}

function buildEngineArgs(installDir, prefs) {
    const args = [
        '--brand-title', prefs.brandTitle,
        '--no-kill',
        '--install-dir', installDir
    ];
    if (prefs.useTw) args.push('--tw');
    return args;
}

/**
 * 执行一次“检查 + 必要时修复”。
 * deps 允许测试注入，生产环境使用默认实现。
 */
function checkOnce(options = {}, deps = {}) {
    const logger = options.logger || createLogger({ quiet: options.quiet });
    const fsMod = deps.fs || fs;
    const execFileSyncFn = deps.execFileSync || child_process.execFileSync;
    const spawnSyncFn = deps.spawnSync || child_process.spawnSync;
    const detectInstallDirFn = deps.detectInstallDir || detectInstallDir;
    const isRunningFn = deps.isRunning || isRunning;
    const isLocalizedFn = deps.isLocalized || isLocalized;
    const isCurrentFn = deps.isLocalizationCurrent || isLocalizationCurrent;
    const quickRunningFn = deps.quickRunning || quickRunning;
    const updaterRunningFn = deps.updaterRunning || updaterRunning;
    const resolvePrefsFn = deps.resolveEffectivePrefs || resolveEffectivePrefs;
    const savePrefFn = deps.saveLocalizationPref || saveLocalizationPref;

    let installDir;
    try {
        installDir = detectInstallDirFn(options.installDir, execFileSyncFn);
    } catch (e) {
        logger.error(`未找到 Antigravity 安装目录: ${e.message}`);
        return { action: 'error', reason: e.message };
    }
    if (!installDir) {
        logger.error('未找到 Antigravity 安装目录，可用 --install-dir 指定。');
        return { action: 'error', reason: 'install-dir-not-found' };
    }

    const asarPath = path.join(installDir, 'resources', 'app.asar');
    if (!fsMod.existsSync(asarPath)) {
        return { action: 'skip', installDir };
    }

    // 快速路径：asar 未变化时直接跳过（守护进程每 2 秒轮询也不产生大量磁盘读取）。
    let statKey = null;
    try {
        const stat = fsMod.statSync(asarPath);
        statKey = `${stat.size}:${stat.mtimeMs}`;
    } catch (e) {
        return { action: 'skip', installDir };
    }
    if (options.skipIfUnchanged && options.lastKey && options.lastKey === statKey) {
        return { action: 'unchanged', installDir, statKey };
    }

    const localized = isLocalizedFn(asarPath);
    const parsed = {
        explicitTw: Boolean(options.explicitTw),
        explicitSc: Boolean(options.explicitSc),
        brandTitle: options.brandTitle === undefined ? null : options.brandTitle
    };
    const prefs = resolvePrefsFn({ parsed, installDir, asarPath, localized });
    const current = localized ? isCurrentFn(asarPath, prefs) : false;

    let appRunning = false;
    let updaterIsRunning = false;
    if (!(localized && current)) {
        appRunning = quickRunningFn(execFileSyncFn);
        if (!appRunning) updaterIsRunning = updaterRunningFn(execFileSyncFn);
    }

    const action = decideAction({
        asarExists: true,
        localized,
        current,
        appRunning,
        updaterRunning: updaterIsRunning,
        dryRun: Boolean(options.dryRun)
    });

    if (action === 'heal') {
        // 真正写入前再做一次严格检查，确认运行中的进程不属于当前安装目录。
        try {
            if (isRunningFn(installDir, execFileSyncFn)) {
                return { action: 'wait-app', installDir, prefs, localized, statKey };
            }
        } catch (e) {
            logger.warn(`无法确认 Antigravity 运行状态，已跳过本次修复: ${e.message}`);
            return { action: 'wait-app', installDir, prefs, localized, statKey };
        }

        logger.info('检测到 app.asar 未汉化（可能已被官方更新覆盖），正在重新注入…');
        const engineArgs = buildEngineArgs(installDir, prefs);
        const result = spawnSyncFn(process.execPath, [ENGINE_PATH, ...engineArgs], {
            cwd: ROOT,
            encoding: 'utf8',
            timeout: 180000
        });

        if (result && result.error) {
            logger.error(`调用汉化引擎失败: ${result.error.message}`);
            return { action: 'heal-failed', installDir, prefs, statKey };
        }
        const output = String((result && result.stdout) || '').trim();
        if (result && result.status === 0 && isLocalizedFn(asarPath)) {
            savePrefFn(installDir, prefs);
            logger.info('汉化已恢复（下次打开 Antigravity 即为中文界面）。');
            return { action: 'healed', installDir, prefs, statKey };
        }
        const detail = String((result && (result.stderr || result.stdout)) || output || '').trim();
        logger.error(`重新注入失败（退出码 ${result ? result.status : 'unknown'}）: ${detail.slice(0, 800)}`);
        return { action: 'heal-failed', installDir, prefs, statKey };
    }

    return { action, installDir, prefs, localized, current, statKey };
}

function describeAction(result) {
    switch (result.action) {
        case 'ok': return '已汉化，无需处理。';
        case 'unchanged': return 'app.asar 未变化，跳过本轮检查。';
        case 'skip': return '未找到 app.asar，跳过本轮检查。';
        case 'wait-app': return '客户端正在运行，等待其退出后再修复。';
        case 'wait-updater': return '官方更新安装器正在运行，等待其结束后再修复。';
        case 'would-heal': return '需要重新注入汉化（dry-run，未写入任何文件）。';
        case 'healed': return '汉化已恢复。';
        case 'heal-failed': return '重新注入失败，将在下一轮重试。';
        case 'error': return `检查失败: ${result.reason || '未知错误'}`;
        default: return result.action;
    }
}

function runDaemon(options, deps = {}) {
    const logger = options.logger || createLogger({ quiet: options.quiet });
    const intervalMs = Math.max(500, Math.round(options.interval * 1000));
    const runningIntervalMs = Math.min(intervalMs, RUNNING_INTERVAL_SECONDS * 1000);

    const lock = acquirePidFile();
    if (!lock.ok) {
        if (lock.pid) {
            logger.warn(`已有守护进程在运行（PID ${lock.pid}），本次不重复启动。`);
            return 0;
        }
        logger.error(`无法写入 PID 文件: ${lock.error || '未知错误'}`);
        return 1;
    }

    let stopped = false;
    let timer = null;
    let lastKey = null;
    let lastAction = null;
    let asarKey = null;
    let installDir = options.installDir;

    const cleanup = () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        releasePidFile();
    };
    const shutdown = (signal) => {
        logger.info(`收到 ${signal}，守护进程退出。`);
        cleanup();
        process.exit(0);
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGHUP', () => shutdown('SIGHUP'));

    logger.info(`汉化自动修复守护已启动（PID ${process.pid}，轮询 ${options.interval}s）。`);
    logger.info(`日志文件: ${LOG_FILE}`);
    logger.info('提示：完全退出 Antigravity 后，官方更新会静默覆盖 app.asar，本守护会在覆盖完成后自动补回汉化。');

    const tick = () => {
        if (stopped) return;
        let result;
        try {
            // 仅在上一轮确认为「已汉化」时才走 stat 快速路径；
            // 等待客户端退出 / 等待更新器时 asar 可能不变，必须继续检查进程状态。
            const canFastPath = lastAction === 'ok' || lastAction === 'unchanged';
            result = checkOnce({
                ...options,
                installDir,
                skipIfUnchanged: canFastPath,
                lastKey: asarKey
            }, deps);
        } catch (e) {
            logger.error(`检查过程中出现异常: ${e.message}`);
            result = { action: 'error', reason: e.message };
        }
        lastAction = result.action;

        if (result.statKey) asarKey = result.statKey;
        if (result.installDir) installDir = result.installDir;
        if (result.action === 'error') installDir = options.installDir; // 失败后重新探测安装目录

        // 仅在状态变化时写日志，避免每 2 秒刷屏。
        const key = `${result.action}:${result.installDir || ''}`;
        if (key !== lastKey) {
            if (result.action === 'ok') logger.info(describeAction(result));
            else if (result.action === 'skip' || result.action === 'error') logger.error(describeAction(result));
            else if (result.action !== 'unchanged') logger.info(describeAction(result));
            lastKey = key;
        }

        let nextDelay = intervalMs;
        if (result.action === 'wait-app' || result.action === 'wait-updater') {
            nextDelay = runningIntervalMs;
        } else if (result.action === 'error' || result.action === 'skip') {
            nextDelay = Math.max(intervalMs, 30000); // 安装目录异常时退避，避免反复查注册表
        }
        timer = setTimeout(tick, nextDelay);
    };

    tick();
    // 守护进程依靠定时器保持存活；该 Promise 仅用于兼容 async 调用方。
    return new Promise((resolve) => {
        process.on('exit', () => {
            cleanup();
            resolve(0);
        });
    });
}

function printStatus(logger = createLogger({})) {
    const pid = readPid();
    const alive = isPidAlive(pid);
    logger.info(`守护进程: ${alive ? `运行中（PID ${pid}）` : '未运行'}`);
    logger.info(`状态目录: ${STATE_DIR}`);
    const result = checkOnce({ dryRun: true, logger }, {});
    logger.info(`安装目录: ${result.installDir || '未找到'}`);
    logger.info(`汉化状态: ${result.action === 'ok' ? '已汉化' : describeAction(result)}`);
    return alive ? 0 : 2;
}

function main(argv = process.argv.slice(2), deps = {}) {
    let options;
    try {
        options = parseArgs(argv);
    } catch (e) {
        createLogger({ quiet: false }).error(`[错误] ${e.message}`);
        return 1;
    }

    const logger = createLogger({ quiet: options.quiet, echo: options.echo ? undefined : () => {} });

    if (options.mode === 'stop') {
        const result = stopDaemon();
        if (result.stopped) logger.info(`已停止守护进程（PID ${result.pid}）。`);
        else logger.info('守护进程当前未运行。');
        return 0;
    }

    if (options.mode === 'status') {
        return printStatus(logger);
    }

    if (process.platform !== 'win32') {
        logger.warn('自动修复守护目前仅支持 Windows；macOS / Linux 请在更新后重新运行安装脚本。');
        return 1;
    }

    if (options.mode === 'once') {
        const result = checkOnce(options, deps);
        logger.info(describeAction(result));
        if (result.action === 'ok') return 0;
        if (result.action === 'healed' || result.action === 'would-heal') return 0;
        return 2;
    }

    runDaemon(options, deps);
    return null; // 守护进程常驻，不返回退出码
}

if (require.main === module) {
    const code = main();
    if (typeof code === 'number') process.exitCode = code;
}

module.exports = {
    parseArgs,
    decideAction,
    createLogger,
    rotateLog,
    checkOnce,
    buildEngineArgs,
    describeAction,
    getStateDir,
    readPid,
    isPidAlive,
    stopDaemon,
    STATE_DIR,
    PID_FILE,
    LOG_FILE,
    SIGNATURE,
    main
};
