'use strict';

/**
 * build_release_bundle.js — 构建跨平台自更新发布包（manifest.json + runtime-bundle.json.gz）
 *
 * 仅打包白名单内的运行文件：
 * - package.json, localization_engine.js
 * - dicts/*.json, dicts_tw/*.json
 * - src/*.js
 * - scripts/ensure_localized.js, scripts/self_update.js, scripts/compare_dicts.js
 * - 根目录 .bat / .command / .sh 启动脚本
 *
 * 编码与权限保护：
 * - .bat 文件使用 base64 编码，原样保留 GBK/Big5 字节与 CRLF
 * - .command / .sh 文件记录 mode: "0755"，保留可执行权限
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const SCHEMA_VERSION = 1;
const MIN_UPDATER_VERSION = 1;
const BUNDLE_FILENAME = 'runtime-bundle.json.gz';
const MANIFEST_FILENAME = 'manifest.json';

const STATIC_ROOT_FILES = [
    'package.json',
    'localization_engine.js',
    'scripts/ensure_localized.js',
    'scripts/self_update.js',
    'scripts/compare_dicts.js'
];

function sha256Hex(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

function listDirFiltered(baseDir, subDir, regex) {
    const fullDir = subDir ? path.join(baseDir, subDir) : baseDir;
    if (!fs.existsSync(fullDir)) return [];
    const entries = fs.readdirSync(fullDir, { withFileTypes: true });
    return entries
        .filter((e) => e.isFile() && regex.test(e.name))
        .map((e) => (subDir ? `${subDir}/${e.name}` : e.name))
        .sort();
}

function collectRuntimeWhitelist(repoRoot) {
    const files = [];
    for (const rel of STATIC_ROOT_FILES) {
        if (fs.existsSync(path.join(repoRoot, rel))) {
            files.push(rel);
        }
    }
    files.push(...listDirFiltered(repoRoot, 'dicts', /\.json$/i));
    files.push(...listDirFiltered(repoRoot, 'dicts_tw', /\.json$/i));
    files.push(...listDirFiltered(repoRoot, 'src', /\.js$/i));
    files.push(...listDirFiltered(repoRoot, '', /\.(bat|command|sh)$/i));
    return Array.from(new Set(files)).sort();
}

function readPackageVersion(repoRoot) {
    const pkgPath = path.join(repoRoot, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (!pkg || typeof pkg.version !== 'string' || !pkg.version.trim()) {
        throw new Error(`package.json 缺少有效的 version 字段: ${pkgPath}`);
    }
    return pkg.version.trim();
}

function buildReleaseBundle({
    repoRoot = path.resolve(__dirname, '..'),
    outDir = path.join(path.resolve(__dirname, '..'), 'dist_release'),
    version = null,
    notes = '',
    publishedAt = new Date().toISOString()
} = {}) {
    const resolvedVersion = (version && String(version).trim()) || readPackageVersion(repoRoot);
    const relPaths = collectRuntimeWhitelist(repoRoot);
    if (relPaths.length === 0) {
        throw new Error(`未在 ${repoRoot} 中找到可打包的运行文件`);
    }

    const bundleFiles = {};
    const manifestFiles = {};

    for (const relPath of relPaths) {
        const absPath = path.join(repoRoot, relPath);
        const rawBytes = fs.readFileSync(absPath);
        const hash = sha256Hex(rawBytes);
        const isBat = /\.bat$/i.test(relPath);
        const isExecScript = /\.(command|sh)$/i.test(relPath);

        const entry = {
            sha256: hash,
            encoding: isBat ? 'base64' : 'utf8',
            content: isBat ? rawBytes.toString('base64') : rawBytes.toString('utf8')
        };
        if (isExecScript) {
            entry.mode = '0755';
        }
        bundleFiles[relPath] = entry;
        manifestFiles[relPath] = {
            sha256: hash,
            size: rawBytes.length
        };
    }

    const bundleObj = {
        schemaVersion: SCHEMA_VERSION,
        version: resolvedVersion,
        files: bundleFiles
    };
    const gzBuffer = zlib.gzipSync(Buffer.from(JSON.stringify(bundleObj), 'utf8'), { level: 9 });
    const bundleSha256 = sha256Hex(gzBuffer);

    const manifest = {
        schemaVersion: SCHEMA_VERSION,
        version: resolvedVersion,
        minUpdaterVersion: MIN_UPDATER_VERSION,
        publishedAt,
        notes: String(notes || ''),
        bundleFile: BUNDLE_FILENAME,
        bundleSha256,
        bundleSize: gzBuffer.length,
        files: manifestFiles
    };

    fs.mkdirSync(outDir, { recursive: true });
    const bundlePath = path.join(outDir, BUNDLE_FILENAME);
    const manifestPath = path.join(outDir, MANIFEST_FILENAME);
    fs.writeFileSync(bundlePath, gzBuffer);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

    return {
        version: resolvedVersion,
        fileCount: relPaths.length,
        bundlePath,
        manifestPath,
        manifest,
        bundleBuffer: gzBuffer
    };
}

function parseCliArgs(argv) {
    const out = { repoRoot: path.resolve(__dirname, '..'), outDir: null, version: null, notes: '' };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--out-dir' && argv[i + 1]) {
            out.outDir = path.resolve(argv[++i]);
        } else if (arg.startsWith('--out-dir=')) {
            out.outDir = path.resolve(arg.slice('--out-dir='.length));
        } else if (arg === '--repo-root' && argv[i + 1]) {
            out.repoRoot = path.resolve(argv[++i]);
        } else if (arg.startsWith('--repo-root=')) {
            out.repoRoot = path.resolve(arg.slice('--repo-root='.length));
        } else if (arg === '--version' && argv[i + 1]) {
            out.version = argv[++i];
        } else if (arg.startsWith('--version=')) {
            out.version = arg.slice('--version='.length);
        } else if (arg === '--notes' && argv[i + 1]) {
            out.notes = argv[++i];
        } else if (arg.startsWith('--notes=')) {
            out.notes = arg.slice('--notes='.length);
        }
    }
    if (!out.outDir) out.outDir = path.join(out.repoRoot, 'dist_release');
    return out;
}

if (require.main === module) {
    const opts = parseCliArgs(process.argv.slice(2));
    const res = buildReleaseBundle(opts);
    console.log(`[build_release_bundle] v${res.version} 构建完成：${res.fileCount} 个文件，运行包 ${(res.manifest.bundleSize / 1024).toFixed(1)} KB`);
    console.log(`  - ${res.manifestPath}`);
    console.log(`  - ${res.bundlePath}`);
}

module.exports = {
    SCHEMA_VERSION,
    MIN_UPDATER_VERSION,
    BUNDLE_FILENAME,
    MANIFEST_FILENAME,
    collectRuntimeWhitelist,
    buildReleaseBundle
};
