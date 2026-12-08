/**
 * ensure_localized.js — 启动前自检汉化（Windows）
 *
 * 背景：Antigravity 自带 electron-updater，autoDownload=true 且 autoInstallOnAppQuit=true，
 * 退出软件时会静默安装已下载的更新包并整包替换 resources\app.asar，汉化随之丢失。
 *
 * 用法：
 *   node scripts/ensure_localized.js                 # 仅检查并报告状态
 *   node scripts/ensure_localized.js --fix           # 未汉化且软件未运行时自动重新注入
 *   node scripts/ensure_localized.js --fix --launch  # 自动修复后启动 Antigravity
 * 支持 --tw / --sc、--brand-title <mode>、--install-dir <dir>（不支持 --huifu）。
 * 退出码：0 = 已汉化（或已修复）；2 = 未汉化且未修复；1 = 出错或修复失败。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const child_process = require('child_process');
const { readAsarLayout } = require('../src/asar_patcher');
const { isSafeLaunchArg, extractSafeLaunchArgsFromArgv } = require('../src/main_patches');

const ROOT = path.resolve(__dirname, '..');
const SIGNATURE_START = '/* --- ANTIGRAVITY CHINESE LOCALIZATION START --- */';
const SIGNATURE_END = '/* --- ANTIGRAVITY CHINESE LOCALIZATION END --- */';

const BRAND_TITLE_ALIASES = {
    english: 'english',
    en: 'english',
    default: 'english',
    hidden: 'hidden',
    hide: 'hidden',
    none: 'hidden',
    translated: 'translated',
    chinese: 'translated',
    cn: 'translated',
    zh: 'translated'
};

const LOG_TRANSLATIONS_TW = [
    ['[提示] 自检启动器目前仅支持 Windows；macOS 请在更新后重新运行 install_mac.command。', '[提示] 自檢啟動器目前僅支援 Windows；macOS 請在更新後重新執行 install_mac.command。'],
    ['[错误] 未找到 Antigravity 安装目录，可用 --install-dir 指定。', '[錯誤] 找不到 Antigravity 安裝目錄，可用 --install-dir 指定。'],
    ['[检测] 安装目录: ', '[偵測] 安裝目錄: '],
    ['[检测] 汉化状态: 已汉化（检测到本地词库或引擎已更新，需同步刷新）', '[偵測] 漢化狀態: 已漢化（偵測到本機詞庫或引擎已更新，需同步重新整理）'],
    ['[检测] 汉化状态: 已汉化', '[偵測] 漢化狀態: 已漢化'],
    ['[检测] 汉化状态: 未汉化（可能已被官方自动更新覆盖）', '[偵測] 漢化狀態: 未漢化（可能已被官方自動更新覆蓋）'],
    ['[检测] 运行状态: 正在运行', '[偵測] 執行狀態: 正在執行'],
    ['[检测] 运行状态: 未运行', '[偵測] 執行狀態: 未執行'],
    ['[偏好] 沿用已保存的汉化配置: ', '[偏好] 沿用已儲存的漢化設定: '],
    ['繁体中文', '繁體中文'],
    ['简体中文', '簡體中文'],
    ['[提示] 检测到已下载的官方更新包: ', '[提示] 偵測到已下載的官方更新封裝: '],
    ['退出 Antigravity 时它会被静默安装并覆盖汉化；下次通过本启动器打开会自动修复。', '結束 Antigravity 時它會被靜默安裝並覆蓋漢化；下次透過本啟動器開啟會自動修復。'],
    ['[跳过] Antigravity 正在运行，为避免强制关闭您的会话，本次不自动修复。请完全退出后再运行。', '[跳過] Antigravity 正在執行，為避免強制關閉您的對話，本次不自動修復。請完全結束後再執行。'],
    ['[修复] 正在重新注入汉化: ', '[修復] 正在重新注入漢化: '],
    ['[√] 汉化已恢复。', '[√] 漢化已恢復。'],
    ['[×] 重新注入失败（退出码 ', '[×] 重新注入失敗（結束碼 '],
    ['），已中止启动客户端，请查看上方信息。', '），已中止啟動用戶端，請查看上方資訊。'],
    ['[启动] 已启动 Antigravity。', '[啟動] 已啟動 Antigravity。'],
    ['[启动] 已启动 Antigravity（保留参数: ', '[啟動] 已啟動 Antigravity（保留參數: '],
    ['[同步] 检测到本地工作区存在未提交改动，跳过自动更新以保留本地修改。', '[同步] 偵測到本機工作區存在未提交變更，跳過自動更新以保留本機修改。'],
    ['[同步] 检查 Git 工作区失败，跳过自动更新: ', '[同步] 檢查 Git 工作區失敗，跳過自動更新: '],
    ['[同步] 当前分支未配置上游跟踪分支，跳过自动更新。', '[同步] 目前分支未設定上游追蹤分支，跳過自動更新。'],
    ['[同步] 拉取上游更新失败，已回退使用本地版本: ', '[同步] 拉取上游更新失敗，已回退使用本機版本: '],
    ['[同步] 自动更新异常，已回退使用本地版本: ', '[同步] 自動更新異常，已回退使用本機版本: '],
    ['[同步] 已快进同步最新汉化词库与引擎。', '[同步] 已快轉同步最新漢化詞庫與引擎。'],
    ['[自更新] 已自动更新汉化包至 v', '[自更新] 已自動更新漢化包至 v'],
    ['[自更新] 自动检查/下载汉化包失败，已回退使用本地现有包继续注入: ', '[自更新] 自動檢查/下載漢化包失敗，已回退使用本機現有包繼續注入: '],
    ['[提示] Antigravity 已在运行，未重复启动。', '[提示] Antigravity 已在執行，未重複啟動。'],
    ['[×] 客户端当前未汉化，已中止启动（请使用 --fix 自动修复后再启动）。', '[×] 用戶端目前未漢化，已中止啟動（請使用 --fix 自動修復後再啟動）。'],
    ['[错误] 未找到 ', '[錯誤] 找不到 '],
    ['[错误]', '[錯誤]']
];

function translateTwLog(msg) {
    let out = String(msg);
    for (const [sc, tw] of LOG_TRANSLATIONS_TW) {
        if (out.includes(sc)) {
            out = out.split(sc).join(tw);
        }
    }
    return out;
}

