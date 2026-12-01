const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createDom, loadRuntime } = require('./helpers/runtime-loader.cjs');

const settle = () => new Promise(resolve => setTimeout(resolve, 35));

function instrumentRuntime(code, hooks) {
    let out = code;
    for (const [anchor, replacement] of hooks) {
        if (anchor instanceof RegExp) {
            assert.ok(anchor.test(out), `Expected runtime anchor to match: ${anchor}`);
            out = out.replace(anchor, replacement);
        } else {
            assert.ok(out.includes(anchor), `Expected runtime anchor to exist: ${anchor}`);
            out = out.replace(anchor, replacement);
        }
    }
    return out;
}

class PerfMockNode {
    constructor(type, tag = '', value = '') {
        this.nodeType = type;
        this.tagName = tag;
        this.nodeValue = value;
        this.childNodes = [];
        this.parentElement = null;
        this.className = '';
        this._attrs = {};
        this.classList = { contains: (c) => this.className.split(/\s+/).includes(c) };
    }
    appendChild(ch) {
        ch.parentElement = this;
        this.childNodes.push(ch);
        return ch;
    }
    get childElementCount() {
        let count = 0;
        for (let i = 0; i < this.childNodes.length; i++) {
            if (this.childNodes[i].nodeType === 1) count++;
        }
        return count;
    }
    get children() {
        return this.childNodes.filter(c => c.nodeType === 1);
    }
    get firstChild() {
        return this.childNodes[0] || null;
    }
    get nextSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.childNodes.indexOf(this);
        return idx >= 0 ? (this.parentElement.childNodes[idx + 1] || null) : null;
    }
    get previousSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.childNodes.indexOf(this);
        return idx > 0 ? this.parentElement.childNodes[idx - 1] : null;
    }
    getAttribute(k) {
        return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null;
    }
    hasAttribute(k) {
        return Object.prototype.hasOwnProperty.call(this._attrs, k);
    }
    setAttribute(k, v) {
        this._attrs[k] = v;
    }
    _collectText() {
        if (this.nodeType === 3) return this.nodeValue || '';
        let s = '';
        for (let i = 0; i < this.childNodes.length; i++) {
            s += this.childNodes[i]._collectText();
        }
        return s;
    }
}

test('356-step long conversation (12,400+ nodes) has zero innerText reflow, zero full-tree textContent reads, and stays fast', () => {
    let innerTextReads = 0;
    let textContentReads = 0;
    let closestCalls = 0;

    class TrackedNode extends PerfMockNode {
        getRootNode() {
            return docEl;
        }
        matches(sel) {
            return sel.includes('planner-response-text') && this.getAttribute('data-testid') === 'planner-response-text';
        }
        closest(sel) {
            closestCalls++;
            let cur = this;
            while (cur) {
                if (sel.includes('planner-response-text') && cur.getAttribute('data-testid') === 'planner-response-text') return cur;
                cur = cur.parentElement;
            }
            return null;
        }
        get innerText() {
            innerTextReads++;
            return this._collectText();
        }
        get textContent() {
            textContentReads++;
            return this._collectText();
        }
    }

    const docEl = new TrackedNode(1, 'HTML');
    const body = docEl.appendChild(new TrackedNode(1, 'BODY'));
    const conv = body.appendChild(new TrackedNode(1, 'DIV')).appendChild(new TrackedNode(1, 'DIV'));
    conv.setAttribute('data-testid', 'conversation-view');

    const samplePills = [];
    const sampleMarkdown = [];
    let totalNodes = 4;

    for (let step = 0; step < 356; step++) {
        const stepBox = conv.appendChild(new TrackedNode(1, 'DIV'));
        const pillWrap = stepBox.appendChild(new TrackedNode(1, 'DIV'));
        const pill = pillWrap.appendChild(new TrackedNode(1, 'SPAN'));
        const pillText = pill.appendChild(new TrackedNode(3, '', step % 2 === 0 ? 'Explored' : 'Ran command'));
        if (step < 4) samplePills.push(pillText);

        const md = stepBox.appendChild(new TrackedNode(1, 'DIV'));
        md.setAttribute('data-testid', 'planner-response-text');
        totalNodes += 5;
        for (let p = 0; p < 10; p++) {
            const pEl = md.appendChild(new TrackedNode(1, 'P'));
            const sp = pEl.appendChild(new TrackedNode(1, 'SPAN'));
            const mdText = sp.appendChild(new TrackedNode(3, '', `Request log line ${step}:${p} Settings ` + 'x'.repeat(200)));
            if (step === 0 && p === 0) sampleMarkdown.push(mdText);
            totalNodes += 3;
        }
    }

    const code = instrumentRuntime(loadRuntime(), [[
        'function translateNode(node, ancestorChecked = false) {',
        'globalThis.__testTranslateNode = translateNode; function translateNode(node, ancestorChecked = false) {'
    ]]);

    const sb = {
        console,
        setTimeout: () => 0,
        clearTimeout: () => {},
        queueMicrotask: () => {},
        document: { readyState: 'loading', addEventListener() {}, body, documentElement: docEl, activeElement: null },
        window: { addEventListener() {} },
        Element: { prototype: {} },
        Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_FRAGMENT_NODE: 11 },
        MutationObserver: class { observe() {} },
    };
    sb.globalThis = sb;
    vm.runInNewContext(code, sb);

    const t0 = performance.now();
    sb.__testTranslateNode(body);
    const pass1Ms = performance.now() - t0;

    assert.equal(totalNodes, 12464);
    assert.equal(innerTextReads, 0, 'Pass 1 must never trigger innerText reflow');
    assert.equal(textContentReads, 0, 'Pass 1 must never trigger full-tree textContent concatenation');
    assert.ok(pass1Ms < 1000, `Pass 1 took too long: ${pass1Ms.toFixed(1)}ms`);
    assert.equal(samplePills[0].nodeValue, '已探索');
    assert.equal(samplePills[1].nodeValue, '已运行命令');
    assert.ok(sampleMarkdown[0].nodeValue.startsWith('Request log line 0:0 Settings '), 'AI response text must remain isolated');

    innerTextReads = 0;
    textContentReads = 0;
    closestCalls = 0;

    const t1 = performance.now();
    sb.__testTranslateNode(body);
    const pass2Ms = performance.now() - t1;

    assert.equal(innerTextReads, 0, 'Pass 2 must never trigger innerText reflow');
    assert.equal(textContentReads, 0, 'Pass 2 must never trigger full-tree textContent concatenation');
    assert.ok(closestCalls <= 10, `Pass 2 closest() calls should stay tiny on already-translated tree, got ${closestCalls}`);
    assert.ok(pass2Ms < 300, `Pass 2 took too long: ${pass2Ms.toFixed(1)}ms`);
});

