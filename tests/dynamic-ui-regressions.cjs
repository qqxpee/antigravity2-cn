const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createDom, loadRuntime } = require('./helpers/runtime-loader.cjs');

const settle = () => new Promise(resolve => setTimeout(resolve, 35));

test('v2.38.0 split-JSX API key link, banked reset splits, System Settings guide, and placeholder gaps translate cleanly', async t => {
    const html = [
        '<div data-testid="api-keys-section">',
        '  <h2>API Keys</h2>',
        '  <div id="api-subtitle">Add <span><a id="api-link" href="https://aistudio.google.com/apikey">your Google AI Studio key</a></span> to use Gemini models at API pricing for chats on this computer.</div>',
        '  <span id="api-saved-end">Saved Gemini API key ending in ab12</span>',
        '  <input id="api-input" placeholder="Enter API key" />',
        '  <span id="api-err-save">Failed to save API key. Please try again.</span>',
        '</div>',
        '<div id="banked-extra">',
        '  <span id="banked-count-split" data-testid="banked-resets-count">2<!-- --> available</span>',
        '  <span id="banked-redeemed">Redeemed Monthly Reset! Pro Quota is back to 100%.</span>',
        '  <span id="banked-expires">2026/12/31 · Expires Dec 31 (5d left)</span>',
        '  <span id="banked-ineligible">Your Gemini usage does not need a reset right now (all covered limits are already at 100%).</span>',
        '  <span id="banked-family">Only your Google One family plan manager can redeem banked resets.</span>',
        '  <span id="banked-unavailable">Banked resets cannot be used right now.</span>',
        '  <span id="banked-fail">Could not reset quota right now. Please try again in a moment.</span>',
        '</div>',
        '<div id="cua-sys-guide">',
        '  <span id="guide-drag" role="status">In System Settings, turn on <strong>Antigravity</strong>. If it isn\'t in the list, drag it in from the small window next to System Settings.</span>',
        '  <span id="guide-plus" role="status">In System Settings, click <strong>+</strong>, choose <strong>Antigravity</strong>, then turn it on.</span>',
        '  <span id="guide-readd-drag" role="status">Already on? Select <strong>Antigravity</strong>, click <strong>–</strong>, then<!-- --> <!-- -->drag it back in from the small window.</span>',
        '  <span id="guide-readd-plus" role="status">Already on? Select <strong>Antigravity</strong>, click <strong>–</strong>, then<!-- --> <!-- -->click <strong>+</strong> and add it again.</span>',
        '</div>',
        '<div id="split-misc">',
        '  <div id="ext-always" data-testid="external-link-confirm-always"><span>Always open <code>https:</code> links without asking</span></div>',
        '  <span id="hold-upload">Hold <kbd>Shift</kbd> to upload</span>',
        '  <span id="hold-agent">Hold <kbd>Shift</kbd> to add to Agent</span>',
        '  <div id="remote-enable">Remote Control isn\'t active on this instance. Enable it in <button>Settings</button>, then reopen this dialog.</div>',
        '  <div id="iframe-hint">Many external websites (such as Google Search, GitHub, or Wikipedia) restrict iframe embedding via <code>X-Frame-Options</code> or <code>CSP</code>. If a page fails to load, use the <span>Open in new tab</span> icon in the URL bar.</div>',
        '  <div id="del-mcp" data-testid="delete-mcp-modal"><div>Are you sure you want to delete <strong>my-mcp</strong>? This will remove it from your MCP configuration.</div></div>',
        '  <div id="del-skill-remote">Delete <strong>my-skill</strong>?<!-- --> <!-- -->This removes it from your remote personal skills.</div>',
        '  <div id="del-skill-config">Delete <strong>my-skill</strong>?<!-- --> <!-- -->This removes it from your config directory.</div>',
        '  <ol id="snap-list"><li id="snap-goto">Go to <b>Workspace &gt; Restore to Snapshot</b> in the top menu.</li><li id="snap-pick">Select the latest snapshot from the <b>quick pick</b>.</li></ol>',
        '  <p id="ai-studio-proj">Successfully imported project: <span>my-app</span> from AI Studio</p>',
        '  <span id="acct-switch">Signed in as user@example.com. To use another account, add it in the <a>Settings</a> and make it the default.</span>',
        '  <span id="acct-switch-split">Signed in as <!-- -->user@example.com<!-- -->. To use another account, add it in the <a>Accounts tab</a> and make it the default.</span>',
        '  <div id="commit-n"><span>Commit 3 file changes to</span></div>',
        '  <div id="commit-n-split"><span id="commit-n-split-span">Commit <!-- -->3<!-- --> file<!-- --> <!-- -->changes<!-- --> to</span></div>',
        '  <p id="ssh-empty">No hosts in ~/.ssh/config yet. Type one above.</p>',
        '  <div id="mcp-signin" data-testid="mcp-server-browser-sign-in">Finish signing in to GitHub in your browser.</div>',
        '  <div id="mcp-signin-split" data-testid="mcp-server-browser-sign-in"><span role="status">Finish signing in to <!-- -->GitHub<!-- --> in your browser.</span></div>',
        '  <span id="oauth-signin-split" role="status">Finish signing in to <!-- -->Linear<!-- --> in your browser.</span>',
        '  <button id="best-of-btn">Start Best-of-3</button>',
        '  <input id="eg-site" placeholder="e.g., example.com" />',
        '  <div id="run-sel" data-testid="running-selection-bar"><span id="run-sel-cnt">3 selected</span></div>',
        '  <span id="banked-expires-en">2 banked resets available · Expires Dec 31 (5d left)</span>',
        '</div>',
        '<div id="iso-v238-splits">',
        '  <span id="iso-avail">available</span>',
        '  <span id="iso-sel">selected</span>',
        '  <a id="iso-plain-link" href="https://example.com">your Google AI Studio key</a>',
        '</div>'
    ].join('\n');

    for (const traditional of [false, true]) {
        const dom = createDom(`<!doctype html><html><body>${html}</body></html>`);
        t.after(() => dom.window.close());
        const win = dom.window;
        win.eval(loadRuntime({ traditional }));
        await settle();
        const doc = win.document;

        if (!traditional) {
            assert.equal(doc.getElementById('api-subtitle').textContent, '添加您的 Google AI Studio 密钥，即可在这台电脑的对话中按 API 定价使用 Gemini 模型。');
            assert.equal(doc.getElementById('api-link').textContent, '您的 Google AI Studio 密钥');
            assert.equal(doc.getElementById('api-saved-end').textContent, '已保存结尾为 ab12 的 Gemini API 密钥');
            assert.equal(doc.getElementById('api-input').getAttribute('placeholder'), '输入 API 密钥');
            assert.equal(doc.getElementById('api-err-save').textContent, '保存 API 密钥失败，请重试。');
            assert.equal(doc.getElementById('banked-count-split').textContent, '2 次可用');
            assert.equal(doc.getElementById('banked-redeemed').textContent, '已兑换 Monthly Reset！Pro Quota 已恢复至 100%。');
            assert.equal(doc.getElementById('banked-expires').textContent, '2026/12/31 · 过期时间：Dec 31（剩余 5 天）');
            assert.equal(doc.getElementById('banked-ineligible').textContent, '您的 Gemini 用量当前无需重置（所有涵盖的额度均已为 100%）。');
            assert.equal(doc.getElementById('banked-family').textContent, '仅您的 Google One 家庭方案管理员可兑换储备重置。');
            assert.equal(doc.getElementById('banked-unavailable').textContent, '当前无法使用储备重置。');
            assert.equal(doc.getElementById('banked-fail').textContent, '当前无法重置配额，请稍后再试。');
            assert.equal(doc.getElementById('guide-drag').textContent, '在“系统设置”中，开启 Antigravity。如果列表中没有，请从“系统设置”旁的小窗口将它拖入。');
            assert.equal(doc.getElementById('guide-plus').textContent, '在“系统设置”中，点击 +，选择Antigravity，然后将其开启。');
            assert.equal(doc.getElementById('guide-readd-drag').textContent, '已经开启？请选择 Antigravity，点击 –，然后从小窗口将它重新拖入。');
            assert.equal(doc.getElementById('guide-readd-plus').textContent, '已经开启？请选择 Antigravity，点击 –，然后点击 + 重新添加。');
            assert.equal(doc.getElementById('ext-always').textContent, '始终打开https: 链接且不再询问');
            assert.equal(doc.getElementById('hold-upload').textContent, '按住Shift 以上传');
            assert.equal(doc.getElementById('hold-agent').textContent, '按住Shift 以添加到智能体');
            assert.equal(doc.getElementById('remote-enable').textContent, '当前实例未启用远程控制。请在以下位置启用：设置，然后重新打开此对话框。');
            assert.equal(doc.getElementById('iframe-hint').textContent, '许多外部网站（如 Google 搜索、GitHub 或维基百科）通过以下机制限制 iframe 内嵌：X-Frame-Options 或 CSP。如果页面加载失败，请使用地址栏中的在新标签页中打开图标。');
            assert.equal(doc.getElementById('del-mcp').textContent, '确定要删除my-mcp 吗？这将从您的 MCP 配置中移除它。');
            assert.equal(doc.getElementById('del-skill-remote').textContent, '删除my-skill 吗？这将从您的远程个人技能中移除它。');
            assert.equal(doc.getElementById('del-skill-config').textContent, '删除my-skill 吗？这将从您的配置目录中移除它。');
            assert.equal(doc.getElementById('snap-goto').textContent, '前往工作区 > 还原到快照（位于顶部菜单）。');
            assert.equal(doc.getElementById('snap-pick').textContent, '从以下位置选择最新快照：快速选择。');
            assert.equal(doc.getElementById('ai-studio-proj').textContent, '已成功导入项目：my-app（来自 AI Studio）');
            assert.equal(doc.getElementById('acct-switch').textContent, '当前已登录 user@example.com。如需使用其他账户，请在设置中添加该账户并将其设为默认。');
            assert.equal(doc.getElementById('acct-switch-split').textContent, '当前登录身份：user@example.com。如需使用其他账户，请在账户标签页中添加该账户并将其设为默认。');
            assert.equal(doc.getElementById('commit-n').textContent, '提交 3 个文件更改到');
            assert.equal(doc.getElementById('commit-n-split-span').textContent, '提交 3 个文件更改到');
            assert.equal(doc.getElementById('ssh-empty').textContent, '在 ~/.ssh/config 中尚无主机，请在上方输入。');
            assert.equal(doc.getElementById('mcp-signin').textContent, '请在浏览器中完成登录 GitHub。');
            assert.equal(doc.getElementById('mcp-signin-split').textContent, '请在浏览器中完成登录 GitHub。');
            assert.equal(doc.getElementById('oauth-signin-split').textContent, '请在浏览器中完成登录 Linear。');
            assert.equal(doc.getElementById('best-of-btn').textContent, '启动 Best-of-3');
            assert.equal(doc.getElementById('eg-site').getAttribute('placeholder'), '例如：example.com');
            assert.equal(doc.getElementById('run-sel-cnt').textContent, '已选择 3 项');
            assert.equal(doc.getElementById('banked-expires-en').textContent, '2 次可用储备重置 · 过期时间：Dec 31（剩余 5 天）');
        } else {
            assert.equal(doc.getElementById('api-subtitle').textContent, '新增您的 Google AI Studio 金鑰，即可在這部電腦上的對話中依 API 定價使用 Gemini 模型。');
            assert.equal(doc.getElementById('banked-count-split').textContent, '2 次可用');
            assert.equal(doc.getElementById('guide-drag').textContent, '在「系統設定」中，開啟 Antigravity。如果清單中沒有，請從「系統設定」旁的小視窗將它拖曳進來。');
            assert.equal(doc.getElementById('del-mcp').textContent, '確定要刪除my-mcp 嗎？這將會把它從您的 MCP 設定中移除。');
            assert.equal(doc.getElementById('del-skill-remote').textContent, '刪除my-skill 嗎？這將會把它從您的遠端個人技能中移除。');
            assert.equal(doc.getElementById('acct-switch-split').textContent, '目前登入身分：user@example.com。若要使用其他帳戶，請在帳戶分頁中新增該帳戶並將其設為預設。');
            assert.equal(doc.getElementById('commit-n-split-span').textContent, '提交 3 個檔案變更至');
            assert.equal(doc.getElementById('mcp-signin-split').textContent, '請在瀏覽器中完成登入 GitHub。');
            assert.equal(doc.getElementById('oauth-signin-split').textContent, '請在瀏覽器中完成登入 Linear。');
            assert.equal(doc.getElementById('banked-expires-en').textContent, '2 次可用儲備重設 · 到期日：Dec 31（剩餘 5 天）');
        }

        assert.equal(doc.getElementById('iso-avail').textContent, 'available');
        assert.equal(doc.getElementById('iso-sel').textContent, 'selected');
        assert.equal(doc.getElementById('iso-plain-link').textContent, 'your Google AI Studio key');
    }
});

