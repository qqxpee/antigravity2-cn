'use strict';

/**
 * self_update.js — Antigravity2-CN 原子自更新与回滚引擎（Phase 2）
 *
 * 严格红线：
 * - 零第三方依赖，仅使用 Node.js 内置模块与 ../src/net_transport
 * - 严禁调用 api.github.com，直连 Release 静态 CDN 入口（manifest.json / runtime-bundle.json.gz）
 * - 严禁解压 .zip，仅使用 zlib.gunzipSync + JSON.parse 跨平台还原文件
 * - 严禁覆盖 proxy_config / localization-prefs.json / scratch / node_modules / AgentWork / .git
 * - 检测到脏 Git 仓库（git status --porcelain 非空）时拒绝覆盖
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const child_process = require('node:child_process');
const { URL } = require('node:url');
const { fetchBufferWithCascade, resolveTransportChain } = require('../src/net_transport');

const CURRENT_UPDATER_VERSION = 1;
const DEFAULT_MANIFEST_URL = 'https://github.com/qqxpee/antigravity2-cn/releases/latest/download/manifest.json';
const DEFAULT_BUNDLE_URL = 'https://github.com/qqxpee/antigravity2-cn/releases/latest/download/runtime-bundle.json.gz';
const STAGING_DIR_NAME = '.update_staging';
const BACKUP_DIR_NAME = '.backup_prev';
const BACKUP_META_NAME = '.meta.json';

const PROTECTED_SEGMENTS_LOWER = new Set([
    'proxy_config',
    'scratch',
    'node_modules',
    'agentwork',
    '.git',
    '.backup_prev',
    '.update_staging',
    'localization-prefs.json'
]);

function sha256Hex(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

function isValidSha256(str) {
    return typeof str === 'string' && /^[a-f0-9]{64}$/i.test(str);
}

function parseVersionTuple(raw) {
    const cleaned = String(raw || '').trim().replace(/^v/i, '');
    if (!cleaned) return [0, 0, 0, 0];
    // 支持 2.38.0、2.38.0_001、2.38.0.1、2.38.0-001 / 2.38.0-r001 等格式：
    // 前 3 段对应官方主/次/补丁版本，第 4 段对应汉化包修订号（如 _001 -> 1）
    const splitMatch = cleaned.match(/^([^_-]+)(?:[_-](.+))?$/);
    const baseStr = splitMatch ? splitMatch[1] : cleaned;
    const suffixStr = splitMatch && splitMatch[2] ? splitMatch[2] : '';

    const parts = baseStr.split('.').map((p) => {
        const n = Number.parseInt(p, 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    while (parts.length < 3) parts.push(0);

    let rev = 0;
    if (parts.length >= 4) {
        rev = parts[3];
    } else if (suffixStr) {
        const revMatch = suffixStr.match(/(\d+)/);
        if (revMatch) {
            const n = Number.parseInt(revMatch[1], 10);
            if (Number.isFinite(n) && n >= 0) rev = n;
        }
    }
    return [parts[0], parts[1], parts[2], rev];
}

function compareVersions(a, b) {
    const pa = parseVersionTuple(a);
    const pb = parseVersionTuple(b);
    for (let i = 0; i < 4; i += 1) {
        if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    }
    return 0;
}

function readLocalPackageVersion(repoRoot) {
    try {
        const pkgPath = path.join(repoRoot, 'package.json');
        if (!fs.existsSync(pkgPath)) return '0.0.0';
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '0.0.0';
    } catch {
        return '0.0.0';
    }
}

const WINDOWS_RESERVED_NAME_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const WINDOWS_ILLEGAL_SEGMENT_RE = /[<>:"|?*\x00-\x1f]/;

function assertPathInsideDir(baseDir, targetPath, relPath) {
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(targetPath);
    const rel = path.relative(resolvedBase, resolvedTarget);
    if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
        throw new Error(`禁止越界写入路径: ${relPath}`);
    }
    return resolvedTarget;
}

function validateBundleRelPath(relPath) {
    if (typeof relPath !== 'string' || !relPath.trim()) {
        return { ok: false, reason: 'unsafe_path', error: '文件路径为空' };
    }
    if (/[\x00-\x1f]/.test(relPath) || relPath.startsWith('/') || relPath.startsWith('\\') || /^[A-Za-z]:/.test(relPath) || path.isAbsolute(relPath)) {
        return { ok: false, reason: 'unsafe_path', error: `禁止绝对或非法路径: ${relPath}` };
    }
    const normalized = relPath.replace(/\\/g, '/');
    const segments = normalized.split('/');
    for (const seg of segments) {
        if (!seg || seg === '.' || seg === '..') {
            return { ok: false, reason: 'unsafe_path', error: `禁止越界路径段: ${relPath}` };
        }
        const strippedTail = seg.replace(/[.\s]+$/, '');
        if (PROTECTED_SEGMENTS_LOWER.has(seg.toLowerCase()) || PROTECTED_SEGMENTS_LOWER.has(strippedTail.toLowerCase())) {
            return { ok: false, reason: 'protected_path_violation', error: `禁止修改受保护路径: ${relPath}` };
        }
        if (/[.\s]$/.test(seg)) {
            return { ok: false, reason: 'unsafe_path', error: `禁止以点或空格结尾的路径段: ${relPath}` };
        }
        if (WINDOWS_ILLEGAL_SEGMENT_RE.test(seg) || WINDOWS_RESERVED_NAME_RE.test(strippedTail)) {
            return { ok: false, reason: 'unsafe_path', error: `禁止包含 Windows 非法字符或保留设备名: ${relPath}` };
        }
    }
    return { ok: true, normalized, segments };
}

function checkDirtyGitRepo(repoRoot, spawnSyncFn = child_process.spawnSync) {
    const gitMarker = path.join(repoRoot, '.git');
    if (!fs.existsSync(gitMarker)) {
        return { isGitRepo: false, dirty: false };
    }
    const res = spawnSyncFn('git', ['status', '--porcelain'], {
        cwd: repoRoot,
        encoding: 'utf8',
        windowsHide: true,
        timeout: 5000
    });
    if (!res || res.error || res.status !== 0) {
        const detail = (res && (res.stderr || (res.error && res.error.message))) || 'git status 执行失败';
        return {
            isGitRepo: true,
            dirty: true,
            reason: 'git_check_failed',
            error: `检测到 .git 目录但无法确认工作区状态，已拒绝覆盖: ${String(detail).trim()}`
        };
    }
    const output = String(res.stdout || '').trim();
    if (output.length > 0) {
        return {
            isGitRepo: true,
            dirty: true,
            reason: 'dirty_git_repo',
            error: '检测到 Git 仓库存在未提交修改，已拒绝覆盖更新（请先提交或清理改动）'
        };
    }
    return { isGitRepo: true, dirty: false };
}

function validateManifest(manifest) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
        return { ok: false, reason: 'invalid_manifest', error: 'manifest.json 格式无效' };
    }
    if (manifest.schemaVersion !== 1) {
        return { ok: false, reason: 'unsupported_schema', error: `不支持的清单协议版本: ${manifest.schemaVersion}` };
    }
    if (typeof manifest.minUpdaterVersion === 'number' && manifest.minUpdaterVersion > CURRENT_UPDATER_VERSION) {
        return {
            ok: false,
            reason: 'updater_too_old',
            error: `当前更新器版本 (${CURRENT_UPDATER_VERSION}) 低于所需最低版本 (${manifest.minUpdaterVersion})，请手动下载最新版`
        };
    }
    if (typeof manifest.version !== 'string' || !manifest.version.trim()) {
        return { ok: false, reason: 'invalid_manifest', error: 'manifest.json 缺少有效的 version 字段' };
    }
    if (!isValidSha256(manifest.bundleSha256)) {
        return { ok: false, reason: 'invalid_manifest', error: 'manifest.json 缺少有效的 bundleSha256' };
    }
    if (!Number.isInteger(manifest.bundleSize) || manifest.bundleSize <= 0) {
        return { ok: false, reason: 'invalid_manifest', error: 'manifest.json 缺少有效的 bundleSize' };
    }
    return { ok: true };
}

async function checkUpdate({
    repoRoot = path.resolve(__dirname, '..'),
    installDir = null,
    env = undefined,
    manifestUrl = DEFAULT_MANIFEST_URL,
    transports = undefined,
    updateChannel = undefined,
    updateMirrorUrl = undefined,
    updateProxyUrl = undefined,
    timeoutMs = undefined,
    tlsOptions = undefined
} = {}) {
    const localVersion = readLocalPackageVersion(repoRoot);
    const res = await fetchBufferWithCascade(manifestUrl, {
        repoRoot,
        installDir,
        env,
        transports,
        updateChannel,
        updateMirrorUrl,
        updateProxyUrl,
        timeoutMs,
        tlsOptions
    });
    if (!res.ok) {
        const isNotFound = res.statusCode === 404;
        return {
            ok: false,
            reason: isNotFound ? 'manifest_not_found' : 'manifest_fetch_failed',
            hasUpdate: false,
            localVersion,
            remoteVersion: null,
            notes: '',
            transport: null,
            error: isNotFound
                ? '远端 Release 尚未发布自更新清单 (manifest.json, HTTP 404)，待新版发布后即可在线检查更新'
                : `拉取更新清单失败: ${res.error}`,
            attempts: res.attempts
        };
    }

    let manifest;
    try {
        manifest = JSON.parse(res.buffer.toString('utf8'));
    } catch (err) {
        return {
            ok: false,
            hasUpdate: false,
            localVersion,
            remoteVersion: null,
            notes: '',
            transport: res.transportLabel,
            error: `解析 manifest.json 失败: ${err.message}`,
            attempts: res.attempts
        };
    }

    const check = validateManifest(manifest);
    if (!check.ok) {
        return {
            ok: false,
            reason: check.reason,
            hasUpdate: false,
            localVersion,
            remoteVersion: manifest.version || null,
            notes: '',
            transport: res.transportLabel,
            error: check.error,
            attempts: res.attempts
        };
    }

    const hasUpdate = compareVersions(manifest.version, localVersion) > 0;
    return {
        ok: true,
        hasUpdate,
        localVersion,
        remoteVersion: manifest.version,
        notes: typeof manifest.notes === 'string' ? manifest.notes : '',
        publishedAt: manifest.publishedAt || null,
        manifest,
        transport: res.transportLabel,
        attempts: res.attempts
    };
}

function replaceFileAtomically(srcPath, destPath) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    try {
        fs.renameSync(srcPath, destPath);
    } catch (err) {
        if (err && (err.code === 'EXDEV' || err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EEXIST')) {
            fs.copyFileSync(srcPath, destPath);
            fs.unlinkSync(srcPath);
            return;
        }
        throw err;
    }
}

function safeRmDir(dirPath) {
    if (fs.existsSync(dirPath)) {
        fs.rmSync(dirPath, { recursive: true, force: true });
    }
}

function hasRollbackBackup(repoRoot = path.resolve(__dirname, '..')) {
    return fs.existsSync(path.join(repoRoot, BACKUP_DIR_NAME, BACKUP_META_NAME));
}

function readBackupMeta(repoRoot = path.resolve(__dirname, '..')) {
    const metaPath = path.join(repoRoot, BACKUP_DIR_NAME, BACKUP_META_NAME);
    if (!fs.existsSync(metaPath)) return null;
    try {
        return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    } catch {
        return null;
    }
}

function resolveSyntaxCheckSpawn({
    nodePath = null,
    execPath = process.execPath,
    isElectron = Boolean(process.versions && process.versions.electron),
    baseEnv = process.env,
    existsSync = fs.existsSync
} = {}) {
    const trimmed = typeof nodePath === 'string' ? nodePath.trim() : '';
    if (trimmed && existsSync(trimmed)) {
        return { cmd: trimmed, env: undefined };
    }
    if (isElectron) {
        return { cmd: execPath, env: { ...baseEnv, ELECTRON_RUN_AS_NODE: '1' } };
    }
    return { cmd: execPath, env: undefined };
}

async function stageAndApplyUpdate({
    repoRoot = path.resolve(__dirname, '..'),
    installDir = null,
    nodePath = null,
    env = undefined,
    manifestUrl = DEFAULT_MANIFEST_URL,
    bundleUrl = null,
    transports = undefined,
    updateChannel = undefined,
    updateMirrorUrl = undefined,
    updateProxyUrl = undefined,
    timeoutMs = undefined,
    tlsOptions = undefined,
    force = false,
    spawnSyncFn = child_process.spawnSync
} = {}) {
    // 0. 脏 Git 仓库守卫（最先校验，绝不覆盖开发者的未提交改动）
    const gitGuard = checkDirtyGitRepo(repoRoot, spawnSyncFn);
    if (gitGuard.dirty) {
        return {
            ok: false,
            reason: gitGuard.reason,
            error: gitGuard.error
        };
    }

    // 1. 拉取并校验 manifest.json
    const checkRes = await checkUpdate({
        repoRoot,
        installDir,
        env,
        manifestUrl,
        transports,
        updateChannel,
        updateMirrorUrl,
        updateProxyUrl,
        timeoutMs,
        tlsOptions
    });
    if (!checkRes.ok) {
        return {
            ok: false,
            reason: checkRes.reason || 'manifest_fetch_failed',
            error: checkRes.error,
            attempts: checkRes.attempts
        };
    }
    if (!checkRes.hasUpdate && !force) {
        return {
            ok: true,
            updated: false,
            alreadyLatest: true,
            version: checkRes.localVersion,
            remoteVersion: checkRes.remoteVersion,
            transport: checkRes.transport
        };
    }

    const { manifest, localVersion } = checkRes;
    const resolvedBundleUrl = bundleUrl
        || (manifest.bundleFile ? new URL(manifest.bundleFile, manifestUrl).href : DEFAULT_BUNDLE_URL);

    // 2. 下载 runtime-bundle.json.gz 并校验整体体积与 SHA256
    const dlRes = await fetchBufferWithCascade(resolvedBundleUrl, {
        repoRoot,
        installDir,
        env,
        transports,
        updateChannel,
        updateMirrorUrl,
        updateProxyUrl,
        timeoutMs,
        tlsOptions
    });
    if (!dlRes.ok) {
        return {
            ok: false,
            reason: 'bundle_download_failed',
            error: `下载运行包失败: ${dlRes.error}`,
            attempts: dlRes.attempts
        };
    }
    if (dlRes.buffer.length !== manifest.bundleSize) {
        return {
            ok: false,
            reason: 'bundle_size_mismatch',
            error: `运行包体积不匹配：期望 ${manifest.bundleSize} 字节，实际 ${dlRes.buffer.length} 字节`
        };
    }
    const actualBundleHash = sha256Hex(dlRes.buffer);
    if (actualBundleHash.toLowerCase() !== manifest.bundleSha256.toLowerCase()) {
        return {
            ok: false,
            reason: 'bundle_sha256_mismatch',
            error: `运行包 SHA256 校验失败：期望 ${manifest.bundleSha256}，实际 ${actualBundleHash}`
        };
    }

    // 3. 零依赖解压并解析 JSON（严禁使用 .zip）
    let bundle;
    try {
        const jsonBuf = zlib.gunzipSync(dlRes.buffer);
        bundle = JSON.parse(jsonBuf.toString('utf8'));
    } catch (err) {
        return {
            ok: false,
            reason: 'bundle_corrupt',
            error: `解压或解析 runtime-bundle.json.gz 失败: ${err.message}`
        };
    }

    if (!bundle || bundle.schemaVersion !== 1 || bundle.version !== manifest.version || !bundle.files || typeof bundle.files !== 'object' || Array.isArray(bundle.files)) {
        return {
            ok: false,
            reason: 'bundle_invalid',
            error: 'runtime-bundle.json.gz 内容结构或版本号与 manifest 不一致'
        };
    }

    const entries = Object.entries(bundle.files);
    if (entries.length === 0) {
        return {
            ok: false,
            reason: 'bundle_empty',
            error: 'runtime-bundle.json.gz 不包含任何文件'
        };
    }

    // 4. 逐文件校验路径安全、保护白名单与 SHA256（全部校验通过前不落盘）
    const decodedFiles = [];
    const seenNormalizedLower = new Set();
    for (const [relPath, entry] of entries) {
        const pathCheck = validateBundleRelPath(relPath);
        if (!pathCheck.ok) {
            return { ok: false, reason: pathCheck.reason, error: pathCheck.error };
        }
        const normLower = pathCheck.normalized.toLowerCase();
        if (seenNormalizedLower.has(normLower)) {
            return { ok: false, reason: 'duplicate_path', error: `运行包存在重复或大小写冲突路径: ${relPath}` };
        }
        seenNormalizedLower.add(normLower);
        if (!entry || typeof entry !== 'object' || typeof entry.content !== 'string' || !isValidSha256(entry.sha256)) {
            return { ok: false, reason: 'invalid_file_entry', error: `运行包文件项格式无效: ${relPath}` };
        }
        let bytes;
        if (entry.encoding === 'base64') {
            bytes = Buffer.from(entry.content, 'base64');
        } else if (entry.encoding === 'utf8') {
            bytes = Buffer.from(entry.content, 'utf8');
        } else {
            return { ok: false, reason: 'unsupported_encoding', error: `不支持的文件编码 (${entry.encoding}): ${relPath}` };
        }
        const fileHash = sha256Hex(bytes);
        if (fileHash.toLowerCase() !== entry.sha256.toLowerCase()) {
            return {
                ok: false,
                reason: 'file_sha256_mismatch',
                error: `文件 SHA256 校验失败 (${relPath})：期望 ${entry.sha256}，实际 ${fileHash}`
            };
        }
        const manifestFileEntry = manifest.files
            ? (manifest.files[relPath] || manifest.files[pathCheck.normalized])
            : null;
        if (manifestFileEntry) {
            const mf = manifestFileEntry;
            if (mf.sha256 && mf.sha256.toLowerCase() !== fileHash.toLowerCase()) {
                return {
                    ok: false,
                    reason: 'manifest_file_mismatch',
                    error: `文件与 manifest 哈希不一致: ${relPath}`
                };
            }
            if (typeof mf.size === 'number' && mf.size !== bytes.length) {
                return {
                    ok: false,
                    reason: 'manifest_file_mismatch',
                    error: `文件与 manifest 体积不一致: ${relPath}`
                };
            }
        }
        decodedFiles.push({
            relPath: pathCheck.normalized,
            bytes,
            mode: entry.mode || null
        });
    }

    // 5. 写入 .update_staging/ 并对核心 .js 执行 node --check 语法验证
    const stagingDir = path.join(repoRoot, STAGING_DIR_NAME);
    const backupDir = path.join(repoRoot, BACKUP_DIR_NAME);
    safeRmDir(stagingDir);

    try {
        fs.mkdirSync(stagingDir, { recursive: true });
        const jsToCheck = [];
        for (const item of decodedFiles) {
            const stagedPath = assertPathInsideDir(stagingDir, path.join(stagingDir, ...item.relPath.split('/')), item.relPath);
            fs.mkdirSync(path.dirname(stagedPath), { recursive: true });
            fs.writeFileSync(stagedPath, item.bytes);
            if (item.mode === '0755' && process.platform !== 'win32') {
                fs.chmodSync(stagedPath, 0o755);
            }
            if (item.relPath === 'localization_engine.js' || /^(src|scripts)\/[^/]+\.js$/i.test(item.relPath)) {
                jsToCheck.push({ relPath: item.relPath, stagedPath });
            }
        }

        const checkSpawn = resolveSyntaxCheckSpawn({ nodePath });
        const checkOpts = {
            encoding: 'utf8',
            windowsHide: true,
            timeout: 10000,
            ...(checkSpawn.env ? { env: checkSpawn.env } : {})
        };
        for (const jsFile of jsToCheck) {
            const syntax = spawnSyncFn(checkSpawn.cmd, ['--check', jsFile.stagedPath], checkOpts);
            if (!syntax || syntax.error || syntax.status !== 0) {
                const detail = (syntax && (syntax.stderr || (syntax.error && syntax.error.message))) || '语法检查失败';
                safeRmDir(stagingDir);
                return {
                    ok: false,
                    reason: 'syntax_check_failed',
                    error: `核心脚本语法校验失败 (${jsFile.relPath}): ${String(detail).trim()}`
                };
            }
        }

        // 6. 备份将被覆盖的旧版文件到 .backup_prev/（保留 N-1）
        safeRmDir(backupDir);
        fs.mkdirSync(backupDir, { recursive: true });
        const replacedFiles = [];
        const addedFiles = [];

        for (const item of decodedFiles) {
            const destPath = assertPathInsideDir(repoRoot, path.join(repoRoot, ...item.relPath.split('/')), item.relPath);
            if (fs.existsSync(destPath)) {
                const backupPath = assertPathInsideDir(backupDir, path.join(backupDir, ...item.relPath.split('/')), item.relPath);
                fs.mkdirSync(path.dirname(backupPath), { recursive: true });
                fs.copyFileSync(destPath, backupPath);
                replacedFiles.push({
                    relPath: item.relPath,
                    mode: item.mode || null
                });
            } else {
                addedFiles.push(item.relPath);
            }
        }

        const backupMeta = {
            schemaVersion: 1,
            version: localVersion,
            targetVersion: manifest.version,
            replacedFiles,
            addedFiles,
            createdAt: new Date().toISOString()
        };
        fs.writeFileSync(path.join(backupDir, BACKUP_META_NAME), JSON.stringify(backupMeta, null, 2) + '\n', 'utf8');

        // 7. 将 .update_staging/ 原子替换进 repoRoot
        for (const item of decodedFiles) {
            const stagedPath = assertPathInsideDir(stagingDir, path.join(stagingDir, ...item.relPath.split('/')), item.relPath);
            const destPath = assertPathInsideDir(repoRoot, path.join(repoRoot, ...item.relPath.split('/')), item.relPath);
            replaceFileAtomically(stagedPath, destPath);
            if (item.mode === '0755' && process.platform !== 'win32') {
                fs.chmodSync(destPath, 0o755);
            }
        }

        safeRmDir(stagingDir);
        return {
            ok: true,
            updated: true,
            previousVersion: localVersion,
            version: manifest.version,
            notes: checkRes.notes,
            transport: dlRes.transportLabel,
            fileCount: decodedFiles.length,
            hasRollback: true
        };
    } catch (err) {
        safeRmDir(stagingDir);
        return {
            ok: false,
            reason: 'apply_failed',
            error: `写入更新文件失败: ${err.message}`
        };
    }
}

function rollbackUpdate({ repoRoot = path.resolve(__dirname, '..') } = {}) {
    const backupDir = path.join(repoRoot, BACKUP_DIR_NAME);
    const meta = readBackupMeta(repoRoot);
    if (!meta || !Array.isArray(meta.replacedFiles)) {
        return {
            ok: false,
            reason: 'no_backup',
            error: '未找到可回滚的上一版本备份 (.backup_prev)'
        };
    }

    try {
        for (const entry of meta.replacedFiles) {
            const relPath = typeof entry === 'string' ? entry : entry.relPath;
            const pathCheck = validateBundleRelPath(relPath);
            if (!pathCheck.ok) {
                return { ok: false, reason: pathCheck.reason, error: pathCheck.error };
            }
            const srcPath = assertPathInsideDir(backupDir, path.join(backupDir, ...pathCheck.segments), relPath);
            if (!fs.existsSync(srcPath)) {
                return { ok: false, reason: 'backup_incomplete', error: `备份文件缺失，无法回滚: ${relPath}` };
            }
            const destPath = assertPathInsideDir(repoRoot, path.join(repoRoot, ...pathCheck.segments), relPath);
            fs.mkdirSync(path.dirname(destPath), { recursive: true });
            fs.copyFileSync(srcPath, destPath);
            const mode = typeof entry === 'object' && entry.mode;
            if (mode === '0755' && process.platform !== 'win32') {
                fs.chmodSync(destPath, 0o755);
            }
        }

        if (Array.isArray(meta.addedFiles)) {
            for (const relPath of meta.addedFiles) {
                const pathCheck = validateBundleRelPath(relPath);
                if (!pathCheck.ok) {
                    return { ok: false, reason: pathCheck.reason, error: pathCheck.error };
                }
                const targetPath = assertPathInsideDir(repoRoot, path.join(repoRoot, ...pathCheck.segments), relPath);
                if (fs.existsSync(targetPath)) {
                    fs.unlinkSync(targetPath);
                }
            }
        }

        safeRmDir(backupDir);
        return {
            ok: true,
            restoredVersion: meta.version || '0.0.0'
        };
    } catch (err) {
        return {
            ok: false,
            reason: 'rollback_failed',
            error: `回滚上一版本失败: ${err.message}`
        };
    }
}

function parseCliArgs(argv) {
    const out = {
        mode: 'check',
        json: false,
        force: false,
        repoRoot: path.resolve(__dirname, '..'),
        installDir: null,
        manifestUrl: DEFAULT_MANIFEST_URL,
        updateChannel: undefined,
        updateMirrorUrl: undefined,
        updateProxyUrl: undefined,
        timeoutMs: undefined
    };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--check') out.mode = 'check';
        else if (arg === '--apply') out.mode = 'apply';
        else if (arg === '--rollback') out.mode = 'rollback';
        else if (arg === '--json') out.json = true;
        else if (arg === '--force') out.force = true;
        else if (arg === '--repo-root' && argv[i + 1]) out.repoRoot = path.resolve(argv[++i]);
        else if (arg.startsWith('--repo-root=')) out.repoRoot = path.resolve(arg.slice('--repo-root='.length));
        else if (arg === '--install-dir' && argv[i + 1]) out.installDir = path.resolve(argv[++i]);
        else if (arg.startsWith('--install-dir=')) out.installDir = path.resolve(arg.slice('--install-dir='.length));
        else if (arg === '--manifest-url' && argv[i + 1]) out.manifestUrl = argv[++i];
        else if (arg.startsWith('--manifest-url=')) out.manifestUrl = arg.slice('--manifest-url='.length);
        else if (arg === '--channel' && argv[i + 1]) out.updateChannel = argv[++i];
        else if (arg.startsWith('--channel=')) out.updateChannel = arg.slice('--channel='.length);
        else if (arg === '--mirror-url' && argv[i + 1]) out.updateMirrorUrl = argv[++i];
        else if (arg.startsWith('--mirror-url=')) out.updateMirrorUrl = arg.slice('--mirror-url='.length);
        else if (arg === '--proxy-url' && argv[i + 1]) out.updateProxyUrl = argv[++i];
        else if (arg.startsWith('--proxy-url=')) out.updateProxyUrl = arg.slice('--proxy-url='.length);
        else if (arg === '--timeout' && argv[i + 1]) out.timeoutMs = Number(argv[++i]);
        else if (arg.startsWith('--timeout=')) out.timeoutMs = Number(arg.slice('--timeout='.length));
    }
    return out;
}

async function runCli(argv = process.argv.slice(2)) {
    const opts = parseCliArgs(argv);
    let result;
    if (opts.mode === 'rollback') {
        result = rollbackUpdate({ repoRoot: opts.repoRoot });
    } else if (opts.mode === 'apply') {
        result = await stageAndApplyUpdate({
            repoRoot: opts.repoRoot,
            installDir: opts.installDir,
            manifestUrl: opts.manifestUrl,
            updateChannel: opts.updateChannel,
            updateMirrorUrl: opts.updateMirrorUrl,
            updateProxyUrl: opts.updateProxyUrl,
            timeoutMs: opts.timeoutMs,
            force: opts.force
        });
    } else {
        result = await checkUpdate({
            repoRoot: opts.repoRoot,
            installDir: opts.installDir,
            manifestUrl: opts.manifestUrl,
            updateChannel: opts.updateChannel,
            updateMirrorUrl: opts.updateMirrorUrl,
            updateProxyUrl: opts.updateProxyUrl,
            timeoutMs: opts.timeoutMs
        });
    }

    if (opts.json) {
        process.stdout.write(JSON.stringify(result) + '\n');
    } else if (result.ok) {
        if (opts.mode === 'rollback') {
            console.log(`[自更新] 已回滚至上一版本 v${result.restoredVersion}`);
        } else if (opts.mode === 'apply') {
            if (result.alreadyLatest) {
                console.log(`[自更新] 当前已是最新版本 v${result.version}`);
            } else {
                console.log(`[自更新] 已更新至 v${result.version}（通道: ${result.transport}）`);
            }
        } else if (result.hasUpdate) {
            console.log(`[自更新] 发现新版本 v${result.remoteVersion}（当前 v${result.localVersion}，通道: ${result.transport}）`);
        } else {
            console.log(`[自更新] 当前已是最新版本 v${result.localVersion}`);
        }
    } else {
        console.error(`[自更新失败] ${result.error}`);
    }

    process.exitCode = result.ok ? 0 : 1;
    return result;
}

if (require.main === module) {
    runCli();
}

module.exports = {
    CURRENT_UPDATER_VERSION,
    DEFAULT_MANIFEST_URL,
    DEFAULT_BUNDLE_URL,
    PROTECTED_SEGMENTS_LOWER,
    compareVersions,
    readLocalPackageVersion,
    validateBundleRelPath,
    checkDirtyGitRepo,
    hasRollbackBackup,
    readBackupMeta,
    resolveTransportChain,
    resolveSyntaxCheckSpawn,
    checkUpdate,
    stageAndApplyUpdate,
    rollbackUpdate,
    runCli
};