test('bounded reader bails out on 200 empty shells and handles complex SVG pills and 60-space indented labels', async t => {
    const code = instrumentRuntime(loadRuntime(), [[
        'function readBoundedTextRaw(el, maxLen = 500, maxVisited = 48, maxDirectChildren = 16) {',
        'globalThis.__testReadBoundedTextRaw = readBoundedTextRaw; function readBoundedTextRaw(el, maxLen = 500, maxVisited = 48, maxDirectChildren = 16) {'
    ]]);

    const dom = createDom('<!doctype html><html><body></body></html>');
    t.after(() => dom.window.close());
    dom.window.eval(code);

    // 200 个嵌套空壳容器（单层内嵌一层以绕过 direct child 截断，测试节点预算早退）
    const emptyShellRoot = new PerfMockNode(1, 'DIV');
    const shellInner = emptyShellRoot.appendChild(new PerfMockNode(1, 'DIV'));
    const visitedEmptyShells = new Set();
    for (let i = 0; i < 200; i++) {
        const emptyDiv = new PerfMockNode(1, 'DIV');
        Object.defineProperty(emptyDiv, 'childNodes', {
            get() {
                visitedEmptyShells.add(i);
                return [];
            },
        });
        shellInner.appendChild(emptyDiv);
    }
    const res = dom.window.__testReadBoundedTextRaw(emptyShellRoot, 500, 32, 16);
    assert.equal(res, null, '200-shell container must hit budget and return null');
    assert.ok(visitedEmptyShells.size <= 32, `Expected <= 32 visited empty shells, got ${visitedEmptyShells.size}`);

    // 带 <title> 与 30 个 <path> 的复杂 SVG 按钮 + 带 60 个前导空格的文本节点
    const doc = dom.window.document;
    const btn = doc.createElement('button');
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const title = doc.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = 'Settings';
    svg.appendChild(title);
    for (let i = 0; i < 30; i++) {
        svg.appendChild(doc.createElementNS('http://www.w3.org/2000/svg', 'path'));
    }
    const labelSpan = doc.createElement('span');
    labelSpan.textContent = 'Explored';
    btn.appendChild(svg);
    btn.appendChild(labelSpan);

    const indented = doc.createElement('span');
    indented.textContent = ' '.repeat(60) + 'Ran command';

    doc.body.appendChild(btn);
    doc.body.appendChild(indented);
    await settle();

    assert.equal(labelSpan.textContent, '已探索');
    assert.equal(dom.window.__testReadBoundedTextRaw(btn, 500, 32, 16), 'Explored'.replace('Explored', '已探索'), 'readBoundedTextRaw must skip SVG subtree');
    assert.equal(indented.textContent.trim(), '已运行命令');
});