test('v2.39.0 Settings Search, sidebar team agents, Git push counts, split-JSX credits, and scoped UI terms translate cleanly in SC and TC', async t => {
    const html = [
        '<div id="settings-search-palette">',
        '  <span id="palette-prefix">Settings</span>',
        '  <input id="palette-input" placeholder="Search settings..." />',
        '  <div id="palette-empty">Type to search settings</div>',
        '  <p id="palette-nomatch" data-testid="settings-search-empty">No settings match “foobar”</p>',
        '</div>',
        '<div id="v239-dynamic">',
        '  <button id="hide-agent" aria-label="Hide Planner from sidebar">Hide</button>',
        '  <button id="show-agent" aria-label="Show Planner in sidebar">Show</button>',
        '  <span id="git-pushed">Pushed 2 commits to main.</span>',
        '  <div id="trust-title">Trust folders in MyProj?</div>',
        '  <span id="live-timer" role="timer" aria-label="Live chat, 1m 10s">1m 10s</span>',
        '  <span id="google-search">Search Google for "antigravity"</span>',
        '  <span id="ckpt">Checkpoint #3 (Steps 4–7) (Intent Only)</span>',
        '  <div id="install-used">Install folder "/tmp/foo" is already in use</div>',
        '  <span id="turn-one">Turn 3</span>',
        '  <span id="turn-range">Turns 1–4</span>',
        '  <button id="del-sq" aria-label="Delete side question: Why?"></button>',
        '  <button id="env-pill" aria-label="Environment: Cloud"></button>',
        '  <span id="proj-opt">Project: Demo</span>',
        '  <span id="fork-cur">Fork in Current Folder</span>',
        '  <span id="fork-wt">Fork in New Git Worktree</span>',
        '  <span id="offline-auto">Connect an account so the agent can run automations while you\'re offline.</span>',
        '</div>',
        '<div id="v239-splits">',
        '  <div id="credits-split">AI Credits are used when you\'ve exceeded your model quota.<!-- --> Keep track of your current AI Credits in the<!-- --> <button id="models-tab-btn" type="button">Models Tab</button>.</div>',
        '  <form id="mcp-auth-form"><fieldset><legend id="auth-legend">Authentication</legend></fieldset></form>',
        '  <button id="relaunch-btn" type="button">Relaunch</button>',
        '  <nav id="sidebar-nav"><span id="snoozed-sec">Snoozed</span></nav>',
        '  <h2 id="dictation-h2">Dictation</h2>',
        '  <button id="vis-toggle" type="button">Private</button>',
        '  <span id="iso-auth">Authentication</span>',
        '  <span id="iso-private">Private</span>',
        '</div>',
        '<div id="app-settings-root">',
        '  <h2>App</h2>',
        '  <div class="flex-col"><div class="agy-card"></div></div>',
        '</div>'
    ].join('\n');

    for (const traditional of [false, true]) {
        const dom = createDom(`<!doctype html><html><body>${html}</body></html>`);
        t.after(() => dom.window.close());
        const win = dom.window;
        win.require = (id) => {
            if (id !== 'electron') throw new Error('unexpected require');
            return {
                ipcRenderer: {
                    on() {},
                    invoke: async (ch) => {
                        if (ch === 'ag-cn:get-state') {
                            return {
                                runningVersion: '2.39.0',
                                repoVersion: '2.39.0',
                                stagedVersion: null,
                                locale: traditional ? 'zh-TW' : 'zh-CN',
                                brandTitle: 'english',
                                updatePolicy: 'manual',
                                updateChannel: 'auto',
                                safeMode: false,
                                repoRoot: 'E:\\qqx\\antigravity2-cn',
                                installDir: 'C:\\Antigravity',
                                platform: 'win32',
                                canAutoRestartApply: true,
                                transportSummary: 'direct'
                            };
                        }
                        return { ok: true };
                    }
                }
            };
        };
        win.eval(loadRuntime({ traditional }));
        const doc = win.document;
        for (let i = 0; i < 30 && !doc.getElementById('ag-cn-settings-card'); i++) {
            await settle();
        }

        // Appearance card must no longer expose the obsolete Top-Left Brand Title control
        const card = doc.getElementById('ag-cn-settings-card');
        assert.ok(card, 'Expected ag-cn-settings-card to render');
        assert.equal(card.textContent.includes('左上角品牌'), false);

        if (!traditional) {
            assert.equal(doc.getElementById('palette-prefix').textContent, '设置');
            assert.equal(doc.getElementById('palette-input').getAttribute('placeholder'), '搜索设置...');
            assert.equal(doc.getElementById('palette-empty').textContent, '输入以搜索设置');
            assert.equal(doc.getElementById('palette-nomatch').textContent, '没有匹配“foobar”的设置');
            assert.equal(doc.getElementById('hide-agent').getAttribute('aria-label'), '在侧边栏隐藏 Planner');
            assert.equal(doc.getElementById('show-agent').getAttribute('aria-label'), '在侧边栏显示 Planner');
            assert.equal(doc.getElementById('git-pushed').textContent, '已推送 2 个提交至 main。');
            assert.equal(doc.getElementById('trust-title').textContent, '信任 MyProj 中的文件夹吗？');
            assert.equal(doc.getElementById('live-timer').getAttribute('aria-label'), '实时对话，1m 10s');
            assert.equal(doc.getElementById('google-search').textContent, '在 Google 中搜索“antigravity”');
            assert.equal(doc.getElementById('ckpt').textContent, '检查点 #3 (步骤 4–7)（仅意图）');
            assert.equal(doc.getElementById('install-used').textContent, '安装文件夹“/tmp/foo”已被使用');
            assert.equal(doc.getElementById('turn-one').textContent, '第 3 轮');
            assert.equal(doc.getElementById('turn-range').textContent, '第 1–4 轮');
            assert.equal(doc.getElementById('del-sq').getAttribute('aria-label'), '删除侧边提问：Why?');
            assert.equal(doc.getElementById('env-pill').getAttribute('aria-label'), '环境：Cloud');
            assert.equal(doc.getElementById('proj-opt').textContent, '项目：Demo');
            assert.equal(doc.getElementById('fork-cur').textContent, '在当前文件夹中分叉');
            assert.equal(doc.getElementById('fork-wt').textContent, '在新的 Git 工作树中分叉');
            assert.equal(doc.getElementById('offline-auto').textContent, '连接账户，以便智能体在您离线时运行自动化。');
            assert.equal(doc.getElementById('credits-split').textContent, '超出模型配额时将使用 AI 额度。您可以在此查看当前的 AI 额度：模型选项卡。');
            assert.equal(doc.getElementById('auth-legend').textContent, '身份验证');
            assert.equal(doc.getElementById('relaunch-btn').textContent, '重新启动');
            assert.equal(doc.getElementById('snoozed-sec').textContent, '已延后');
            assert.equal(doc.getElementById('dictation-h2').textContent, '语音听写');
            assert.equal(doc.getElementById('vis-toggle').textContent, '私密');
            assert.equal(doc.getElementById('iso-auth').textContent, 'Authentication');
            assert.equal(doc.getElementById('iso-private').textContent, 'Private');
        } else {
            assert.equal(doc.getElementById('palette-prefix').textContent, '設定');
            assert.equal(doc.getElementById('palette-input').getAttribute('placeholder'), '搜尋設定...');
            assert.equal(doc.getElementById('palette-empty').textContent, '輸入以搜尋設定');
            assert.equal(doc.getElementById('palette-nomatch').textContent, '沒有符合「foobar」的設定');
            assert.equal(doc.getElementById('hide-agent').getAttribute('aria-label'), '在側邊欄隱藏 Planner');
            assert.equal(doc.getElementById('show-agent').getAttribute('aria-label'), '在側邊欄顯示 Planner');
            assert.equal(doc.getElementById('git-pushed').textContent, '已推送 2 筆提交至 main。');
            assert.equal(doc.getElementById('trust-title').textContent, '信任 MyProj 中的資料夾嗎？');
            assert.equal(doc.getElementById('live-timer').getAttribute('aria-label'), '即時對話，1m 10s');
            assert.equal(doc.getElementById('google-search').textContent, '在 Google 中搜尋「antigravity」');
            assert.equal(doc.getElementById('ckpt').textContent, '檢查點 #3 (步驟 4–7)（僅意圖）');
            assert.equal(doc.getElementById('install-used').textContent, '安裝資料夾「/tmp/foo」已被使用');
            assert.equal(doc.getElementById('turn-one').textContent, '第 3 輪');
            assert.equal(doc.getElementById('turn-range').textContent, '第 1–4 輪');
            assert.equal(doc.getElementById('del-sq').getAttribute('aria-label'), '刪除側邊提問：Why?');
            assert.equal(doc.getElementById('env-pill').getAttribute('aria-label'), '環境：Cloud');
            assert.equal(doc.getElementById('proj-opt').textContent, '專案：Demo');
            assert.equal(doc.getElementById('fork-cur').textContent, '在目前資料夾中建立分支');
            assert.equal(doc.getElementById('fork-wt').textContent, '在新的 Git Worktree 中建立分支');
            assert.equal(doc.getElementById('offline-auto').textContent, '連結帳戶，以便代理在您離線時執行自動化。');
            assert.equal(doc.getElementById('credits-split').textContent, '超出模型配額時將使用 AI 點數。您可以在此檢視目前的 AI 點數：模型分頁。');
            assert.equal(doc.getElementById('auth-legend').textContent, '身分驗證');
            assert.equal(doc.getElementById('relaunch-btn').textContent, '重新啟動');
            assert.equal(doc.getElementById('snoozed-sec').textContent, '已延後');
            assert.equal(doc.getElementById('dictation-h2').textContent, '語音聽寫');
            assert.equal(doc.getElementById('vis-toggle').textContent, '私人');
            assert.equal(doc.getElementById('iso-auth').textContent, 'Authentication');
            assert.equal(doc.getElementById('iso-private').textContent, 'Private');
        }
    }
});

