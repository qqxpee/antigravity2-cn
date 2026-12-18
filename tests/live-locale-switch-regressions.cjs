'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createDom, loadRuntime } = require('./helpers/runtime-loader.cjs');

const settle = () => new Promise((resolve) => setTimeout(resolve, 35));

test('live locale switch zh-CN -> zh-TW -> en -> zh-CN restores text, split nodes, dynamic USE_TW rules, attributes, ShadowRoot, and brandTitle cleanly', async (t) => {
    const html = [
        '<div id="root">',
        '  <span id="brand">Antigravity</span>',
        '  <h2 id="heading">Settings</h2>',
        '  <span id="term">Terminal</span>',
        '  <span id="agent">Agent</span>',
        '  <span id="dyn-quota">Weekly limit</span>',
        '  <span id="dyn-reset">Resets in 2h 30m</span>',
        '  <span id="split-more">Show <!-- -->5<!-- --> more...</span>',
        '  <div id="split-proj">Available for <!-- -->demo<!-- --> project</div>',
        '  <div id="trunc-multi">... <!-- -->12<!-- --> more lines, truncated for display.</div>',
        '  <input id="inp" placeholder="Enter API key" title="Settings" aria-label="Search settings" />',
        '  <div id="shadow-host"></div>',
        '</div>'
    ].join('\n');

    const dom = createDom(`<!doctype html><html><body>${html}</body></html>`);
    t.after(() => dom.window.close());
    const win = dom.window;
    const doc = win.document;

    // 挂载开放式 ShadowRoot 测试穿透还原与重译
    const shadowHost = doc.getElementById('shadow-host');
    const shadowRoot = shadowHost.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = '<button id="sh-btn" title="Settings">Settings</button>';

    // 初始以简体中文 + brandTitle=english 启动
    win.eval(loadRuntime({ traditional: false, brandTitle: 'english' }));
    await settle();

    assert.equal(typeof win.__agCnApplyPrefs, 'function');
    assert.equal(doc.getElementById('brand').textContent, 'Antigravity');
    assert.equal(doc.getElementById('heading').textContent, '设置');
    assert.equal(doc.getElementById('term').textContent, '终端');
    assert.equal(doc.getElementById('agent').textContent, '智能体');
    assert.equal(doc.getElementById('dyn-quota').textContent, '每周限额');
    assert.equal(doc.getElementById('dyn-reset').textContent, '2 小时 30 分钟 后重置');
    assert.equal(doc.getElementById('split-more').textContent, '显示另外 5 个...');
    assert.equal(doc.getElementById('split-proj').textContent, '适用于 demo 项目');
    assert.equal(doc.getElementById('trunc-multi').textContent, '... 还有 12 行，已截断显示。');
    assert.equal(doc.getElementById('inp').getAttribute('placeholder'), '输入 API 密钥');
    assert.equal(doc.getElementById('inp').getAttribute('title'), '设置');
    assert.equal(shadowRoot.getElementById('sh-btn').textContent, '设置');
    assert.equal(shadowRoot.getElementById('sh-btn').getAttribute('title'), '设置');

    // 1. 0 秒热切至繁体中文 + brandTitle=hidden
    win.__agCnApplyPrefs({ locale: 'zh-TW', brandTitle: 'hidden' });
    await settle();

    assert.equal(doc.getElementById('brand').textContent, '');
    assert.equal(doc.getElementById('heading').textContent, '設定');
    assert.equal(doc.getElementById('term').textContent, '終端機');
    assert.equal(doc.getElementById('agent').textContent, '代理');
    assert.equal(doc.getElementById('dyn-quota').textContent, '每週上限');
    assert.equal(doc.getElementById('dyn-reset').textContent, '2 小時 30 分鐘 後重設');
    assert.equal(doc.getElementById('split-more').textContent, '顯示另外 5 個...');
    assert.equal(doc.getElementById('split-proj').textContent, '適用於 demo 專案');
    assert.equal(doc.getElementById('trunc-multi').textContent, '... 還有 12 行，已截斷顯示。');
    assert.equal(doc.getElementById('inp').getAttribute('placeholder'), '輸入 API 金鑰');
    assert.equal(doc.getElementById('inp').getAttribute('title'), '設定');
    assert.equal(shadowRoot.getElementById('sh-btn').textContent, '設定');
    assert.equal(shadowRoot.getElementById('sh-btn').getAttribute('title'), '設定');

    // 2. 0 秒热切至 English (原文) —— 所有文本、拆分兄弟节点、属性与 ShadowRoot 必须 100% 还原无残留
    win.__agCnApplyPrefs({ locale: 'en' });
    await settle();

    assert.equal(doc.getElementById('brand').textContent, 'Antigravity');
    assert.equal(doc.getElementById('heading').textContent, 'Settings');
    assert.equal(doc.getElementById('term').textContent, 'Terminal');
    assert.equal(doc.getElementById('agent').textContent, 'Agent');
    assert.equal(doc.getElementById('dyn-quota').textContent, 'Weekly limit');
    assert.equal(doc.getElementById('dyn-reset').textContent, 'Resets in 2h 30m');
    assert.equal(doc.getElementById('split-more').textContent, 'Show 5 more...');
    assert.equal(doc.getElementById('split-proj').textContent, 'Available for demo project');
    assert.equal(doc.getElementById('trunc-multi').textContent, '... 12 more lines, truncated for display.');
    assert.equal(doc.getElementById('inp').getAttribute('placeholder'), 'Enter API key');
    assert.equal(doc.getElementById('inp').getAttribute('title'), 'Settings');
    assert.equal(shadowRoot.getElementById('sh-btn').textContent, 'Settings');
    assert.equal(shadowRoot.getElementById('sh-btn').getAttribute('title'), 'Settings');

    // 英文模式下新增节点保持原文不被翻译
    const lateEn = doc.createElement('span');
    lateEn.id = 'late-en';
    lateEn.textContent = 'Settings';
    doc.getElementById('root').appendChild(lateEn);
    await settle();
    assert.equal(doc.getElementById('late-en').textContent, 'Settings');

    // 3. 再切回简体中文 + brandTitle=translated
    win.__agCnApplyPrefs({ locale: 'zh-CN', brandTitle: 'translated' });
    await settle();

    assert.equal(doc.getElementById('brand').textContent, '反重力智能编程');
    assert.equal(doc.getElementById('heading').textContent, '设置');
    assert.equal(doc.getElementById('late-en').textContent, '设置');
    assert.equal(doc.getElementById('dyn-quota').textContent, '每周限额');
    assert.equal(doc.getElementById('trunc-multi').textContent, '... 还有 12 行，已截断显示。');
    assert.equal(shadowRoot.getElementById('sh-btn').textContent, '设置');

    // 4. 仅切换 brandTitle: translated -> english
    win.__agCnApplyPrefs({ brandTitle: 'english' });
    await settle();
    assert.equal(doc.getElementById('brand').textContent, 'Antigravity');
    assert.equal(doc.getElementById('heading').textContent, '设置');

    // 5. safeMode=true 时完全恢复原文并停止翻译
    win.__agCnApplyPrefs({ safeMode: true });
    await settle();
    assert.equal(doc.getElementById('heading').textContent, 'Settings');
    assert.equal(doc.getElementById('term').textContent, 'Terminal');
});

