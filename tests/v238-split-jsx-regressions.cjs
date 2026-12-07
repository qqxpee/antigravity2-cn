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