test('v2.40.0 project invitations, rewind steps, model selector, quota, and watch-live translate cleanly in SC and TC', async t => {
    for (const traditional of [false, true]) {
        const dom = createDom(`<!DOCTYPE html><html><body>
            <div data-testid="project-invite-row-a1">
                <div>
                    <span id="inv-name">Alpha</span>
                    <span id="inv-admin">Admin</span>
                    <span id="inv-member">Member</span>
                </div>
                <span id="inv-by">Invited by @<!-- -->alice</span>
                <button id="inv-decline" aria-label="Decline invitation to Alpha">Declining\u2026</button>
                <button id="inv-accept" aria-label="Accept invitation to Alpha">Joining\u2026</button>
            </div>
            <div data-testid="rewind-request-step">
                <span id="rw-label">Rewind</span>
                <span id="rw-before">Rewind to before</span>
                <span id="rw-quote">fix auth bug</span>
            </div>
            <div id="rw-dyn">Rewind to before fix auth bug</div>
            <button id="mode-back" aria-label="Back to modes, choose model for Planning">Choose model</button>
            <div id="choose-for">Choose model for Coding</div>
            <div id="models-for">Models for Coding</div>
            <button id="watch-live" aria-label="Starting Browser, Watch live"><span id="watch-badge">Watch live</span></button>
            <div id="quota-model">Your quota for Gemini 4 has been reached.</div>
            <div id="quota-reset">Your quota for Gemini 4 resets at 5:00 PM.</div>
            <div id="side-q">Ask a side question</div>
            <div id="mute-tab">Mute Tab</div>
            <div id="sinch-desc">Antigravity CLI plugin for Sinch: Conversation API (SMS, RCS, WhatsApp), Voice, Verification, Fax, Numbers, 10DLC, Email (Mailgun, Mailjet), and more</div>
            <div id="iso-admin">Admin</div>
            <div id="iso-rewind">Rewind</div>
        </body></html>`);
        t.after(() => dom.window.close());

        const win = dom.window;
        win.eval(loadRuntime({ traditional }));
        const doc = win.document;
        for (let i = 0; i < 20 && doc.getElementById('side-q').textContent === 'Ask a side question'; i++) {
            await settle();
        }

        if (!traditional) {
            assert.equal(doc.getElementById('inv-admin').textContent, '管理员');
            assert.equal(doc.getElementById('inv-member').textContent, '成员');
            assert.equal(doc.getElementById('inv-by').textContent, '邀请人：@alice');
            assert.equal(doc.getElementById('inv-decline').getAttribute('aria-label'), '拒绝加入 Alpha 的邀请');
            assert.equal(doc.getElementById('inv-decline').textContent, '正在拒绝…');
            assert.equal(doc.getElementById('inv-accept').getAttribute('aria-label'), '接受加入 Alpha 的邀请');
            assert.equal(doc.getElementById('inv-accept').textContent, '正在加入…');
            assert.equal(doc.getElementById('rw-label').textContent, '回退');
            assert.equal(doc.getElementById('rw-before').textContent, '回退至此之前');
            assert.equal(doc.getElementById('rw-dyn').textContent, '回退至此之前：fix auth bug');
            assert.equal(doc.getElementById('mode-back').getAttribute('aria-label'), '返回模式选择，为 Planning 选择模型');
            assert.equal(doc.getElementById('mode-back').textContent, '选择模型');
            assert.equal(doc.getElementById('choose-for').textContent, '为 Coding 选择模型');
            assert.equal(doc.getElementById('models-for').textContent, 'Coding 可用模型');
            assert.equal(doc.getElementById('watch-live').getAttribute('aria-label'), '正在启动 Browser，实时观看');
            assert.equal(doc.getElementById('watch-badge').textContent, '实时观看');
            assert.equal(doc.getElementById('quota-model').textContent, '您的 Gemini 4 配额已用完。');
            assert.equal(doc.getElementById('quota-reset').textContent, '您的 Gemini 4 配额将于 5:00 PM 重置。');
            assert.equal(doc.getElementById('side-q').textContent, '提出侧边问题');
            assert.equal(doc.getElementById('mute-tab').textContent, '静音标签页');
            assert.ok(doc.getElementById('sinch-desc').textContent.includes('Sinch 的 Antigravity CLI 插件'));
            assert.equal(doc.getElementById('iso-admin').textContent, 'Admin');
            assert.equal(doc.getElementById('iso-rewind').textContent, 'Rewind');
        } else {
            assert.equal(doc.getElementById('inv-admin').textContent, '管理員');
            assert.equal(doc.getElementById('inv-member').textContent, '成員');
            assert.equal(doc.getElementById('inv-by').textContent, '邀請人：@alice');
            assert.equal(doc.getElementById('inv-decline').getAttribute('aria-label'), '拒絕加入 Alpha 的邀請');
            assert.equal(doc.getElementById('inv-decline').textContent, '正在拒絕…');
            assert.equal(doc.getElementById('inv-accept').getAttribute('aria-label'), '接受加入 Alpha 的邀請');
            assert.equal(doc.getElementById('inv-accept').textContent, '正在加入…');
            assert.equal(doc.getElementById('rw-label').textContent, '回退');
            assert.equal(doc.getElementById('rw-before').textContent, '回退至此之前');
            assert.equal(doc.getElementById('rw-dyn').textContent, '回退至此之前：fix auth bug');
            assert.equal(doc.getElementById('mode-back').getAttribute('aria-label'), '返回模式選取，為 Planning 選取模型');
            assert.equal(doc.getElementById('mode-back').textContent, '選取模型');
            assert.equal(doc.getElementById('choose-for').textContent, '為 Coding 選取模型');
            assert.equal(doc.getElementById('models-for').textContent, 'Coding 可用模型');
            assert.equal(doc.getElementById('watch-live').getAttribute('aria-label'), '正在啟動 Browser，即時觀看');
            assert.equal(doc.getElementById('watch-badge').textContent, '即時觀看');
            assert.equal(doc.getElementById('quota-model').textContent, '您的 Gemini 4 配額已用盡。');
            assert.equal(doc.getElementById('quota-reset').textContent, '您的 Gemini 4 配額將於 5:00 PM 重設。');
            assert.equal(doc.getElementById('side-q').textContent, '提出側邊問題');
            assert.equal(doc.getElementById('mute-tab').textContent, '靜音分頁');
            assert.ok(doc.getElementById('sinch-desc').textContent.includes('Sinch 的 Antigravity CLI 外掛程式'));
            assert.equal(doc.getElementById('iso-admin').textContent, 'Admin');
            assert.equal(doc.getElementById('iso-rewind').textContent, 'Rewind');
        }
    }
});