function createLogger(useTw) {
    const formatArgs = args => (useTw ? args.map(a => (typeof a === 'string' ? translateTwLog(a) : a)) : args);
    return {
        log: (...args) => console.log(...formatArgs(args)),
        error: (...args) => console.error(...formatArgs(args))
    };
}

function parseArgs(argv) {
    let fix = false;
    let launchApp = false;
    let sync = false;
    let explicitTw = false;
    let explicitSc = false;
    let installDir = null;
    let brandTitle = null;
    let afterUpdate = false;
    let parentPid = null;
    let preAsar = null;
    let installerPath = null;
    let relaunch = false;
    let forceReinject = false;
    let timeoutMs = 300000;
    let pollMs = 500;
    const launchArgs = [];
    const seenLaunchArgs = new Set();
    const passthrough = [];

    const readValue = (flag, idx) => {
        if (idx + 1 >= argv.length || !argv[idx + 1] || argv[idx + 1].startsWith('--')) {
            throw new Error(`${flag} 缺少有效的参数值！`);
        }
        return argv[idx + 1];
    };

    const addLaunchArg = (raw) => {
        const trimmed = String(raw || '').trim();
        if (!isSafeLaunchArg(trimmed)) {
            throw new Error(`--launch-arg 参数值不在安全白名单内: ${trimmed}`);
        }
        if (!seenLaunchArgs.has(trimmed)) {
            seenLaunchArgs.add(trimmed);
            launchArgs.push(trimmed);
        }
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--fix') {
            fix = true;
        } else if (arg === '--launch') {
            launchApp = true;
        } else if (arg === '--sync') {
            sync = true;
        } else if (arg === '--after-update') {
            afterUpdate = true;
        } else if (arg === '--relaunch') {
            relaunch = true;
        } else if (arg === '--force-reinject') {
            forceReinject = true;
        } else if (arg === '--launch-arg') {
            if (i + 1 >= argv.length || !argv[i + 1]) {
                throw new Error('--launch-arg 缺少有效的参数值！');
            }
            addLaunchArg(argv[++i]);
        } else if (arg.startsWith('--launch-arg=')) {
            const val = arg.slice('--launch-arg='.length);
            if (!val) throw new Error('--launch-arg= 参数值不能为空！');
            addLaunchArg(val);
        } else if (arg === '--parent-pid') {
            const val = Number.parseInt(readValue('--parent-pid', i++), 10);
            if (!Number.isInteger(val) || val <= 0) throw new Error('--parent-pid 必须为正整数！');
            parentPid = val;
        } else if (arg === '--pre-asar') {
            preAsar = readValue('--pre-asar', i++);
        } else if (arg === '--installer') {
            installerPath = readValue('--installer', i++);
        } else if (arg === '--timeout-ms') {
            const val = Number.parseInt(readValue('--timeout-ms', i++), 10);
            if (!Number.isInteger(val) || val <= 0) throw new Error('--timeout-ms 必须为正整数！');
            timeoutMs = val;
        } else if (arg === '--poll-ms') {
            const val = Number.parseInt(readValue('--poll-ms', i++), 10);
            if (!Number.isInteger(val) || val < 50) throw new Error('--poll-ms 必须为 >= 50 的整数！');
            pollMs = val;
        } else if (arg === '--tw') {
            explicitTw = true;
        } else if (arg === '--sc') {
            explicitSc = true;
        } else if (arg === '--huifu') {
            throw new Error('ensure_localized.js 不支持 --huifu 参数；如需卸载恢复英文原版，请直接运行 localization_engine.js --huifu。');
        } else if (arg === '--install-dir') {
            if (i + 1 >= argv.length || !argv[i + 1] || argv[i + 1].startsWith('--')) {
                throw new Error('--install-dir 缺少有效的路径参数！');
            }
            installDir = argv[++i];
        } else if (arg.startsWith('--install-dir=')) {
            installDir = arg.slice('--install-dir='.length);
            if (!installDir) {
                throw new Error('--install-dir= 路径不能为空！');
            }
        } else if (arg === '--brand-title') {
            if (i + 1 >= argv.length || !argv[i + 1] || argv[i + 1].startsWith('--')) {
                throw new Error('--brand-title 缺少有效的参数值（支持 english / hidden / translated）！');
            }
            brandTitle = argv[++i];
        } else if (arg.startsWith('--brand-title=')) {
            brandTitle = arg.slice('--brand-title='.length);
            if (!brandTitle) {
                throw new Error('--brand-title= 参数值不能为空！');
            }
        } else {
            passthrough.push(arg);
        }
    }

    if (explicitTw && explicitSc) {
        throw new Error('不能同时指定 --tw 与 --sc。');
    }

    if (brandTitle !== null) {
        const normalizedBrand = BRAND_TITLE_ALIASES[brandTitle.toLowerCase()];
        if (!normalizedBrand) {
            throw new Error(`未识别的 --brand-title 参数值 "${brandTitle}"（支持 english / hidden / translated）。`);
        }
        brandTitle = normalizedBrand;
    }

    return {
        fix,
        launch: launchApp,
        sync,
        explicitTw,
        explicitSc,
        installDir,
        brandTitle,
        afterUpdate,
        parentPid,
        preAsar,
        installerPath,
        relaunch,
        forceReinject,
        launchArgs,
        timeoutMs,
        pollMs,
        passthrough
    };
}

function normalizeInstallDir(rawDir) {
    if (!rawDir) return null;
    let resolved = path.resolve(rawDir);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile() && /app\.asar$/i.test(resolved)) {
        resolved = path.dirname(resolved);
    }
    if (/[\\/]resources$/i.test(resolved) && fs.existsSync(path.join(resolved, 'app.asar'))) {
        resolved = path.dirname(resolved);
    }
    return resolved;
}

function hasResources(dir) {
    return !!dir && fs.existsSync(path.join(dir, 'resources', 'app.asar'));
}

function cleanRegistryIconPath(rawValue) {
    let v = String(rawValue || '').trim();
    v = v.replace(/,\s*-?\d+\s*$/, '').trim();
    v = v.replace(/^"|"$/g, '').trim();
    if (/\.exe$/i.test(v)) {
        v = path.dirname(v);
    }
    return v;
}

