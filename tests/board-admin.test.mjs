import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/script.js', import.meta.url), 'utf8');
const actions = source.slice(source.indexOf('  function hideMessage('), source.indexOf('  function boardCopyDefault('));
const admin = source.slice(source.indexOf('  function initAdmin()'), source.indexOf('  function apiFetch(', source.indexOf('  function initAdmin()')));

function setup(token, failure) {
  const listeners = {};
  const requests = [];
  const notices = [];
  let opened = false;
  const element = { addEventListener(type, fn) { listeners[type] = fn; } };
  const modal = { ...element, removeAttribute() { opened = true; }, setAttribute() {} };
  const context = vm.createContext({
    adminToken: token, atob, Date, Promise,
    document: { getElementById(id) { return id === 'adminModal' ? modal : id === 'adminOpen' ? element : id === 'msgList' ? element : null; } },
    updateAdminUI() {}, syncModalLock() {}, t: key => key,
    showToast: text => notices.push(text), renderBoard: async () => {},
    apiFetch: async (path, options) => { requests.push({ path, options }); if (failure) throw failure; }
  });
  vm.runInContext(actions + admin + '\ninitAdmin();', context);
  return { listeners, requests, notices, isOpen: () => opened };
}

function click(client, action) {
  const button = { disabled: false, getAttribute(name) { return name === 'data-id' ? 'message-id' : action; } };
  client.listeners.click({ target: { closest: () => button } });
  return new Promise(resolve => setTimeout(resolve, 0));
}

test('hide and pin send distinct requests and report the correct failure', async () => {
  const hide = setup('invalid-token', new Error('failure'));
  await click(hide, 'hide');
  assert.equal(hide.requests[0].path, 'rpc/admin_hide_message');
  assert.equal(hide.requests[0].options.body.p_message_id, 'message-id');
  assert.deepEqual(hide.notices, ['hideError']);
  const pin = setup('invalid-token', new Error('failure'));
  await click(pin, 'pin');
  assert.equal(pin.requests[0].path, 'rpc/admin_pin_message');
  assert.equal(pin.requests[0].options.body.p_message_id, 'message-id');
  assert.deepEqual(pin.notices, ['pinError']);
});

test('expired sessions prompt for sign in without sending a mutation', async () => {
  const token = 'x.' + Buffer.from(JSON.stringify({ exp: 1 })).toString('base64url') + '.x';
  const client = setup(token);
  await click(client, 'pin');
  assert.equal(client.requests.length, 0);
  assert.deepEqual(client.notices, ['adminSessionExpired']);
  assert.equal(client.isOpen(), true);
});

test('server authentication failure prompts for sign in', async () => {
  const client = setup('invalid-token', Object.assign(new Error('expired'), { status: 401 }));
  await click(client, 'hide');
  assert.deepEqual(client.notices, ['adminSessionExpired']);
  assert.equal(client.isOpen(), true);
});

test('restore uses the administrator restore operation', async () => {
  const client = setup('invalid-token');
  await click(client, 'restore');
  assert.equal(client.requests[0].path, 'rpc/admin_restore_message');
  assert.equal(client.requests[0].options.body.p_message_id, 'message-id');
});