test('context usage panel, cross-origin iframe errors, ICU counts, and marketplace/UI additions translate in SC and TC', async (t) => {
    for (const traditional of [false, true]) {
        const dom = createDom(`<!doctype html><html><body>
            <div data-testid="context-usage-panel">
                <div id="ctx-title">Context Window</div>
                <span id="ctx-pct">42% used</span>
                <span id="ctx-tokens">12.4k of 128k tokens</span>
                <span id="ctx-inst">Instructions and tools</span>
                <span id="ctx-conv">Conversation</span>
                <span id="ctx-free">Free</span>
            </div>
            <div id="iframe-err1">UNSUPPORTED_IN_CROSS_ORIGIN_FRAME: Cross-site subframe (f2) is redacted and raw input cannot be delivered there. Act on it through page.frameLocator('iframe'), which reveals it.</div>
            <div id="iframe-err2">UNSUPPORTED_IN_CROSS_ORIGIN_FRAME: Raw click at (120, 240) lands in a cross-origin frame and cannot be delivered there. Act on its elements through refs instead, for example page.locator('ref=e12')</div>
            <div id="icu-items">5 items</div>
            <div id="icu-selected">3 items selected</div>
            <div id="icu-tools-on">4 tools enabled</div>
            <div id="icu-tools-off">1 tool excluded</div>
            <div id="icu-rem">Show 10 more (25 remaining)</div>
            <div id="icu-stop">Stop 2 selected</div>
            <div id="icu-queue">Moved queued message to position 2 of 4</div>
            <div id="dyn-credits">Available AI credits: 500</div>
            <div id="dyn-agent">Agent: Gemini Flash. Change it in the model menu.</div>
            <div id="dyn-allow-plugin">Allow the Firecrawl plugin to read web pages?</div>
            <div id="dyn-del-ws">Are you sure you want to delete the workspace feature-x?</div>
            <div id="dyn-del-hook">Are you sure you want to delete the hook "pre-commit"?</div>
            <div id="dyn-added">Added "Obsidian". Please continue.</div>
            <div id="dyn-adding">Adding... Firecrawl</div>
            <div id="dyn-back">Back to Obsidian</div>
            <div id="stat-back">Back to Customizations</div>
            <div id="stat-hooks">Hooks run local commands automatically during agent lifecycle events with access to conversation context.</div>
            <div id="stat-ws-agent">Workspace Agent</div>
            <div id="stat-payg">Pay-as-you-go enabled.</div>
            <div id="mp-cad">3D mechanical &amp; electrical CAD, PCB layout, FEA, CFD, thermal, and circuit simulation with an interactive 3D STEP/STL/GLB viewer. Build parametric parts and assemblies, run real physics solvers, and automate DFM checks.</div>
            <div id="mp-gcloud">Build, deploy, and manage Google Cloud with gcloud CLI safety, IAM/ADC authentication, project onboarding, and grounded docs. Includes Developer Knowledge MCP and on-demand skills for Cloud Run, GKE, BigQuery, Gemini platform, and more.</div>
        </body></html>`);
        t.after(() => dom.window.close());

        const win = dom.window;
        win.eval(loadRuntime({ traditional }));
        const doc = win.document;
        for (let i = 0; i < 20 && doc.getElementById('ctx-free').textContent === 'Free'; i++) {
            await settle();
        }

        assert.equal(doc.getElementById('ctx-pct').textContent, '已用 42%');
        assert.equal(doc.getElementById('ctx-tokens').textContent, '已用 12.4k / 共 128k Token');
        assert.equal(doc.getElementById('ctx-free').textContent, '可用');
        assert.equal(doc.getElementById('dyn-back').textContent, '返回 Obsidian');

        if (!traditional) {
            assert.ok(doc.getElementById('iframe-err1').textContent.includes('不支持跨源框架：跨站子框架（f2）'));
            assert.ok(doc.getElementById('iframe-err2').textContent.includes('不支持跨源框架：位于（120, 240）的原始 click'));
            assert.equal(doc.getElementById('icu-items').textContent, '5 项');
            assert.equal(doc.getElementById('icu-selected').textContent, '已选择 3 项');
            assert.equal(doc.getElementById('icu-tools-on').textContent, '4 个工具已启用');
            assert.equal(doc.getElementById('icu-tools-off').textContent, '1 个工具已排除');
            assert.equal(doc.getElementById('icu-rem').textContent, '再显示 10 项（还剩 25 项）');
            assert.equal(doc.getElementById('icu-stop').textContent, '停止所选的 2 项');
            assert.equal(doc.getElementById('icu-queue').textContent, '已将排队消息移至第 2 / 4 位');
            assert.equal(doc.getElementById('dyn-credits').textContent, '可用 AI 额度：500');
            assert.equal(doc.getElementById('dyn-agent').textContent, '智能体：Gemini Flash。请在模型菜单中更改。');
            assert.equal(doc.getElementById('dyn-allow-plugin').textContent, '要允许 Firecrawl 插件 read web pages 吗？');
            assert.equal(doc.getElementById('dyn-del-ws').textContent, '您确定要删除工作区 feature-x 吗？');
            assert.equal(doc.getElementById('dyn-del-hook').textContent, '确定要删除 Hook“pre-commit”吗？');
            assert.equal(doc.getElementById('dyn-added').textContent, '已添加“Obsidian”，请继续。');
            assert.equal(doc.getElementById('dyn-adding').textContent, '正在添加 Firecrawl');
            assert.equal(doc.getElementById('stat-back').textContent, '返回自定义');
            assert.ok(doc.getElementById('stat-hooks').textContent.includes('Hook 会在智能体生命周期事件期间自动运行本地命令'));
            assert.equal(doc.getElementById('stat-ws-agent').textContent, '工作区智能体');
            assert.equal(doc.getElementById('stat-payg').textContent, '已启用按量付费。');
            assert.ok(doc.getElementById('mp-cad').textContent.includes('面向 3D 机电 CAD'));
            assert.ok(doc.getElementById('mp-gcloud').textContent.includes('借助 gcloud CLI 安全防护'));
        } else {
            assert.ok(doc.getElementById('iframe-err1').textContent.includes('不支援跨來源影格：跨網站子影格（f2）'));
            assert.ok(doc.getElementById('iframe-err2').textContent.includes('不支援跨來源影格：位於（120, 240）的原始 click'));
            assert.equal(doc.getElementById('icu-items').textContent, '5 個項目');
            assert.equal(doc.getElementById('icu-selected').textContent, '已選取 3 個項目');
            assert.equal(doc.getElementById('icu-tools-on').textContent, '4 個工具已啟用');
            assert.equal(doc.getElementById('icu-tools-off').textContent, '1 個工具已排除');
            assert.equal(doc.getElementById('icu-rem').textContent, '再顯示 10 項（尚餘 25 項）');
            assert.equal(doc.getElementById('icu-stop').textContent, '停止所選的 2 項');
            assert.equal(doc.getElementById('icu-queue').textContent, '已將佇列訊息移至第 2 / 4 位');
            assert.equal(doc.getElementById('dyn-credits').textContent, '可用 AI 點數：500');
            assert.equal(doc.getElementById('dyn-agent').textContent, '代理：Gemini Flash。請在模型選單中變更。');
            assert.equal(doc.getElementById('dyn-allow-plugin').textContent, '要允許 Firecrawl 外掛程式 read web pages 嗎？');
            assert.equal(doc.getElementById('dyn-del-ws').textContent, '您確定要刪除工作區 feature-x 嗎？');
            assert.equal(doc.getElementById('dyn-del-hook').textContent, '確定要刪除 Hook「pre-commit」嗎？');
            assert.equal(doc.getElementById('dyn-added').textContent, '已新增「Obsidian」，請繼續。');
            assert.equal(doc.getElementById('dyn-adding').textContent, '正在新增 Firecrawl');
            assert.equal(doc.getElementById('stat-back').textContent, '返回自訂');
            assert.ok(doc.getElementById('stat-hooks').textContent.includes('Hook 會在代理生命週期事件期間自動執行本機指令'));
            assert.equal(doc.getElementById('stat-ws-agent').textContent, '工作區代理');
            assert.equal(doc.getElementById('stat-payg').textContent, '已啟用隨用隨付。');
            assert.ok(doc.getElementById('mp-cad').textContent.includes('支援 3D 機電 CAD'));
            assert.ok(doc.getElementById('mp-gcloud').textContent.includes('透過 gcloud CLI 安全防護'));
        }
    }
});

