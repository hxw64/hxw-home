import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

const messageId = '51f5559b-3b5a-4efe-9d0b-5ccc4f201bbb';
const deviceA = '11111111-1111-4111-8111-111111111111';
const deviceB = '22222222-2222-4222-8222-222222222222';
const originalFetch = globalThis.fetch;
const likes = new Set();
const rateSubjects = [];
let historicalCount = 4;
let rateAllowed = true;
let handler;

globalThis.Deno = {
  env: { get: name => ({ SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'test-key', RATE_LIMIT_SALT: 'test-salt' })[name] },
  serve: fn => { handler = fn; }
};
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  if (url.endsWith('/consume_rate_limit')) {
    rateSubjects.push(body.p_subject_hash);
    return Response.json(rateAllowed);
  }
  if (url.endsWith('/toggle_message_like')) {
    const key = body.p_message_id + ':' + body.p_subject_hash;
    const liked = !likes.has(key);
    if (liked) { likes.add(key); } else { likes.delete(key); }
    return Response.json([{ liked, like_count: historicalCount + likes.size }]);
  }
  if (url.endsWith('/get_message_like_statuses')) {
    return Response.json(body.p_message_ids.map(id => ({
      message_id: id,
      liked: likes.has(id + ':' + body.p_subject_hash),
      like_count: historicalCount + likes.size
    })));
  }
  throw new Error('Unexpected RPC: ' + url);
};

await import('../supabase/functions/like-message/index.ts');

beforeEach(() => {
  likes.clear();
  rateSubjects.length = 0;
  historicalCount = 4;
  rateAllowed = true;
});
after(() => {
  globalThis.fetch = originalFetch;
  delete globalThis.Deno;
});

async function call(body, ip = '203.0.113.7') {
  const response = await handler(new Request('https://example.test/like-message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body)
  }));
  return { response, data: await response.json() };
}

test('two devices on one network can like and unlike independently', async () => {
  let result = await call({ action: 'toggle', message_id: messageId, device_id: deviceA });
  assert.equal(result.data.like_count, 5);
  assert.equal(result.data.identity_mode, 'device');

  result = await call({ action: 'toggle', message_id: messageId, device_id: deviceB });
  assert.equal(result.data.like_count, 6);
  assert.equal(rateSubjects[0], rateSubjects[1]);

  result = await call({ action: 'status', message_ids: [messageId], device_id: deviceA }, '198.51.100.9');
  assert.equal(result.data.statuses[0].liked, true);
  assert.equal(result.data.statuses[0].like_count, 6);

  result = await call({ action: 'toggle', message_id: messageId, device_id: deviceA });
  assert.equal(result.data.liked, false);
  assert.equal(result.data.like_count, 5);
  result = await call({ action: 'status', message_ids: [messageId], device_id: deviceB });
  assert.equal(result.data.statuses[0].liked, true);
  assert.equal(result.data.statuses[0].like_count, 5);
});

test('older clients still use the legacy identity', async () => {
  const result = await call({ action: 'toggle', message_id: messageId });
  assert.equal(result.data.identity_mode, 'legacy');
  assert.equal(result.data.like_count, 5);
  const status = await call({ action: 'status', message_ids: [messageId] });
  assert.equal(status.data.statuses[0].liked, true);
  const emptyStatus = await call({ action: 'status' });
  assert.deepEqual(emptyStatus.data.statuses, []);
});

test('invalid device IDs and status requests are rejected', async () => {
  const invalidDevice = await call({ action: 'toggle', message_id: messageId, device_id: 'invalid' });
  assert.equal(invalidDevice.response.status, 400);
  const invalidIds = await call({ action: 'status', message_ids: 'invalid', device_id: deviceA });
  assert.equal(invalidIds.response.status, 400);
  assert.equal(likes.size, 0);
});

test('rate limiting still prevents an update', async () => {
  rateAllowed = false;
  const result = await call({ action: 'toggle', message_id: messageId, device_id: deviceA });
  assert.equal(result.response.status, 429);
  assert.equal(result.response.headers.get('retry-after'), '60');
  assert.equal(likes.size, 0);
});