function detectInstallDir(manualDir, execFileSyncFn = child_process.execFileSync) {
    if (manualDir) {
        const normalized = normalizeInstallDir(manualDir);
        if (!normalized || !hasResources(normalized)) {
            throw new Error(`手动指定的安装目录无效或未找到 resources\\app.asar: ${manualDir}`);
        }
        return normalized;
    }

    const candidates = [];
    const seen = new Set();
    const addCandidate = (candidate) => {
        if (!candidate) return;
        const normalized = normalizeInstallDir(candidate);
        if (!normalized) return;
        const key = normalized.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            candidates.push(normalized);
        }
    };

    addCandidate(process.env.ANTIGRAVITY_INSTALL_DIR);
    addCandidate(process.env.ANTIGRAVITY_HOME);

    for (const root of [
        'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
        'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
        'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
    ]) {
        try {
            const out = execFileSyncFn(
                'cmd',
                ['/d', '/u', '/c', `reg query "${root}" /s /f Antigravity /d`],
                { encoding: 'utf16le', stdio: 'pipe', timeout: 5000, windowsHide: true }
            );
            for (const line of String(out || '').split(/\r?\n/)) {
                const m = line.match(/^\s*(InstallLocation|DisplayIcon)\s+REG_\w+\s+(.+)$/i);
                if (!m) continue;
                addCandidate(cleanRegistryIconPath(m[2]));
            }
        } catch (e) { /* 注册表根可能不存在或无权限，继续尝试其余候选路径 */ }
    }

    for (const drive of ['C', 'D', 'E', 'F']) {
        addCandidate(`${drive}:\\Programs\\Antigravity`);
        addCandidate(`${drive}:\\Antigravity`);
    }
    if (process.env.ProgramFiles) addCandidate(path.join(process.env.ProgramFiles, 'Antigravity'));
    if (process.env['ProgramFiles(x86)']) addCandidate(path.join(process.env['ProgramFiles(x86)'], 'Antigravity'));
    addCandidate('C:\\Program Files\\Antigravity');
    if (process.env.LOCALAPPDATA) addCandidate(path.join(process.env.LOCALAPPDATA, 'Programs', 'antigravity'));

    return candidates.find(hasResources) || null;
}

function queryTasklistHasAntigravity(execFileSyncFn) {
    try {
        const out = execFileSyncFn(
            'tasklist',
            ['/fi', 'imagename eq Antigravity.exe', '/nh'],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 5000, windowsHide: true }
        );
        return String(out || '').toLowerCase().includes('antigravity.exe');
    } catch (e) {
        throw new Error(`无法通过 tasklist 检测 Antigravity.exe 运行状态: ${e.message}`);
    }
}

function isRunning(installDir, execFileSyncFn = child_process.execFileSync) {
    if (!queryTasklistHasAntigravity(execFileSyncFn)) {
        return false;
    }

    let psOut;
    try {
        psOut = execFileSyncFn(
            'powershell',
            [
                '-NoProfile',
                '-Command',
                "Get-CimInstance Win32_Process -Filter \"Name='Antigravity.exe'\" | ForEach-Object { if ($_.ExecutablePath) { $_.ExecutablePath } else { '__EMPTY_PATH__' } }"
            ],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 8000, windowsHide: true }
        );
    } catch (e) {
        throw new Error(`检测到 Antigravity.exe 正在运行，但无法查询进程路径，已中止操作以防止文件损坏: ${e.message}`);
    }

    const lines = String(psOut || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (lines.includes('__EMPTY_PATH__')) {
        throw new Error('检测到 Antigravity.exe 正在运行，但无法读取其可执行路径（可能以管理员权限运行）。请先完全退出 Antigravity 后重试。');
    }
    if (lines.length === 0) {
        if (queryTasklistHasAntigravity(execFileSyncFn)) {
            throw new Error('检测到 Antigravity.exe 正在运行，但未能获取任何进程路径。请先完全退出 Antigravity 后重试。');
        }
        return false;
    }

    const target = path.resolve(installDir).toLowerCase();
    return lines.some(p => path.dirname(path.resolve(p)).toLowerCase() === target);
}

function isLocalized(asarPath) {
    return fs.readFileSync(asarPath).indexOf(Buffer.from(SIGNATURE_START, 'utf8')) !== -1;
}