test('Settings control card mounts on merged General page (with subtitle and space-y-6 body) across SC, TC, and native zh-CN/zh-TW', async (t) => {
    const cases = [
        { heading: 'General', traditional: false, nativeLang: '' },
        { heading: '常规', traditional: false, nativeLang: 'zh-CN' },
        { heading: '一般', traditional: true, nativeLang: 'zh-TW' },
    ];
    for (const { heading, traditional, nativeLang } of cases) {
        const dom = createDom(`<!doctype html><html lang="${nativeLang || 'en'}"><body>
            <div class="p-6 flex flex-col gap-4 w-full max-w-2xl mx-auto">
                <div class="flex flex-col gap-2 w-full mb-2 bg-transparent">
                    <div class="flex justify-between items-start gap-4 w-full bg-transparent pr-8 lg:pr-0">
                        <div class="flex-1 flex flex-col gap-1 min-w-0 bg-transparent">
                            <h2 id="settings-h2" class="text-2xl m-0 font-medium truncate text-foreground flex-1">${heading}</h2>
                            <div class="text-muted-foreground bg-transparent">Configure your interface layout, chat input, application behavior, and workspace defaults.</div>
                        </div>
                    </div>
                </div>
                <div id="settings-body" class="space-y-6">
                    <div id="general-interface-layout"><div class="agy-card">Layout</div></div>
                </div>
            </div>
        </body></html>`);
        t.after(() => dom.window.close());

        const win = dom.window;
        if (nativeLang) {
            win.chrome = { i18n: { getUILanguage: () => nativeLang } };
        }
        win.require = (id) => {
            if (id !== 'electron') throw new Error('unexpected require');
            return {
                ipcRenderer: {
                    on() {},
                    invoke: async (ch) => ch === 'ag-cn:get-state'
                        ? {
                            runningVersion: '2.42.0_001',
                            repoVersion: '2.42.0_001',
                            stagedVersion: null,
                            locale: traditional ? 'zh-TW' : 'zh-CN',
                            brandTitle: 'english',
                            updatePolicy: 'manual',
                            updateChannel: 'auto',
                            safeMode: false,
                            repoRoot: 'E:\\qqx\\antigravity2-cn',
                            installDir: 'C:\\Antigravity',
                            platform: 'win32',
                            canAutoRestartApply: true,
                            transportSummary: 'direct'
                        }
                        : { ok: true }
                }
            };
        };
        win.eval(loadRuntime({ traditional }));
        const doc = win.document;
        for (let i = 0; i < 30 && !doc.getElementById('ag-cn-settings-card'); i++) {
            await settle();
        }

        const card = doc.getElementById('ag-cn-settings-card');
        assert.ok(card, `Expected ag-cn-settings-card to mount on General page (${heading})`);
        assert.equal(card.parentElement, doc.getElementById('settings-body'));
        if (nativeLang) {
            assert.ok(card.textContent.includes(nativeLang), `Expected native locale notice (${nativeLang})`);
        }

        // Switching to a different settings tab must unmount the card cleanly
        doc.getElementById('settings-h2').textContent = 'Account';
        for (let i = 0; i < 20 && doc.getElementById('ag-cn-settings-card'); i++) {
            await settle();
        }
        assert.equal(doc.getElementById('ag-cn-settings-card'), null, 'Expected card to unmount on non-General tab');
    }
});

