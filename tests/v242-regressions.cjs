'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDom, loadRuntime } = require('./helpers/runtime-loader.cjs');

async function render(t, html, options = {}) {
    const dom = createDom(`<!doctype html><html><body>${html}</body></html>`);
    t.after(() => dom.window.close());
    dom.window.eval(loadRuntime(options));
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
    await new Promise(resolve => setTimeout(resolve, 25));
    return dom.window.document;
}

test('v2.42.0 UI strings, marketplace descriptions, and ICU plural dynamic rules translate in SC and TC', async t => {
    const html = [
        '<span id="pairing">10-digit pairing code</span>',
        '<p id="best-of-n-rc">Best of N is not supported on Remote Control conversations.</p>',
        '<p id="voice-limit">Daily voice dictation limit reached. Try again later.</p>',
        '<span id="display-lang">Display language for the application interface</span>',
        '<span id="browser-unavail">Browser Use unavailable</span>',
        '<p id="mp-framer">Design, update, and publish websites with Framer</p>',
        '<p id="mp-alize">Search, read and cite official legislation, case law and regulatory texts from the European Union, Luxembourg, Belgium, Spain and France.</p>',
        '<span id="dyn-lines">+5 more lines</span>',
        '<span id="dyn-conflicts">2 Conflicts</span>',
        '<span id="dyn-invites">4 invites</span>',
        '<span id="dyn-plugins">3 plugins</span>',
        '<span id="dyn-files">12 files changed</span>',
        '<span id="dyn-tokens-pct">1,000 / 2,000 tokens (50%)</span>',
        '<span id="dyn-tokens-of">500 of 1,000 tokens</span>',
        '<span id="dyn-diff">+4 added · 2 removed</span>'
    ].join('\n');

    const docSc = await render(t, html);
    assert.equal(docSc.querySelector('#pairing').textContent, '10 位配对码');
    assert.equal(docSc.querySelector('#best-of-n-rc').textContent, '远程控制会话不支持 Best of N 模式。');
    assert.equal(docSc.querySelector('#voice-limit').textContent, '已达到每日语音听写上限。请稍后重试。');
    assert.equal(docSc.querySelector('#display-lang').textContent, '应用程序界面的显示语言');
    assert.equal(docSc.querySelector('#browser-unavail').textContent, '浏览器操作不可用');
    assert.equal(docSc.querySelector('#mp-framer').textContent, '使用 Framer 设计、更新并发布网站');
    assert.equal(docSc.querySelector('#mp-alize').textContent, '检索、阅读并引用来自欧盟、卢森堡、比利时、西班牙与法国的官方法规、判例法及监管文本。');
    assert.equal(docSc.querySelector('#dyn-lines').textContent, '还有 5 行');
    assert.equal(docSc.querySelector('#dyn-conflicts').textContent, '2 个冲突');
    assert.equal(docSc.querySelector('#dyn-invites').textContent, '4 条邀请');
    assert.equal(docSc.querySelector('#dyn-plugins').textContent, '3 个插件');
    assert.equal(docSc.querySelector('#dyn-files').textContent, '12 个文件已更改');
    assert.equal(docSc.querySelector('#dyn-tokens-pct').textContent, '1,000 / 2,000 Token (50%)');
    assert.equal(docSc.querySelector('#dyn-tokens-of').textContent, '已用 500 / 共 1,000 Token');
    assert.equal(docSc.querySelector('#dyn-diff').textContent, '新增 4 · 移除 2');

    const docTw = await render(t, html, { traditional: true });
    assert.equal(docTw.querySelector('#pairing').textContent, '10 位數配對碼');
    assert.equal(docTw.querySelector('#best-of-n-rc').textContent, '遠端控制對話不支援 Best of N 模式。');
    assert.equal(docTw.querySelector('#voice-limit').textContent, '已達每日語音聽寫上限，請稍後再試。');
    assert.equal(docTw.querySelector('#display-lang').textContent, '應用程式介面的顯示語言');
    assert.equal(docTw.querySelector('#browser-unavail').textContent, '瀏覽器操作無法使用');
    assert.equal(docTw.querySelector('#mp-framer').textContent, '使用 Framer 設計、更新並發布網站');
    assert.equal(docTw.querySelector('#mp-alize').textContent, '檢索、閱讀並引用來自歐盟、盧森堡、比利時、西班牙與法國的官方法規、判例法與監管文本。');
    assert.equal(docTw.querySelector('#dyn-lines').textContent, '還有 5 行');
    assert.equal(docTw.querySelector('#dyn-conflicts').textContent, '2 項衝突');
    assert.equal(docTw.querySelector('#dyn-invites').textContent, '4 則邀請');
    assert.equal(docTw.querySelector('#dyn-plugins').textContent, '3 個外掛程式');
    assert.equal(docTw.querySelector('#dyn-files').textContent, '12 個檔案已變更');
    assert.equal(docTw.querySelector('#dyn-tokens-pct').textContent, '1,000 / 2,000 Token (50%)');
    assert.equal(docTw.querySelector('#dyn-tokens-of').textContent, '已用 500 / 共 1,000 Token');
    assert.equal(docTw.querySelector('#dyn-diff').textContent, '新增 4 · 移除 2');
});
