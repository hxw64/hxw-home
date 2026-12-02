import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/script.js', import.meta.url), 'utf8');
const render = source.slice(source.indexOf('  function renderBoard()'), source.indexOf('  function showToast(', source.indexOf('  function renderBoard()')));
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
function setup() {
  function element() {
    return { children: [], hidden: false, classList: { add() {} }, setAttribute() {}, addEventListener() {},
      appendChild(child) { this.children.push(child); }, set textContent(value) { this._text = value; this.children = []; }, get textContent() { return this._text; } };
  }
  const elements = Object.fromEntries(['msgList', 'hiddenMsgList', 'hiddenMessagesStatus', 'hiddenMessagesToggle'].map(id => [id, element()]));
  const visibleRequests = [];
  const hiddenRequests = [];
  const context = vm.createContext({
    adminToken: 'admin', hiddenMessagesOpen: true, boardRenderVersion: 0,
    document: { getElementById: id => elements[id], createElement: element, createElementNS: element },
    loadMessages() { const d = deferred(); visibleRequests.push(d); return d.promise; },
    apiFetch() { const d = deferred(); hiddenRequests.push(d); return d.promise; },
    t: key => key, layoutBoard() {}, loadLikeStatuses: async () => {},
    Promise, String, Number, Date, isNaN, Array
  });
  vm.runInContext(render, context);
  return { context, elements, visibleRequests, hiddenRequests };
}

test('stale hidden requests cannot reopen or replace a collapsed list', async () => {
  const c = setup();
  const first = c.context.renderBoard();
  c.context.hiddenMessagesOpen = false;
  const second = c.context.renderBoard();
  c.visibleRequests[1].resolve([]);
  await second;
  c.visibleRequests[0].resolve([]);
  c.hiddenRequests[0].resolve(null);
  await first;
  assert.equal(c.elements.hiddenMsgList.hidden, true);
  assert.equal(c.elements.hiddenMessagesStatus.hidden, true);
  assert.equal(c.elements.hiddenMessagesToggle.textContent, 'showHiddenMessages');
});

test('hidden list failure does not erase the visible board or report an empty list', async () => {
  const c = setup();
  const run = c.context.renderBoard();
  c.visibleRequests[0].resolve([]);
  c.hiddenRequests[0].resolve(null);
  await run;
  assert.equal(c.elements.msgList.children[0].textContent, 'emptyMsg');
  assert.equal(c.elements.hiddenMessagesStatus.textContent, 'hiddenMessagesError');
  assert.equal(c.elements.hiddenMessagesStatus.hidden, false);
});