function getPrefsFilePath() {
    const baseDir = process.platform === 'win32'
        ? (process.env.APPDATA || process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Roaming'))
        : (process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'));
    return path.join(baseDir, 'Antigravity', 'localization-prefs.json');
}

function normalizeLocaleValue(rawLocale, fallbackUseTw = false) {
    if (rawLocale === 'zh-CN' || rawLocale === 'zh-TW' || rawLocale === 'en') return rawLocale;
    return fallbackUseTw ? 'zh-TW' : 'zh-CN';
}

function normalizeUpdatePolicy(rawPolicy) {
    if (rawPolicy === 'manual' || rawPolicy === 'notify' || rawPolicy === 'auto') return rawPolicy;
    return 'manual';
}

function readLocalPackVersion(repoRoot = ROOT) {
    try {
        const pkgPath = path.join(repoRoot, 'package.json');
        if (!fs.existsSync(pkgPath)) return null;
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : null;
    } catch {
        return null;
    }
}

function normalizePrefEntry(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const locale = normalizeLocaleValue(entry.locale, Boolean(entry.useTw));
    const probationRaw = entry.probation && typeof entry.probation === 'object' ? entry.probation : null;
    return {
        ...entry,
        locale,
        useTw: locale === 'zh-TW',
        brandTitle: String(entry.brandTitle || 'english'),
        updatePolicy: normalizeUpdatePolicy(entry.updatePolicy),
        updateChannel: (entry.updateChannel === 'auto' || entry.updateChannel === 'mirror' || entry.updateChannel === 'proxy' || entry.updateChannel === 'direct')
            ? entry.updateChannel
            : 'auto',
        updateMirrorUrl: typeof entry.updateMirrorUrl === 'string' ? entry.updateMirrorUrl : '',
        updateProxyUrl: typeof entry.updateProxyUrl === 'string' ? entry.updateProxyUrl : '',
        packVersion: typeof entry.packVersion === 'string' ? entry.packVersion : null,
        stagedVersion: typeof entry.stagedVersion === 'string' ? entry.stagedVersion : null,
        safeMode: Boolean(entry.safeMode),
        probation: {
            pending: Boolean(probationRaw && probationRaw.pending),
            failures: Number.isInteger(probationRaw && probationRaw.failures) && probationRaw.failures >= 0 ? probationRaw.failures : 0
        },
        lastCheckedAt: typeof entry.lastCheckedAt === 'string' ? entry.lastCheckedAt : null,
        lastKnownRemoteVersion: typeof entry.lastKnownRemoteVersion === 'string' ? entry.lastKnownRemoteVersion : null
    };
}

function loadLocalizationPref(installDir) {
    try {
        const prefsPath = getPrefsFilePath();
        if (!fs.existsSync(prefsPath)) return null;
        const raw = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const entry = raw[path.resolve(installDir).toLowerCase()];
        return normalizePrefEntry(entry);
    } catch (e) {
        return null;
    }
}

function saveLocalizationPref(installDir, pref) {
    try {
        const prefsPath = getPrefsFilePath();
        let data = {};
        if (fs.existsSync(prefsPath)) {
            const raw = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                data = raw;
            }
        }
        const key = path.resolve(installDir).toLowerCase();
        const prevEntry = normalizePrefEntry(data[key]);
        const locale = (pref && typeof pref.locale === 'string')
            ? normalizeLocaleValue(pref.locale, Boolean(pref.useTw))
            : (pref && typeof pref.useTw === 'boolean'
                ? (pref.useTw ? 'zh-TW' : 'zh-CN')
                : (prevEntry ? prevEntry.locale : 'zh-CN'));
        const autoSync = typeof (pref && pref.autoSync) === 'boolean'
            ? pref.autoSync
            : Boolean(prevEntry && prevEntry.autoSync === true);
        const updatePolicy = (pref && typeof pref.updatePolicy === 'string')
            ? normalizeUpdatePolicy(pref.updatePolicy)
            : (prevEntry ? prevEntry.updatePolicy : 'manual');
        const rawChannel = (pref && typeof pref.updateChannel === 'string') ? pref.updateChannel : (prevEntry ? prevEntry.updateChannel : 'auto');
        const updateChannel = (rawChannel === 'auto' || rawChannel === 'mirror' || rawChannel === 'proxy' || rawChannel === 'direct')
            ? rawChannel
            : 'auto';
        const updateMirrorUrl = (pref && typeof pref.updateMirrorUrl === 'string')
            ? pref.updateMirrorUrl
            : (prevEntry && typeof prevEntry.updateMirrorUrl === 'string' ? prevEntry.updateMirrorUrl : '');
        const updateProxyUrl = (pref && typeof pref.updateProxyUrl === 'string')
            ? pref.updateProxyUrl
            : (prevEntry && typeof prevEntry.updateProxyUrl === 'string' ? prevEntry.updateProxyUrl : '');
        const packVersion = (pref && pref.packVersion !== undefined)
            ? pref.packVersion
            : (readLocalPackVersion(ROOT) || (prevEntry ? prevEntry.packVersion : null));
        const stagedVersion = (pref && pref.stagedVersion !== undefined)
            ? pref.stagedVersion
            : (prevEntry ? prevEntry.stagedVersion : null);
        const safeMode = typeof (pref && pref.safeMode) === 'boolean'
            ? pref.safeMode
            : Boolean(prevEntry && prevEntry.safeMode);
        const probation = (pref && pref.probation && typeof pref.probation === 'object')
            ? {
                pending: Boolean(pref.probation.pending),
                failures: Number.isInteger(pref.probation.failures) && pref.probation.failures >= 0 ? pref.probation.failures : 0
            }
            : (prevEntry ? prevEntry.probation : { pending: false, failures: 0 });
        const lastCheckedAt = (pref && pref.lastCheckedAt !== undefined)
            ? pref.lastCheckedAt
            : (prevEntry ? prevEntry.lastCheckedAt : null);
        const lastKnownRemoteVersion = (pref && pref.lastKnownRemoteVersion !== undefined)
            ? pref.lastKnownRemoteVersion
            : (prevEntry ? prevEntry.lastKnownRemoteVersion : null);
        data[key] = {
            locale,
            useTw: locale === 'zh-TW',
            brandTitle: String((pref && pref.brandTitle) || (prevEntry && prevEntry.brandTitle) || 'english'),
            updatePolicy,
            updateChannel,
            updateMirrorUrl,
            updateProxyUrl,
            packVersion,
            stagedVersion,
            safeMode,
            probation,
            autoSync,
            repoRoot: ROOT,
            nodePath: process.execPath,
            lastCheckedAt,
            lastKnownRemoteVersion,
            updatedAt: new Date().toISOString()
        };
        fs.mkdirSync(path.dirname(prefsPath), { recursive: true });
        fs.writeFileSync(prefsPath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
        console.warn(`[警告] 保存汉化偏好配置失败: ${e.message}`);
    }
}

function detectAsarLocalizationPrefs(asarPath) {
    try {
        const layout = readAsarLayout(asarPath);
        const preload = layout.files.get('dist/preload.js');
        if (!preload || !preload.body) return null;
        const text = preload.body.toString('utf8');
        const idx = text.indexOf(SIGNATURE_START);
        if (idx === -1) return null;
        const injected = text.slice(idx);

        // 新版三语热切格式
        const localeMatch = injected.match(/\bactiveLocale\s*=\s*["'](zh-CN|zh-TW|en)["']\s*;/);
        const brandMatch = injected.match(/\bactiveBrandTitle\s*=\s*["'](english|hidden|translated)["']\s*;/);
        if (localeMatch) {
            const locale = localeMatch[1];
            return {
                locale,
                useTw: locale === 'zh-TW',
                brandTitle: brandMatch ? brandMatch[1] : 'english'
            };
        }

        // 兼容旧版单语格式
        const twMatch = injected.match(/\bUSE_TW\s*=\s*(true|false)\s*;/);
        const useTw = twMatch ? twMatch[1] === 'true' : false;

        let brandTitle = 'english';
        const dictMatch = injected.match(/new Map\(Object\.entries\((\{[\s\S]*?\})\)\);/);
        if (dictMatch) {
            const dict = JSON.parse(dictMatch[1]);
            if (Object.prototype.hasOwnProperty.call(dict, 'Antigravity')) {
                brandTitle = dict.Antigravity === '' ? 'hidden' : 'translated';
            }
        }
        return { locale: useTw ? 'zh-TW' : 'zh-CN', useTw, brandTitle };
    } catch (e) {
        return null;
    }
}

function resolveEffectivePrefs({ parsed, installDir, asarPath, localized }) {
    const saved = loadLocalizationPref(installDir);
    const detected = localized ? detectAsarLocalizationPrefs(asarPath) : null;

    let useTw = false;
    let inherited = false;
    if (parsed.explicitSc) {
        useTw = false;
    } else if (parsed.explicitTw) {
        useTw = true;
    } else if (saved && typeof saved.useTw === 'boolean') {
        useTw = saved.useTw;
        inherited = true;
    } else if (detected) {
        useTw = detected.useTw;
        inherited = true;
    }

    let brandTitle = 'english';
    if (parsed.brandTitle !== null) {
        brandTitle = parsed.brandTitle;
    } else if (saved && saved.brandTitle) {
        brandTitle = saved.brandTitle;
        if (!parsed.explicitTw && !parsed.explicitSc) inherited = true;
    } else if (detected && detected.brandTitle) {
        brandTitle = detected.brandTitle;
        if (!parsed.explicitTw && !parsed.explicitSc) inherited = true;
    }

    const locale = parsed.explicitSc
        ? 'zh-CN'
        : (parsed.explicitTw
            ? 'zh-TW'
            : (saved ? saved.locale : (useTw ? 'zh-TW' : 'zh-CN')));

    return {
        locale,
        useTw: locale === 'zh-TW',
        brandTitle,
        updatePolicy: saved ? saved.updatePolicy : 'manual',
        autoSync: Boolean(saved && saved.autoSync === true),
        inherited
    };
}

function pendingUpdate() {
    const dir = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'antigravity-updater', 'pending');
    return dir && fs.existsSync(dir) && fs.readdirSync(dir).some(f => /\.exe$/i.test(f)) ? dir : null;
}

function trySyncRepo(repoDir = ROOT, logger = createLogger(false), spawnSyncFn = child_process.spawnSync, fsMod = fs) {
    if (!repoDir || !fsMod.existsSync(path.join(repoDir, '.git'))) {
        return { synced: false, reason: 'not-git' };
    }
    const gitOpts = {
        cwd: repoDir,
        encoding: 'utf8',
        timeout: 8000,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
    };
    try {
        const statusRes = spawnSyncFn('git', ['status', '--porcelain'], gitOpts);
        if (!statusRes || statusRes.error || statusRes.status !== 0) {
            const detail = statusRes && statusRes.error ? statusRes.error.message : String((statusRes && statusRes.stderr) || '').trim();
            logger.log(`[同步] 检查 Git 工作区失败，跳过自动更新: ${detail || 'unknown'}`);
            return { synced: false, reason: 'git-error' };
        }
        if (String(statusRes.stdout || '').trim().length > 0) {
            logger.log('[同步] 检测到本地工作区存在未提交改动，跳过自动更新以保留本地修改。');
            return { synced: false, reason: 'dirty' };
        }

        const upstreamRes = spawnSyncFn('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], gitOpts);
        if (!upstreamRes || upstreamRes.error || upstreamRes.status !== 0) {
            logger.log('[同步] 当前分支未配置上游跟踪分支，跳过自动更新。');
            return { synced: false, reason: 'no-upstream' };
        }

        const pullRes = spawnSyncFn('git', ['pull', '--ff-only'], gitOpts);
        if (!pullRes || pullRes.error || pullRes.status !== 0) {
            const detail = pullRes && pullRes.error ? pullRes.error.message : String((pullRes && (pullRes.stderr || pullRes.stdout)) || '').trim();
            logger.log(`[同步] 拉取上游更新失败，已回退使用本地版本: ${detail.slice(0, 300) || 'unknown'}`);
            return { synced: false, reason: 'pull-failed' };
        }
        logger.log('[同步] 已快进同步最新汉化词库与引擎。');
        return { synced: true, reason: 'ok' };
    } catch (e) {
        logger.log(`[同步] 自动更新异常，已回退使用本地版本: ${e.message}`);
        return { synced: false, reason: 'pull-failed' };
    }
}

function trySelfUpdate(repoDir = ROOT, installDir = null, logger = createLogger(false), spawnSyncFn = child_process.spawnSync, fsMod = fs) {
    const scriptPath = path.join(repoDir, 'scripts', 'self_update.js');
    if (!fsMod.existsSync(scriptPath)) {
        return { updated: false, reason: 'missing-self-update-script' };
    }
    try {
        const args = [scriptPath, '--apply', '--json', '--timeout', '4500', '--repo-root', repoDir];
        if (installDir) {
            args.push('--install-dir', installDir);
            const savedPref = loadLocalizationPref(installDir);
            if (savedPref && savedPref.updateChannel && savedPref.updateChannel !== 'auto') {
                args.push('--channel', savedPref.updateChannel);
                if (savedPref.updateChannel === 'mirror' && savedPref.updateMirrorUrl) {
                    args.push('--mirror-url', savedPref.updateMirrorUrl);
                } else if (savedPref.updateChannel === 'proxy' && savedPref.updateProxyUrl) {
                    args.push('--proxy-url', savedPref.updateProxyUrl);
                }
            }
        }
        const res = spawnSyncFn(process.execPath, args, {
            cwd: repoDir,
            encoding: 'utf8',
            timeout: 5000,
            windowsHide: true
        });
        if (!res || res.error) {
            const msg = (res && res.error && res.error.message) || '子进程执行失败';
            logger.log(`[自更新] 自动检查/下载汉化包失败，已回退使用本地现有包继续注入: ${msg}`);
            return { updated: false, reason: 'spawn-error', error: msg };
        }
        let parsed = null;
        try {
            const out = String(res.stdout || '').trim();
            if (out) parsed = JSON.parse(out);
        } catch {
            parsed = null;
        }
        if (res.status === 0 && parsed && parsed.ok) {
            if (parsed.updated) {
                logger.log(`[自更新] 已自动更新汉化包至 v${parsed.version}`);
            }
            return { updated: Boolean(parsed.updated), version: parsed.version || null, reason: 'ok' };
        }
        const detail = (parsed && parsed.error)
            || String((res.stderr || res.stdout || '')).trim()
            || `退出码 ${res.status}`;
        logger.log(`[自更新] 自动检查/下载汉化包失败，已回退使用本地现有包继续注入: ${detail.slice(0, 300)}`);
        return { updated: false, reason: (parsed && parsed.reason) || 'update-failed', error: detail };
    } catch (e) {
        logger.log(`[自更新] 自动检查/下载汉化包失败，已回退使用本地现有包继续注入: ${e.message}`);
        return { updated: false, reason: 'exception', error: e.message };
    }
}

function launch(installDir, logger = createLogger(false), spawnFn = child_process.spawn, launchArgs = []) {
    const exe = path.join(installDir, 'Antigravity.exe');
    if (!fs.existsSync(exe)) {
        logger.error(`[错误] 未找到 ${exe}`);
        return false;
    }
    const safeArgs = Array.isArray(launchArgs) ? launchArgs.filter(isSafeLaunchArg) : [];
    const child = spawnFn(exe, safeArgs, { detached: true, stdio: 'ignore', cwd: installDir });
    if (child && typeof child.unref === 'function') child.unref();
    logger.log(safeArgs.length > 0 ? `[启动] 已启动 Antigravity（保留参数: ${safeArgs.join(' ')}）。` : '[启动] 已启动 Antigravity。');
    return true;
}

function getAfterUpdateLogPath() {
    return path.join(path.dirname(getPrefsFilePath()), 'after-update.log');
}

function createAfterUpdateLogger(logPath = getAfterUpdateLogPath()) {
    const append = (level, msg) => {
        const line = `[${new Date().toISOString()}] [${level}] ${msg}`;
        try {
            fs.mkdirSync(path.dirname(logPath), { recursive: true });
            if (fs.existsSync(logPath) && fs.statSync(logPath).size > 256 * 1024) {
                fs.writeFileSync(logPath, '', 'utf8');
            }
            fs.appendFileSync(logPath, `${line}${os.EOL}`, 'utf8');
        } catch (_e) {}
    };
    return {
        log: (msg) => append('INFO', msg),
        error: (msg) => append('ERROR', msg)
    };
}

function isPidAlive(pid) {
    if (!pid || pid <= 0) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch (e) {
        return e.code === 'EPERM';
    }
}

function getAsarStatKey(asarPath, fsMod = fs) {
    try {
        const st = fsMod.statSync(asarPath);
        return st.isFile() ? `${st.size}:${st.mtimeMs}` : null;
    } catch (_e) {
        return null;
    }
}

function hasUpdaterProcessRunning(installerPath, execFileSyncFn = child_process.execFileSync) {
    const targets = new Set(['installer.exe', 'uninstall antigravity.exe', 'elevate.exe']);
    if (installerPath) {
        const base = path.win32.basename(String(installerPath)).toLowerCase();
        if (base) targets.add(base);
    }
    try {
        const out = execFileSyncFn(
            'tasklist',
            ['/fo', 'csv', '/nh'],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 5000, windowsHide: true }
        );
        for (const rawLine of String(out || '').split(/\r?\n/)) {
            const m = rawLine.match(/^"([^"]+)"/);
            if (m && targets.has(m[1].trim().toLowerCase())) {
                return true;
            }
        }
        return false;
    } catch (_e) {
        return false;
    }
}

async function runAfterUpdate(parsed, deps = {}) {
    const fsMod = deps.fs || fs;
    const execFileSyncFn = deps.execFileSync || child_process.execFileSync;
    const spawnSyncFn = deps.spawnSync || child_process.spawnSync;
    const spawnFn = deps.spawn || child_process.spawn;
    const sleepFn = deps.sleep || ((ms) => new Promise(resolve => setTimeout(resolve, ms)));
    const nowFn = deps.now || (() => Date.now());
    const isPidAliveFn = deps.isPidAlive || isPidAlive;
    const isRunningFn = deps.isRunning || isRunning;
    const isLocalizedFn = deps.isLocalized || isLocalized;
    const hasUpdaterFn = deps.hasUpdaterProcessRunning || hasUpdaterProcessRunning;
    const resolvePrefsFn = deps.resolveEffectivePrefs || resolveEffectivePrefs;
    const savePrefFn = deps.saveLocalizationPref || saveLocalizationPref;
    const trySyncRepoFn = deps.trySyncRepo || trySyncRepo;
    const trySelfUpdateFn = deps.trySelfUpdate || trySelfUpdate;
    const launchFn = deps.launch || launch;
    const logger = deps.logger || createAfterUpdateLogger(deps.logPath);

    const installDir = parsed.installDir
        ? normalizeInstallDir(parsed.installDir)
        : detectInstallDir(null, execFileSyncFn);
    if (!installDir) {
        logger.error('未找到 Antigravity 安装目录，跳过更新后自愈。');
        return 1;
    }

    const asarPath = path.join(installDir, 'resources', 'app.asar');
    const preAsarKey = parsed.preAsar || getAsarStatKey(asarPath, fsMod);
    const timeoutMs = parsed.timeoutMs || 300000;
    const pollMs = parsed.pollMs || 500;
    const stableMs = deps.stableMs !== undefined ? deps.stableMs : 1500;
    const noChangeAbortMs = deps.noChangeAbortMs !== undefined ? deps.noChangeAbortMs : 30000;
    const retryDelayMs = deps.retryDelayMs !== undefined ? deps.retryDelayMs : 2000;
    const maxAttempts = deps.maxAttempts !== undefined ? deps.maxAttempts : 3;
    const deadline = nowFn() + timeoutMs;

    logger.log(`启动一次性更新自愈: installDir=${installDir}, parentPid=${parsed.parentPid || 'none'}, preAsar=${preAsarKey || 'none'}, relaunch=${Boolean(parsed.relaunch)}`);

    // 阶段 1：等待触发更新的旧主进程退出
    if (parsed.parentPid) {
        while (nowFn() < deadline && isPidAliveFn(parsed.parentPid)) {
            await sleepFn(pollMs);
        }
        if (isPidAliveFn(parsed.parentPid)) {
            logger.error('等待旧版客户端退出超时，自愈退出。');
            return 1;
        }
        logger.log('旧版客户端进程已退出，开始等待官方更新器落盘。');
    }

    // 阶段 2：等待 NSIS 更新器改写 app.asar 并退出、文件稳定（若为 --force-reinject 自更新重启应用则跳过等待 NSIS）
    const afterQuitAt = nowFn();
    let sawAsarChanged = false;
    let sawUpdaterRunning = false;
    let lastStatKey = null;
    let stableSince = null;
    let timedOut = !parsed.forceReinject;

    if (parsed.forceReinject) {
        // 等待客户端残留子进程释放 app.asar 文件句柄
        while (nowFn() < deadline) {
            try {
                if (!isRunningFn(installDir, execFileSyncFn)) break;
            } catch (_e) {
                break;
            }
            await sleepFn(pollMs);
        }
    } else while (nowFn() < deadline) {
        const currentKey = getAsarStatKey(asarPath, fsMod);
        const updaterBusy = hasUpdaterFn(parsed.installerPath, execFileSyncFn);
        if (updaterBusy) sawUpdaterRunning = true;

        if (!currentKey) {
            sawAsarChanged = true;
            lastStatKey = null;
            stableSince = null;
        } else {
            if (!preAsarKey || currentKey !== preAsarKey) {
                sawAsarChanged = true;
            }
            if (!updaterBusy && sawAsarChanged) {
                if (currentKey !== lastStatKey || stableSince === null) {
                    lastStatKey = currentKey;
                    stableSince = nowFn();
                }
                if ((nowFn() - stableSince) >= stableMs) {
                    timedOut = false;
                    break;
                }
            } else {
                lastStatKey = currentKey;
                stableSince = null;
            }
        }

        if (!sawAsarChanged && !sawUpdaterRunning && (nowFn() - afterQuitAt) >= noChangeAbortMs) {
            logger.log('更新器未启动或用户已取消更新，提前结束等待。');
            timedOut = false;
            break;
        }

        await sleepFn(pollMs);
    }

    if (timedOut) {
        logger.error('等待官方更新完成超时，自愈退出。');
        return 1;
    }

    // 阶段 3：确认客户端未运行，按上次偏好重新注入汉化
    let appRunning = false;
    try {
        appRunning = isRunningFn(installDir, execFileSyncFn);
    } catch (e) {
        logger.error(`检测 Antigravity 运行状态失败，为避免文件损坏跳过本次注入: ${e.message}`);
        return 1;
    }
    if (appRunning) {
        logger.log('检测到 Antigravity 已在运行，跳过注入且不重复启动。');
        return 0;
    }

    let exitCode = 0;
    if (fsMod.existsSync(asarPath)) {
        const localized = isLocalizedFn(asarPath);
        if (!localized || parsed.forceReinject) {
            const prefs = resolvePrefsFn({ parsed, installDir, asarPath, localized: false });
            if (prefs.updatePolicy === 'auto') {
                trySelfUpdateFn(ROOT, installDir, logger, spawnSyncFn, fsMod);
            }
            if (parsed.sync || prefs.autoSync) {
                trySyncRepoFn(ROOT, logger, spawnSyncFn, fsMod);
            }
            const engineArgs = [
                '--brand-title', prefs.brandTitle,
                '--no-kill',
                '--install-dir', installDir
            ];
            if (prefs.useTw) engineArgs.push('--tw');

            let healed = false;
            for (let attempt = 1; attempt <= maxAttempts; attempt++) {
                logger.log(`正在重新注入汉化 (第 ${attempt}/${maxAttempts} 次): ${engineArgs.join(' ')}`);
                const res = spawnSyncFn(
                    process.execPath,
                    [path.join(ROOT, 'localization_engine.js'), ...engineArgs],
                    { cwd: ROOT, encoding: 'utf8', timeout: 120000, windowsHide: true }
                );
                if (res && res.status === 0 && isLocalizedFn(asarPath)) {
                    savePrefFn(installDir, prefs);
                    logger.log('更新后汉化自动恢复成功。');
                    healed = true;
                    break;
                }
                const detail = String((res && (res.stderr || res.stdout)) || (res && res.error && res.error.message) || '').trim();
                logger.error(`第 ${attempt} 次注入失败 (退出码 ${res ? res.status : 'unknown'}): ${detail.slice(0, 500)}`);
                if (attempt < maxAttempts) await sleepFn(retryDelayMs);
            }
            if (!healed) exitCode = 1;
        } else {
            logger.log('app.asar 仍保持已汉化状态，无需重新注入。');
        }
    } else {
        logger.error('未找到 app.asar，跳过注入。');
        exitCode = 1;
    }

    // 阶段 4：若原更新需要重启，无论汉化是否成功都兜底拉起客户端，防止用户等待无果
    if (parsed.relaunch) {
        let runningNow = false;
        try {
            runningNow = isRunningFn(installDir, execFileSyncFn);
        } catch (_e) {
            runningNow = true;
        }
        if (!runningNow) {
            launchFn(installDir, logger, spawnFn, parsed.launchArgs);
        }
    }

    return exitCode;
}

function main(argv = process.argv.slice(2), deps = {}) {
    const platform = deps.platform || process.platform;
    const execFileSyncFn = deps.execFileSync || child_process.execFileSync;
    const spawnSyncFn = deps.spawnSync || child_process.spawnSync;
    const spawnFn = deps.spawn || child_process.spawn;

    let parsed;
    try {
        parsed = parseArgs(argv);
    } catch (e) {
        const earlyTw = argv.includes('--tw');
        createLogger(earlyTw).error(`[错误] ${e.message}`);
        return 1;
    }

    const earlyLogger = createLogger(parsed.explicitTw);
    if (platform !== 'win32') {
        earlyLogger.log('[提示] 自检启动器目前仅支持 Windows；macOS 请在更新后重新运行 install_mac.command。');
        return 1;
    }

    if (parsed.afterUpdate) {
        return runAfterUpdate(parsed, deps);
    }

    let installDir;
    try {
        installDir = detectInstallDir(parsed.installDir, execFileSyncFn);
    } catch (e) {
        earlyLogger.error(`[错误] ${e.message}`);
        return 1;
    }
    if (!installDir) {
        earlyLogger.error('[错误] 未找到 Antigravity 安装目录，可用 --install-dir 指定。');
        return 1;
    }

    const asarPath = path.join(installDir, 'resources', 'app.asar');
    let localized = isLocalized(asarPath);
    const prefs = resolveEffectivePrefs({ parsed, installDir, asarPath, localized });
    const logger = createLogger(prefs.useTw);

    if (prefs.inherited) {
        logger.log(`[偏好] 沿用已保存的汉化配置: ${prefs.useTw ? '繁体中文' : '简体中文'}, brand-title=${prefs.brandTitle}`);
    }
    if (localized || parsed.explicitTw || parsed.explicitSc || parsed.brandTitle !== null) {
        saveLocalizationPref(installDir, prefs);
    }

    let running;
    try {
        running = isRunning(installDir, execFileSyncFn);
    } catch (e) {
        logger.error(`[错误] ${e.message}`);
        return 1;
    }

    const trySyncRepoFn = deps.trySyncRepo || trySyncRepo;
    const trySelfUpdateFn = deps.trySelfUpdate || trySelfUpdate;
    if (parsed.fix && prefs.updatePolicy === 'auto' && !running) {
        trySelfUpdateFn(ROOT, installDir, logger, spawnSyncFn, fs);
    }
    if (parsed.fix && (parsed.sync || prefs.autoSync) && !running) {
        trySyncRepoFn(ROOT, logger, spawnSyncFn, fs);
    }

    let upToDate = localized && isLocalizationCurrent(asarPath, prefs);

    const pending = pendingUpdate();
    const statusText = !localized
        ? '未汉化（可能已被官方自动更新覆盖）'
        : (upToDate ? '已汉化' : '已汉化（检测到本地词库或引擎已更新，需同步刷新）');
    logger.log(`[检测] 安装目录: ${installDir}`);
    logger.log(`[检测] 汉化状态: ${statusText}`);
    logger.log(`[检测] 运行状态: ${running ? '正在运行' : '未运行'}`);
    if (pending) {
        logger.log(`[提示] 检测到已下载的官方更新包: ${pending}`);
        logger.log('       退出 Antigravity 时它会被静默安装并覆盖汉化；下次通过本启动器打开会自动修复。');
    }

    let fixFailed = false;
    if ((!localized || !upToDate) && parsed.fix) {
        if (running) {
            logger.log('[跳过] Antigravity 正在运行，为避免强制关闭您的会话，本次不自动修复。请完全退出后再运行。');
        } else {
            const engineArgs = [
                '--brand-title',
                prefs.brandTitle,
                '--no-kill',
                '--install-dir',
                installDir
            ];
            if (prefs.useTw) engineArgs.push('--tw');
            for (const extra of parsed.passthrough) {
                if (extra !== '--no-kill') engineArgs.push(extra);
            }
            logger.log(`[修复] 正在重新注入汉化: node localization_engine.js ${engineArgs.join(' ')}`);
            const res = spawnSyncFn(
                process.execPath,
                [path.join(ROOT, 'localization_engine.js'), ...engineArgs],
                { stdio: 'inherit', cwd: ROOT }
            );
            localized = res.status === 0 && isLocalized(asarPath);
            upToDate = localized && isLocalizationCurrent(asarPath, prefs);
            if (localized) {
                saveLocalizationPref(installDir, prefs);
                logger.log('[√] 汉化已恢复。');
            } else {
                fixFailed = true;
                logger.error(`[×] 重新注入失败（退出码 ${res.status ?? 1}），已中止启动客户端，请查看上方信息。`);
                return 1;
            }
        }
    }

    if (parsed.launch) {
        if (running) {
            logger.log('[提示] Antigravity 已在运行，未重复启动。');
        } else if (!localized || fixFailed) {
            logger.error('[×] 客户端当前未汉化，已中止启动（请使用 --fix 自动修复后再启动）。');
            return 2;
        } else if (!launch(installDir, logger, spawnFn, parsed.launchArgs)) {
            return 1;
        }
    }

    return (localized && (upToDate || (!parsed.fix && parsed.launch))) ? 0 : 2;
}

function buildExpectedInjectedBlock(prefs) {
    const { generateJs } = require('../localization_engine');
    return generateJs({
        useTw: Boolean(prefs && prefs.useTw),
        brandTitle: String((prefs && prefs.brandTitle) || 'english')
    });
}

function isLocalizationCurrent(asarPath, prefs) {
    try {
        const layout = readAsarLayout(asarPath);
        const preload = layout.files.get('dist/preload.js');
        if (!preload || !preload.body) return false;
        const text = preload.body.toString('utf8');
        const startIdx = text.indexOf(SIGNATURE_START);
        if (startIdx === -1) return false;
        const endIdx = text.indexOf(SIGNATURE_END, startIdx);
        if (endIdx === -1) {
            return !text.slice(startIdx).includes('__agCnRuntimeStart');
        }
        const actualBlock = text.slice(startIdx, endIdx + SIGNATURE_END.length);
        return actualBlock === buildExpectedInjectedBlock(prefs);
    } catch (e) {
        return false;
    }
}

if (require.main === module) {
    try {
        const ret = main();
        if (ret && typeof ret.then === 'function') {
            ret.then(
                code => { process.exitCode = typeof code === 'number' ? code : 0; },
                e => { console.error('[错误]', e.message); process.exitCode = 1; }
            );
        } else {
            process.exitCode = ret;
        }
    } catch (e) {
        console.error('[错误]', e.message);
        process.exitCode = 1;
    }
}

module.exports = {
    isSafeLaunchArg,
    extractSafeLaunchArgsFromArgv,
    parseArgs,
    normalizeInstallDir,
    cleanRegistryIconPath,
    detectInstallDir,
    isRunning,
    isLocalized,
    isPidAlive,
    hasUpdaterProcessRunning,
    getAfterUpdateLogPath,
    runAfterUpdate,
    trySyncRepo,
    trySelfUpdate,
    buildExpectedInjectedBlock,
    isLocalizationCurrent,
    getPrefsFilePath,
    loadLocalizationPref,
    saveLocalizationPref,
    detectAsarLocalizationPrefs,
    resolveEffectivePrefs,
    launch,
    main
};