test('Phase 5 Settings -> Application control card mounts once in preload, keeps window clean of IPC, switches locales/brand/policy, and handles update/rollback/open-path/notify cooldown', async (t) => {
    const html = [
        '<div class="flex flex-col gap-4 w-full max-w-2xl mx-auto">',
        '  <div class="flex flex-col gap-2 w-full mb-2 bg-transparent">',
        '    <div class="flex justify-between items-start gap-4 w-full bg-transparent">',
        '      <div class="flex-1 flex flex-col gap-1 min-w-0 bg-transparent">',
        '        <h2 class="text-2xl m-0 font-medium truncate flex-1 text-foreground">Application</h2>',
        '        <div class="text-muted-foreground bg-transparent">Manage Antigravity app settings.</div>',
        '      </div>',
        '    </div>',
        '  </div>',
        '  <div id="app-settings-body" class="flex flex-col gap-8 w-full">',
        '    <div class="space-y-2"><div class="agy-card"><div class="py-2 px-3">Prevent sleep</div></div></div>',
        '  </div>',
        '</div>'
    ].join('\n');

    const dom = createDom(`<!doctype html><html><body>${html}</body></html>`);
    t.after(() => dom.window.close());
    const win = dom.window;
    const doc = win.document;

    const ipcCalls = [];
    let state = {
        runningVersion: '2.38.0',
        repoVersion: '2.38.0',
        stagedVersion: null,
        locale: 'zh-CN',
        brandTitle: 'english',
        updatePolicy: 'notify',
        safeMode: false,
        repoRoot: 'E:\\qqx\\antigravity2-cn',
        installDir: 'C:\\Users\\demo\\AppData\\Local\\Programs\\Antigravity',
        platform: 'win32',
        canAutoRestartApply: true,
        transportSummary: 'proxy_config (socks5://127.0.0.1:18080)',
        hasRollback: false,
        lastKnownRemoteVersion: null,
        lastCheckedAt: null
    };
    const listeners = new Map();
    const mockIpcRenderer = {
        on(ch, fn) { listeners.set(ch, fn); },
        async invoke(ch, payload) {
            ipcCalls.push({ ch, payload });
            if (ch === 'ag-cn:get-state') return { ...state };
            if (ch === 'ag-cn:set-prefs') {
                state = { ...state, ...payload };
                if (state.updateChannel === 'mirror' && state.updateMirrorUrl) {
                    state.transportSummary = 'mirror (' + state.updateMirrorUrl + ')';
                } else if (state.updateChannel === 'direct') {
                    state.transportSummary = 'direct (forced)';
                }
                return { ok: true, state: { ...state } };
            }
            if (ch === 'ag-cn:pick-repo-root') {
                state.repoRoot = 'D:\\custom\\antigravity2-cn';
                return { ok: true, canceled: false, repoRoot: state.repoRoot, state: { ...state } };
            }
            if (ch === 'ag-cn:check-update') {
                state.lastCheckedAt = new Date().toISOString();
                state.lastKnownRemoteVersion = '2.39.0';
                return { ok: true, hasUpdate: true, localVersion: '2.38.0', remoteVersion: '2.39.0', notes: 'test note', transport: state.transportSummary };
            }
            if (ch === 'ag-cn:stage-update') {
                state.stagedVersion = '2.39.0';
                state.hasRollback = true;
                return { ok: true, updated: true, version: '2.39.0', transport: state.transportSummary, needsTerminalApply: false };
            }
            if (ch === 'ag-cn:apply-restart') return { ok: true };
            if (ch === 'ag-cn:rollback') {
                state.stagedVersion = null;
                state.hasRollback = false;
                return { ok: true, restoredVersion: '2.38.0' };
            }
            if (ch === 'ag-cn:open-path') return { ok: true };
            if (ch === 'ag-cn:mark-healthy') return { ok: true };
            return { ok: false };
        }
    };

    // 模拟 Electron preload 环境（带 require('electron')）
    win.require = (mod) => {
        if (mod === 'electron') return { ipcRenderer: mockIpcRenderer };
        throw new Error('Unexpected require: ' + mod);
    };

    win.eval(loadRuntime({ traditional: false, brandTitle: 'english' }));
    for (let i = 0; i < 20 && !doc.getElementById('ag-cn-settings-card'); i++) {
        await settle();
    }
    await settle();

    // 红线 #4：preload 模式下绝不向 window 暴露 IPC 或切换入口
    assert.equal(win.__agCnApplyPrefs, undefined);

    // 卡片仅插入一次，且位于 #theme 之后
    const cards = doc.querySelectorAll('#ag-cn-settings-card');
    assert.equal(cards.length, 1);
    const card = cards[0];
    assert.equal(card.getAttribute('translate'), 'no');
    assert.match(card.textContent, /汉化与语言 \(Antigravity CN\)/);
    assert.match(card.textContent, /当前运行 v2\.38\.0/);
    assert.match(card.textContent, /proxy_config \(socks5:\/\/127\.0\.0\.1:18080\)/);
    assert.match(card.textContent, /更新自动跳过 proxy_config 与个人偏好/);
    assert.doesNotMatch(card.textContent, /回滚上一版/);

    // updatePolicy === 'notify' 打开设置页静默检查一次（带 6 小时冷却）
    const silentChecks = ipcCalls.filter((c) => c.ch === 'ag-cn:check-update');
    assert.equal(silentChecks.length, 1);

    // 点击切换到 繁體中文 -> 调用 ag-cn:set-prefs 且卡片文案实时切为繁体
    const findBtn = (label) => Array.from(card.querySelectorAll('button')).find((b) => b.textContent === label);
    findBtn('繁體中文').click();
    await settle();
    assert.ok(ipcCalls.some((c) => c.ch === 'ag-cn:set-prefs' && c.payload.locale === 'zh-TW'));
    assert.match(card.textContent, /漢化與語言 \(Antigravity CN\)/);

    // 点击 下載並更新 -> 切换为 重新啟動並套用 且显示 復原上一版
    findBtn('下載並更新').click();
    await settle();
    assert.ok(ipcCalls.some((c) => c.ch === 'ag-cn:stage-update'));
    assert.match(card.textContent, /已就緒待重啟 v2\.39\.0/);
    assert.ok(findBtn('重新啟動並套用'));
    assert.ok(findBtn('復原上一版'));

    // 点击打开目录按钮 -> 调用 ag-cn:open-path 白名单 target
    card.querySelector('[data-ag-cn-open="repoRoot"]').click();
    await settle();
    assert.ok(ipcCalls.some((c) => c.ch === 'ag-cn:open-path' && c.payload.target === 'repoRoot'));

    // 点击更改汉化包目录按钮 -> 调用 ag-cn:pick-repo-root 并更新界面路径
    card.querySelector('[data-ag-cn-change="repoRoot"]').click();
    await settle();
    assert.ok(ipcCalls.some((c) => c.ch === 'ag-cn:pick-repo-root'));
    assert.match(card.textContent, /D:\\custom\\antigravity2-cn/);

    // 切换更新通道为 GitHub 加速镜像 -> 默认预填 https://ghfast.top/ 并允许自定义保存
    const chSelect = card.querySelector('[data-ag-cn-control="update-channel"]');
    assert.ok(chSelect);
    chSelect.value = 'mirror';
    chSelect.dispatchEvent(new win.Event('change', { bubbles: true }));
    await settle();
    assert.ok(ipcCalls.some((c) => c.ch === 'ag-cn:set-prefs' && c.payload.updateChannel === 'mirror' && c.payload.updateMirrorUrl === 'https://ghfast.top/'));
    const mirrorInput = card.querySelector('[data-ag-cn-control="mirror-url"]');
    assert.ok(mirrorInput);
    assert.equal(mirrorInput.value, 'https://ghfast.top/');
    assert.match(card.textContent, /mirror \(https:\/\/ghfast\.top\/\)/);

    // 点击 復原上一版 -> 调用 ag-cn:rollback
    findBtn('復原上一版').click();
    await settle();
    assert.ok(ipcCalls.some((c) => c.ch === 'ag-cn:rollback'));
    assert.equal(findBtn('復原上一版'), undefined);

    // 切换到 English -> 卡片切换为英文，且不会再次重复触发静默检查
    findBtn('English (Original)').click();
    await settle();
    assert.match(card.textContent, /Language & Localization \(Antigravity CN\)/);
    assert.equal(ipcCalls.filter((c) => c.ch === 'ag-cn:check-update').length, 1);

    // 回归防线：页面发生无关 DOM 变动时，不能定时重建卡片销毁正在点击的按钮
    const scBtnBefore = findBtn('简体中文');
    assert.ok(scBtnBefore);
    const noise = doc.createElement('span');
    noise.textContent = 'streaming chunk';
    doc.body.appendChild(noise);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(findBtn('简体中文'), scBtnBefore, '无关 DOM 变动不得重建设置卡片销毁按钮节点');

    // 连续快速切回简体 -> 繁体 -> 简体必须立即生效
    scBtnBefore.click();
    assert.match(card.textContent, /汉化与语言 \(Antigravity CN\)/);
    findBtn('繁體中文').click();
    assert.match(card.textContent, /漢化與語言 \(Antigravity CN\)/);
    findBtn('简体中文').click();
    assert.match(card.textContent, /汉化与语言 \(Antigravity CN\)/);
});