test('Translates Remote Control, Custom MCP, Computer Use, Voice Dictation, and token pricing rules in SC and TC', async (t) => {
    for (const traditional of [false, true]) {
        const dom = createDom(`<!doctype html><body>
            <nav><span id="nav-pref">Preferences</span><span id="nav-recents">Recents</span></nav>
            <div>
                <div><span id="lang-label">Language</span></div>
                <span id="lang-desc">Display language for the application interface</span>
            </div>
            <button id="btn-unpair">Unpair</button>
            <div id="stat-subtitle">Configure your interface layout, chat input, application behavior, and workspace defaults.</div>
            <div id="stat-mcp">Add custom MCP server</div>
            <div id="stat-fork">Fork in New Sandbox</div>
            <div id="dyn-bundle">Adds 2 plugins · Removes 1 plugin</div>
            <div id="dyn-price-in">Input: $1.25 / 1M tokens</div>
            <div id="dyn-price-cache">Cache: $0.30 / 1M tokens</div>
            <div id="dyn-tot">Tot: 12k/128k (9%)</div>
            <div id="dyn-turn">Turn: 3k/128k</div>
            <div id="dyn-cu-think">Using computer · Chrome · Thinking (4s)...</div>
            <div id="dyn-cu-sec">Using computer (12s)</div>
            <div id="dyn-confirm">Confirm action in Slack</div>
            <div id="dyn-hdr">Header 2 name</div>
            <div id="dyn-voice">Your network blocked voice dictation. Ask your admin to allow HTTP/2 to speech.googleapis.com and exempt it from TLS inspection.</div>
            <div id="dyn-zoom">Zoom 125%, reset to fit</div>
        </body></html>`);
        t.after(() => dom.window.close());

        const win = dom.window;
        win.eval(loadRuntime({ traditional }));
        const doc = win.document;
        for (let i = 0; i < 20 && doc.getElementById('stat-mcp').textContent === 'Add custom MCP server'; i++) {
            await settle();
        }

        if (!traditional) {
            assert.equal(doc.getElementById('nav-pref').textContent, '首选项');
            assert.equal(doc.getElementById('nav-recents').textContent, '最近');
            assert.equal(doc.getElementById('lang-label').textContent, '语言');
            assert.equal(doc.getElementById('lang-desc').textContent, '应用程序界面的显示语言');
            assert.equal(doc.getElementById('btn-unpair').textContent, '取消配对');
            assert.equal(doc.getElementById('stat-subtitle').textContent, '配置界面布局、对话输入、应用行为和工作区默认设置。');
            assert.equal(doc.getElementById('stat-mcp').textContent, '添加自定义 MCP 服务器');
            assert.equal(doc.getElementById('stat-fork').textContent, '在新沙箱中分叉');
            assert.equal(doc.getElementById('dyn-bundle').textContent, '新增 2 plugins · 移除 1 plugin');
            assert.equal(doc.getElementById('dyn-price-in').textContent, '输入：$1.25 / 1M Token');
            assert.equal(doc.getElementById('dyn-price-cache').textContent, '缓存：$0.30 / 1M Token');
            assert.equal(doc.getElementById('dyn-tot').textContent, '总计：12k/128k (9%)');
            assert.equal(doc.getElementById('dyn-turn').textContent, '本轮：3k/128k');
            assert.equal(doc.getElementById('dyn-cu-think').textContent, '正在使用电脑 · Chrome · 思考中 (4s)...');
            assert.equal(doc.getElementById('dyn-cu-sec').textContent, '正在使用电脑 (12s)');
            assert.equal(doc.getElementById('dyn-confirm').textContent, '在 Slack 中确认操作');
            assert.equal(doc.getElementById('dyn-hdr').textContent, '请求头 2 名称');
            assert.ok(doc.getElementById('dyn-voice').textContent.includes('允许到 speech.googleapis.com 的 HTTP/2 连接'));
            assert.equal(doc.getElementById('dyn-zoom').textContent, '缩放 125%，重置为适应窗口');
        } else {
            assert.equal(doc.getElementById('nav-pref').textContent, '偏好設定');
            assert.equal(doc.getElementById('nav-recents').textContent, '最近項目');
            assert.equal(doc.getElementById('lang-label').textContent, '語言');
            assert.equal(doc.getElementById('lang-desc').textContent, '應用程式介面的顯示語言');
            assert.equal(doc.getElementById('btn-unpair').textContent, '取消配對');
            assert.equal(doc.getElementById('stat-subtitle').textContent, '設定介面版面配置、對話輸入、應用程式行為與工作區預設值。');
            assert.equal(doc.getElementById('stat-mcp').textContent, '新增自訂 MCP 伺服器');
            assert.equal(doc.getElementById('stat-fork').textContent, '在新沙箱中分叉');
            assert.equal(doc.getElementById('dyn-price-in').textContent, '輸入：$1.25 / 1M Token');
            assert.equal(doc.getElementById('dyn-price-cache').textContent, '快取：$0.30 / 1M Token');
            assert.equal(doc.getElementById('dyn-tot').textContent, '總計：12k/128k (9%)');
            assert.equal(doc.getElementById('dyn-turn').textContent, '本輪：3k/128k');
            assert.equal(doc.getElementById('dyn-cu-think').textContent, '正在使用電腦 · Chrome · 思考中 (4s)...');
            assert.equal(doc.getElementById('dyn-cu-sec').textContent, '正在使用電腦 (12s)');
            assert.equal(doc.getElementById('dyn-confirm').textContent, '在 Slack 中確認動作');
            assert.equal(doc.getElementById('dyn-hdr').textContent, '標頭 2 名稱');
            assert.ok(doc.getElementById('dyn-voice').textContent.includes('允許連線至 speech.googleapis.com 的 HTTP/2'));
            assert.equal(doc.getElementById('dyn-zoom').textContent, '縮放 125%，重設為符合視窗大小');
        }
    }
});

test('Translates PR #80 marketplace plugins, additional UI strings, and ordered ICU plural rules in SC and TC', async (t) => {
    for (const traditional of [false, true]) {
        const dom = createDom(`<!doctype html><body>
            <p id="mp-framer">Design, update, and publish websites with Framer</p>
            <p id="mp-alize">Search, read and cite official legislation, case law and regulatory texts from the European Union, Luxembourg, Belgium, Spain and France.</p>
            <span id="ui-subagent">• Aggregate cost across all subagents</span>
            <span id="ui-press-enter">Press Enter to send, Shift+Enter for a new line.</span>
            <span id="dyn-updated-plugins">Updated 3 plugins; 1 paused to review changes</span>
            <span id="dyn-updated-failed">Updated 2 of 3, 1 failed: foo</span>
            <span id="dyn-bundle-install">Add bundle installs 3 plugins; the ones you already have stay as they are.</span>
            <span id="dyn-setup-plugins">Setup required to finish updating 3 plugins</span>
            <span id="dyn-lines">+5 more lines</span>
            <span id="dyn-conflicts">2 Conflicts</span>
            <span id="dyn-invites">4 invites</span>
            <span id="dyn-tokens-pct">1,000 / 2,000 tokens (50%)</span>
            <span id="dyn-diff">+4 added · 2 removed</span>
            <span id="dyn-remote">2 remote devices connected to this computer.</span>
        </body></html>`);
        t.after(() => dom.window.close());

        const win = dom.window;
        win.eval(loadRuntime({ traditional }));
        const doc = win.document;
        for (let i = 0; i < 20 && doc.getElementById('mp-framer').textContent === 'Design, update, and publish websites with Framer'; i++) {
            await settle();
        }

        assert.equal(doc.getElementById('dyn-tokens-pct').textContent, '1,000 / 2,000 Token (50%)');
        assert.equal(doc.getElementById('dyn-diff').textContent, '新增 4 · 移除 2');
        if (!traditional) {
            assert.equal(doc.getElementById('mp-framer').textContent, '使用 Framer 设计、更新并发布网站');
            assert.ok(doc.getElementById('mp-alize').textContent.includes('检索、阅读并引用来自欧盟'));
            assert.equal(doc.getElementById('ui-subagent').textContent, '• 所有子代理的累计成本');
            assert.equal(doc.getElementById('ui-press-enter').textContent, '按 Enter 发送，按 Shift+Enter 换行。');
            assert.equal(doc.getElementById('dyn-updated-plugins').textContent, '已更新 3 个插件；1 个已暂停以审查变更');
            assert.equal(doc.getElementById('dyn-updated-failed').textContent, '已更新 2 / 3 个，1 个失败：foo');
            assert.equal(doc.getElementById('dyn-bundle-install').textContent, '添加套件将安装 3 个插件；已有插件保持不变。');
            assert.equal(doc.getElementById('dyn-setup-plugins').textContent, '完成更新 3 个插件前需要完成设置');
            assert.equal(doc.getElementById('dyn-lines').textContent, '还有 5 行');
            assert.equal(doc.getElementById('dyn-conflicts').textContent, '2 个冲突');
            assert.equal(doc.getElementById('dyn-invites').textContent, '4 条邀请');
            assert.equal(doc.getElementById('dyn-remote').textContent, '已有 2 台远程设备连接到此计算机。');
        } else {
            assert.equal(doc.getElementById('mp-framer').textContent, '使用 Framer 設計、更新並發布網站');
            assert.ok(doc.getElementById('mp-alize').textContent.includes('檢索、閱讀並引用來自歐盟'));
            assert.equal(doc.getElementById('ui-subagent').textContent, '• 所有子代理的累計成本');
            assert.equal(doc.getElementById('ui-press-enter').textContent, '按 Enter 傳送，按 Shift+Enter 換行。');
            assert.equal(doc.getElementById('dyn-updated-plugins').textContent, '已更新 3 個外掛程式；1 個已暫停以檢閱變更');
            assert.equal(doc.getElementById('dyn-updated-failed').textContent, '已更新 2 / 3 個，1 個失敗：foo');
            assert.equal(doc.getElementById('dyn-bundle-install').textContent, '新增套件將安裝 3 個外掛程式；既有外掛程式維持不變。');
            assert.equal(doc.getElementById('dyn-setup-plugins').textContent, '完成更新 3 個外掛程式前需要完成設定');
            assert.equal(doc.getElementById('dyn-lines').textContent, '還有 5 行');
            assert.equal(doc.getElementById('dyn-conflicts').textContent, '2 項衝突');
            assert.equal(doc.getElementById('dyn-invites').textContent, '4 則邀請');
            assert.equal(doc.getElementById('dyn-remote').textContent, '已有 2 台遠端裝置連線至此電腦。');
        }
    }
});