test('MutationObserver prunes nested descendants and updates only the mutated attributes', async t => {
    const code = instrumentRuntime(loadRuntime(), [
        [
            /for \(const n of nodes\) \{\r?\n\s*translateNode\(n\);/,
            'globalThis.__testFlushedNodes = (globalThis.__testFlushedNodes || 0) + nodes.length;\n        for (const n of nodes) {\n            translateNode(n);'
        ],
        [
            'try { translateElementAttributes(n, false, attrSet); } catch (e) {}',
            'globalThis.__testAttrBatches = (globalThis.__testAttrBatches || []); globalThis.__testAttrBatches.push(Array.from(attrSet)); try { translateElementAttributes(n, false, attrSet); } catch (e) {}'
        ],
    ]);

    const dom = createDom('<!doctype html><html><body><div id="host"></div><button id="btn" title="Settings" aria-label="Knowledge">OK</button></body></html>');
    t.after(() => dom.window.close());
    dom.window.eval(code);
    await settle();

    const doc = dom.window.document;
    dom.window.__testFlushedNodes = 0;
    dom.window.__testAttrBatches = [];

    // 同一微任务内先挂载父卡片，再往父卡片内部追加多层子节点：祖先剪枝应收敛为 1 次顶层 translateNode
    const card = doc.createElement('div');
    const inner = doc.createElement('div');
    const leaf = doc.createElement('span');
    leaf.textContent = 'Settings';
    doc.getElementById('host').appendChild(card);
    card.appendChild(inner);
    inner.appendChild(leaf);
    await settle();

    assert.equal(leaf.textContent, '设置');
    assert.equal(dom.window.__testFlushedNodes, 1, 'Ancestor pruning must collapse nested addedNodes to the top-most ancestor');

    // 仅修改 title 属性：pendingAttrNodes 仅处理 title，不重扫未改动的 aria-label
    dom.window.__testAttrBatches = [];
    const btn = doc.getElementById('btn');
    btn.setAttribute('title', 'Extensions');
    await settle();

    assert.equal(btn.getAttribute('title'), '扩展');
    assert.deepEqual(Array.from(dom.window.__testAttrBatches, b => Array.from(b)), [['title']]);
});

test('translateExactOrDynamic short-circuits non-Latin text and keeps EXACT_DYNAMIC_CACHE bounded to 8000 entries', t => {
    const code = instrumentRuntime(loadRuntime(), [[
        'function translateExactOrDynamic(t) {',
        'globalThis.__testTranslateExactOrDynamic = translateExactOrDynamic; globalThis.__testExactCache = EXACT_DYNAMIC_CACHE; function translateExactOrDynamic(t) {'
    ]]);

    const dom = createDom('<!doctype html><html><body></body></html>');
    t.after(() => dom.window.close());
    dom.window.eval(code);

    const fn = dom.window.__testTranslateExactOrDynamic;
    const cache = dom.window.__testExactCache;
    cache.clear();

    // 纯中文 / 纯数字直接短路，不写入缓存
    assert.equal(fn('设置'), null);
    assert.equal(fn('123456'), null);
    assert.equal(fn('··· — —'), null);
    assert.equal(cache.size, 0, 'Non-Latin strings must short-circuit before touching cache');

    // 动态规则命中写入缓存（含 task/tasks 通用动作短语）
    assert.equal(fn('Thought for 12s'), '已思考 12 秒');
    assert.equal(cache.get('Thought for 12s'), '已思考 12 秒');
    assert.equal(fn('Stop task?'), '停止任务吗？');
    assert.equal(fn('View tasks'), '查看任务');

    // 写入超过 8000 条唯一字符串时，缓存容量严格受限于 8000（FIFO 有界淘汰）
    for (let i = 0; i < 8250; i++) {
        fn(`Unmatched dynamic label ${i}`);
    }
    assert.equal(cache.size, 8000, 'EXACT_DYNAMIC_CACHE must stay bounded at 8000 entries');
    assert.equal(cache.has('Thought for 12s'), false, 'Oldest entries must be evicted once cap is exceeded');
});

test('generated SC and TC runtime bundles pass vm.Script syntax check with loaded dictionaries', () => {
    for (const traditional of [false, true]) {
        const out = loadRuntime({ traditional });
        assert.ok(out.length > 200 * 1024, `Expected ${traditional ? 'TC' : 'SC'} runtime bundle > 200KB, got ${(out.length / 1024).toFixed(1)}KB`);
        assert.doesNotThrow(() => new vm.Script(out, { filename: traditional ? 'runtime-tw.js' : 'runtime-sc.js' }));
    }
});

test('tests/ root directory contains no orphan test files outside npm test glob', () => {
    const entries = fs.readdirSync(__dirname, { withFileTypes: true });
    const orphans = entries
        .filter(ent => ent.isFile() && /\.(?:c|m)?js$/i.test(ent.name) && !ent.name.endsWith('-regressions.cjs'))
        .map(ent => ent.name);
    assert.deepEqual(orphans, [], `Unregistered orphan test files in tests/: ${orphans.join(', ')}`);
});