test('Settings -> Application control card still mounts and explains supplemental mode when official native Chinese (lang=zh-CN/zh-TW) is active', async (t) => {
    for (const { htmlLang, heading, traditional, expectHint } of [
        {
            htmlLang: 'zh-CN',
            heading: '应用',
            traditional: false,
            expectHint: /已检测到客户端官方原生中文（zh-CN）/
        },
        {
            htmlLang: 'zh-TW',
            heading: '應用程式',
            traditional: true,
            expectHint: /已偵測到用戶端官方原生中文（zh-TW）/
        }
    ]) {
        const html = [
            '<div class="flex flex-col gap-4 w-full max-w-2xl mx-auto">',
            '  <div class="flex flex-col gap-2 w-full mb-2">',
            `    <h2 class="text-2xl">${heading}</h2>`,
            '  </div>',
            '  <div id="app-settings-body" class="flex flex-col gap-8 w-full">',
            '    <div class="space-y-2"><div class="agy-card"><div id="leak-en">Pay-as-you-go enabled.</div></div></div>',
            '  </div>',
            '</div>'
        ].join('\n');

        const dom = createDom(`<!doctype html><html lang="${htmlLang}"><body>${html}</body></html>`);
        t.after(() => dom.window.close());
        const win = dom.window;
        const doc = win.document;

        const state = {
            runningVersion: '2.41.3_001',
            repoVersion: '2.41.3_001',
            stagedVersion: null,
            locale: htmlLang,
            brandTitle: 'english',
            updatePolicy: 'manual',
            updateChannel: 'auto',
            updateMirrorUrl: '',
            updateProxyUrl: '',
            safeMode: false,
            repoRoot: 'E:\\antigravity2-cn',
            installDir: 'C:\\Antigravity',
            platform: 'win32',
            canAutoRestartApply: true,
            transportSummary: 'direct',
            hasRollback: false,
            lastKnownRemoteVersion: null,
            lastCheckedAt: null
        };

        win.require = (mod) => {
            if (mod === 'electron') {
                return {
                    ipcRenderer: {
                        on: () => {},
                        invoke: async (ch) => {
                            if (ch === 'ag-cn:get-state') return { ...state };
                            if (ch === 'ag-cn:mark-healthy') return { ok: true };
                            return { ok: true, state: { ...state } };
                        }
                    }
                };
            }
            throw new Error('Unexpected require: ' + mod);
        };

        win.eval(loadRuntime({ traditional, brandTitle: 'english' }));
        for (let i = 0; i < 20 && !doc.getElementById('ag-cn-settings-card'); i++) {
            await settle();
        }
        await settle();

        const card = doc.getElementById('ag-cn-settings-card');
        assert.ok(card, `official ${htmlLang} Application heading "${heading}" must still mount the settings card`);
        assert.equal(card.getAttribute('data-ag-cn-official-i18n'), htmlLang);
        assert.match(card.textContent, expectHint);
        assert.equal(
            doc.getElementById('leak-en').textContent,
            traditional ? '已啟用隨用隨付。' : '已启用按量付费。'
        );
    }
});