test('Translates marketplaces, remote permissions, badge colors, split-JSX deletes, and quota overage rules in SC and TC', async (t) => {
    const html = [
        '<div id="main">',
        '  <div data-testid="auto-locale-butter-bar"><span>Display language was automatically set to Chinese based on your system settings.</span><button id="butter-revert">Revert</button></div>',
        '  <div id="appearance-notification-badge-color" data-testid="sidebar-notification-badge-color-setting-row">',
        '    <span>Notification badge</span>',
        '    <span id="badge-red">Red</span><span id="badge-amber">Amber</span><span id="badge-subtle">Subtle</span>',
        '  </div>',
        '  <div role="listbox"><div role="option" id="lb-accent">Accent</div><div role="option" id="lb-amber">Amber</div><div role="option" id="lb-subtle">Subtle</div></div>',
        '  <nav><span id="nav-devices">Devices</span><span id="nav-memory">Memory</span></nav>',
        '  <section id="memory"><h2 id="mem-h2">Memory</h2><span id="mem-summary">Summary</span><span id="mem-prefs">Preferences</span></section>',
        '  <div><h1 id="mp-h1">Marketplaces</h1><div><span>Added by you</span><span id="mp-synced">Synced</span></div></div>',
        '  <div data-tooltip-id="tip"><span id="tag-policy">Policy</span></div>',
        '  <button id="btn-auth">Authorize</button>',
        '  <p id="mp-point">Point at a <code>marketplace.json</code> on any HTTPS server, or at a git remote that contains one.</p>',
        '  <span id="billing-split">Billing is not enabled for your organization. Please ask your administrator to review billing in the Gemini Admin Console at <a href="https://gemini.admin.google.com/billing">https://gemini.admin.google.com/billing</a>.</span>',
        '  <span id="auto-managed">This workspace is managed by the <strong>nightly</strong> automation and can only be deleted by deleting that automation.</span>',
        '  <span id="perm-del-ws">Permanently delete <strong>this workspace</strong> including <strong>2 active conversations</strong>.</span>',
        '  <span id="perm-del-proj">Permanently delete <strong>my-app</strong>.</span>',
        '  <div id="credits-split">Keep track of your current AI Credits in the <button>Usage Tab</button>.</div>',
        '  <span id="dyn-agent-note">Agent note (unverified): check port</span>',
        '  <span id="dyn-allowed-host">Allowed host "*.example.com" must be an exact DNS hostname (for example, api.example.com).</span>',
        '  <span id="dyn-wildcard-host">Wildcard host "*.example.com" is not supported. Enter exact DNS hostnames (for example, api.example.com).</span>',
        '  <span id="dyn-audio-alt">Audio: "clip.mp3"</span>',
        '  <span id="dyn-auth-in">Authorize in GitHub</span>',
        '  <span id="dyn-cloud-as">Available to your cloud conversations as Work-PC</span>',
        '  <span id="dyn-chg-perm">Change permissions on Work-PC</span>',
        '  <span id="dyn-load-perm">Loading Work-PC permissions...</span>',
        '  <span id="dyn-mach-perm">Work-PC Permissions</span>',
        '  <span id="dyn-cnt-sessions">Chat sessions (5)</span>',
        '  <span id="dyn-cnt-tools">Tools &amp; setup (8)</span>',
        '  <span id="dyn-bring-over">Choose what to bring over from Cursor. Your existing setup won\'t be affected.</span>',
        '  <span id="dyn-import-from">Import from Cursor</span>',
        '  <span id="dyn-click-audio">Click to load audio from cdn.example.com</span>',
        '  <span id="dyn-loaded-video">Loaded video from cdn.example.com</span>',
        '  <span id="dyn-mp-err">Could not add marketplace: timeout</span>',
        '  <span id="dyn-detected">Detected setup that can be added to Antigravity</span>',
        '  <span id="dyn-mp-lbl">Marketplace: Official</span>',
        '  <span id="dyn-new-ws">New Cloud Workspace</span>',
        '  <span id="dyn-run-fail">Run of "daily-sync" failed.</span>',
        '  <span id="dyn-sel-ws">Select workspace, current: repo (Cloud)</span>',
        '  <span id="dyn-subagent">Subagent: explorer</span>',
        '  <span id="dyn-synced-t">Synced 5m ago</span>',
        '  <span id="dyn-custom-lang">Up to 100 characters (for example, Dutch (Nederlands) or concise Formal Japanese).</span>',
        '  <span id="dyn-5hr-payg">You have hit your 5-hour limit, it will refresh in 2 hours. Contact your administrator for pay-as-you-go overages.</span>',
        '  <span id="dyn-wk-payg">You have hit your weekly limit, it refreshes in 3 days. Contact your administrator for pay-as-you-go overages.</span>',
        '  <span id="dyn-daily-ref">Your daily limit refreshes in 4 hours.</span>',
        '  <span id="stat-archive">Archive Cloud Conversation</span>',
        '  <span id="stat-resp-lang">Response Language</span>',
        '  <span id="stat-extra-high">Extra High</span>',
        '</div>',
        '<div id="iso">',
        '  <span id="iso-revert">Revert</span>',
        '  <span id="iso-amber">Amber</span>',
        '  <span id="iso-memory">Memory</span>',
        '  <span id="iso-policy">Policy</span>',
        '  <span id="iso-alt">Alt</span>',
        '  <span id="iso-esc">Esc</span>',
        '</div>'
    ].join('\n');

    for (const traditional of [false, true]) {
        const dom = createDom(`<!doctype html><html><body>${html}</body></html>`);
        t.after(() => dom.window.close());
        const win = dom.window;
        win.eval(loadRuntime({ traditional }));
        await settle();
        const doc = win.document;

        // Untranslated isolation & keyboard keys
        assert.equal(doc.getElementById('iso-revert').textContent, 'Revert');
        assert.equal(doc.getElementById('iso-amber').textContent, 'Amber');
        assert.equal(doc.getElementById('iso-memory').textContent, 'Memory');
        assert.equal(doc.getElementById('iso-policy').textContent, 'Policy');
        assert.equal(doc.getElementById('iso-alt').textContent, 'Alt');
        assert.equal(doc.getElementById('iso-esc').textContent, 'Esc');

        if (!traditional) {
            assert.equal(doc.getElementById('butter-revert').textContent, '还原');
            assert.equal(doc.getElementById('badge-red').textContent, '红色');
            assert.equal(doc.getElementById('badge-amber').textContent, '琥珀色');
            assert.equal(doc.getElementById('badge-subtle').textContent, '柔和');
            assert.equal(doc.getElementById('lb-amber').textContent, '琥珀色');
            assert.equal(doc.getElementById('lb-subtle').textContent, '柔和');
            assert.equal(doc.getElementById('nav-devices').textContent, '设备');
            assert.equal(doc.getElementById('nav-memory').textContent, '记忆');
            assert.equal(doc.getElementById('mem-h2').textContent, '记忆');
            assert.equal(doc.getElementById('mem-summary').textContent, '摘要');
            assert.equal(doc.getElementById('mem-prefs').textContent, '偏好设置');
            assert.equal(doc.getElementById('mp-h1').textContent, '市场');
            assert.equal(doc.getElementById('mp-synced').textContent, '已同步');
            assert.equal(doc.getElementById('tag-policy').textContent, '策略');
            assert.equal(doc.getElementById('btn-auth').textContent, '授权');
            assert.equal(doc.getElementById('mp-point').textContent, '指向任何 HTTPS 服务器上的 marketplace.json，或指向包含该文件的 Git 远程仓库。');
            assert.equal(doc.getElementById('billing-split').textContent, '您的组织尚未启用计费功能。请联系管理员前往 Gemini 管理控制台查看计费设置：https://gemini.admin.google.com/billing。');
            assert.equal(doc.getElementById('auto-managed').textContent, '此工作区由 nightly 自动化任务管理，只能通过删除该自动化任务来一并删除。');
            assert.equal(doc.getElementById('perm-del-ws').textContent, '永久删除此工作区（包含 2 个活跃会话）。');
            assert.equal(doc.getElementById('perm-del-proj').textContent, '永久删除my-app。');
            assert.equal(doc.getElementById('credits-split').textContent, '您可以在此查看当前的 AI 额度：用量选项卡。');
            assert.equal(doc.getElementById('dyn-agent-note').textContent, '智能体备注（未验证）：check port');
            assert.equal(doc.getElementById('dyn-audio-alt').textContent, '音频：“clip.mp3”');
            assert.equal(doc.getElementById('dyn-auth-in').textContent, '在 GitHub 中授权');
            assert.equal(doc.getElementById('dyn-cloud-as').textContent, '在您的云端会话中显示为 Work-PC');
            assert.equal(doc.getElementById('dyn-chg-perm').textContent, '更改 Work-PC 的权限');
            assert.equal(doc.getElementById('dyn-load-perm').textContent, '正在加载 Work-PC 权限...');
            assert.equal(doc.getElementById('dyn-mach-perm').textContent, 'Work-PC 权限');
            assert.equal(doc.getElementById('dyn-cnt-sessions').textContent, '聊天会话 (5)');
            assert.equal(doc.getElementById('dyn-cnt-tools').textContent, '工具与设置 (8)');
            assert.equal(doc.getElementById('dyn-import-from').textContent, '从 Cursor 导入');
            assert.equal(doc.getElementById('dyn-click-audio').textContent, '点击以从 cdn.example.com 加载音频');
            assert.equal(doc.getElementById('dyn-loaded-video').textContent, '已从 cdn.example.com 加载视频');
            assert.equal(doc.getElementById('dyn-mp-err').textContent, '无法添加市场：timeout');
            assert.equal(doc.getElementById('dyn-detected').textContent, '检测到可添加到 Antigravity 的设置');
            assert.equal(doc.getElementById('dyn-mp-lbl').textContent, '市场：Official');
            assert.equal(doc.getElementById('dyn-new-ws').textContent, '新建云端工作区');
            assert.equal(doc.getElementById('dyn-run-fail').textContent, '“daily-sync”运行失败。');
            assert.equal(doc.getElementById('dyn-sel-ws').textContent, '选择工作区，当前：repo (Cloud)');
            assert.equal(doc.getElementById('dyn-subagent').textContent, '子代理：explorer');
            assert.equal(doc.getElementById('dyn-synced-t').textContent, '已同步 5m ago');
            assert.equal(doc.getElementById('dyn-custom-lang').textContent, '最多 100 个字符（例如：Dutch (Nederlands) 或“简洁正式日语”）。');
            assert.equal(doc.getElementById('dyn-5hr-payg').textContent, '您已达到 5 小时限制，将于 2 小时 后刷新。请联系您的管理员获取按需超额用量。');
            assert.equal(doc.getElementById('dyn-wk-payg').textContent, '您已达到每周额度限制，将于 3 天 后刷新。请联系您的管理员获取按需超额用量。');
            assert.equal(doc.getElementById('dyn-daily-ref').textContent, '您的每日限额将于 4 小时 后刷新。');
            assert.equal(doc.getElementById('stat-archive').textContent, '归档云端会话');
            assert.equal(doc.getElementById('stat-resp-lang').textContent, '回复语言');
            assert.equal(doc.getElementById('stat-extra-high').textContent, 'Extra High');
        } else {
            assert.equal(doc.getElementById('butter-revert').textContent, '還原');
            assert.equal(doc.getElementById('badge-red').textContent, '紅色');
            assert.equal(doc.getElementById('badge-amber').textContent, '琥珀色');
            assert.equal(doc.getElementById('badge-subtle').textContent, '柔和');
            assert.equal(doc.getElementById('nav-devices').textContent, '裝置');
            assert.equal(doc.getElementById('nav-memory').textContent, '記憶');
            assert.equal(doc.getElementById('mem-h2').textContent, '記憶');
            assert.equal(doc.getElementById('mem-summary').textContent, '摘要');
            assert.equal(doc.getElementById('mem-prefs').textContent, '偏好設定');
            assert.equal(doc.getElementById('mp-h1').textContent, '市集');
            assert.equal(doc.getElementById('mp-synced').textContent, '已同步');
            assert.equal(doc.getElementById('tag-policy').textContent, '原則');
            assert.equal(doc.getElementById('btn-auth').textContent, '授權');
            assert.equal(doc.getElementById('mp-point').textContent, '指向任何 HTTPS 伺服器上的 marketplace.json，或指向包含此檔案的 Git 遠端存放庫。');
            assert.equal(doc.getElementById('billing-split').textContent, '您的組織尚未啟用計費功能。請聯絡管理員前往 Gemini 管理主控台檢視計費設定：https://gemini.admin.google.com/billing。');
            assert.equal(doc.getElementById('auto-managed').textContent, '此工作區由 nightly 自動化工作管理，只能透過刪除該自動化工作來一併刪除。');
            assert.equal(doc.getElementById('perm-del-ws').textContent, '永久刪除此工作區（包含 2 個活躍對話）。');
            assert.equal(doc.getElementById('perm-del-proj').textContent, '永久刪除my-app。');
            assert.equal(doc.getElementById('credits-split').textContent, '您可以在此檢視目前的 AI 點數：用量分頁。');
            assert.equal(doc.getElementById('dyn-agent-note').textContent, '代理備註（未驗證）：check port');
            assert.equal(doc.getElementById('dyn-audio-alt').textContent, '音訊：「clip.mp3」');
            assert.equal(doc.getElementById('dyn-auth-in').textContent, '在 GitHub 中授權');
            assert.equal(doc.getElementById('dyn-cloud-as').textContent, '在您的雲端對話中顯示為 Work-PC');
            assert.equal(doc.getElementById('dyn-chg-perm').textContent, '變更 Work-PC 的權限');
            assert.equal(doc.getElementById('dyn-load-perm').textContent, '正在載入 Work-PC 權限...');
            assert.equal(doc.getElementById('dyn-mach-perm').textContent, 'Work-PC 權限');
            assert.equal(doc.getElementById('dyn-cnt-sessions').textContent, '聊天對話 (5)');
            assert.equal(doc.getElementById('dyn-cnt-tools').textContent, '工具與設定 (8)');
            assert.equal(doc.getElementById('dyn-import-from').textContent, '從 Cursor 匯入');
            assert.equal(doc.getElementById('dyn-click-audio').textContent, '按一下以從 cdn.example.com 載入音訊');
            assert.equal(doc.getElementById('dyn-loaded-video').textContent, '已從 cdn.example.com 載入影片');
            assert.equal(doc.getElementById('dyn-mp-err').textContent, '無法新增市集：timeout');
            assert.equal(doc.getElementById('dyn-detected').textContent, '偵測到可新增至 Antigravity 的設定');
            assert.equal(doc.getElementById('dyn-mp-lbl').textContent, '市集：Official');
            assert.equal(doc.getElementById('dyn-new-ws').textContent, '新增 雲端 工作區');
            assert.equal(doc.getElementById('dyn-run-fail').textContent, '「daily-sync」執行失敗。');
            assert.equal(doc.getElementById('dyn-sel-ws').textContent, '選擇工作區，目前：repo (Cloud)');
            assert.equal(doc.getElementById('dyn-subagent').textContent, '子代理：explorer');
            assert.equal(doc.getElementById('dyn-synced-t').textContent, '已同步 5m ago');
            assert.equal(doc.getElementById('dyn-custom-lang').textContent, '最多 100 個字元（例如：Dutch (Nederlands) 或「簡潔正式日語」）。');
            assert.equal(doc.getElementById('dyn-5hr-payg').textContent, '您已達到 5 小時限制，將於 2 小時 後重設。請聯絡您的管理員取得隨用隨付超額用量。');
            assert.equal(doc.getElementById('dyn-wk-payg').textContent, '您已達到每週額度限制，將於 3 天 後重設。請聯絡您的管理員取得隨用隨付超額用量。');
            assert.equal(doc.getElementById('dyn-daily-ref').textContent, '您的每日配額將於 4 小時 後重設。');
            assert.equal(doc.getElementById('stat-archive').textContent, '封存雲端對話');
            assert.equal(doc.getElementById('stat-resp-lang').textContent, '回覆語言');
            assert.equal(doc.getElementById('stat-extra-high').textContent, 'Extra High');
        }
    }
});
