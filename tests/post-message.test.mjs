import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

const originalFetch = globalThis.fetch;
const allowedColors = new Set(['coral', 'amber', 'mint', 'sky', 'lilac']);
let handler;
let writes = [];
let rejectWrite = false;
let rateAllowed = true;

globalThis.Deno = {
  env: { get: name => ({ SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'test-key', RATE_LIMIT_SALT: 'test-salt' })[name] },
  serve: fn => { handler = fn; }
};
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  if (url.endsWith('/consume_rate_limit')) { return Response.json(rateAllowed); }
  if (url.endsWith('/messages')) {
    writes.push(body);
    // Match the color constraint of the deployed messages table.
    if (rejectWrite || !allowedColors.has(body.color)) {
      return Response.json({ message: 'messages_color_check failed' }, { status: 400 });
    }
    return new Response(null, { status: 201 });
  }
  throw new Error('Unexpected request: ' + url);
};

await import('../supabase/functions/post-message/index.ts');

beforeEach(() => {
  writes = [];
  rejectWrite = false;
  rateAllowed = true;
});
after(() => {
  globalThis.fetch = originalFetch;
  delete globalThis.Deno;
});

async function post(payload) {
  const response = await handler(new Request('https://example.test/post-message', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify(payload)
  }));
  return { status: response.status, data: await response.json() };
}

test('every color, theme and sticker is saved together with the message', async () => {
  const colors = { coral: 'coral', cream: 'amber', ivory: 'mint', teal: 'sky', navy: 'lilac' };
  const themes = ['minimal', 'glow', 'letter', 'code'];
  const stickers = ['flower', 'star', 'cloud', 'paw', 'coffee', 'rocket', 'code', 'orange', 'heart'];
  for (const [color, storedColor] of Object.entries(colors)) {
    for (const theme of themes) {
      for (const sticker of stickers) {
        const result = await post({ nickname: 'Test', content: 'Hello', color, relation: 'friend', theme, sticker });
        assert.equal(result.status, 201, `${color}/${theme}/${sticker}`);
        assert.deepEqual(writes.at(-1), { nickname: 'Test', content: 'Hello', color: storedColor, relation: 'friend', theme, sticker });
      }
    }
  }
  assert.equal(writes.length, 180);
});

test('existing clients can submit legacy color names', async () => {
  for (const color of allowedColors) {
    const result = await post({ content: 'Hello', color, theme: 'letter', sticker: 'star' });
    assert.equal(result.status, 201);
    assert.equal(writes.at(-1).color, color);
    assert.equal(writes.at(-1).theme, 'letter');
    assert.equal(writes.at(-1).sticker, 'star');
  }
});

test('all relationship labels are saved with the chosen style', async () => {
  for (const relation of ['classmate', 'friend', 'family', 'teacher', 'other']) {
    const result = await post({ content: 'Hello', color: 'mint', relation, theme: 'glow', sticker: 'heart' });
    assert.equal(result.status, 201);
    assert.equal(writes.at(-1).relation, relation);
    assert.equal(writes.at(-1).theme, 'glow');
    assert.equal(writes.at(-1).sticker, 'heart');
  }
});

test('an unsuccessful database write returns an error without dropping personalization', async () => {
  rejectWrite = true;
  const result = await post({ content: 'Hello', color: 'teal', relation: 'friend', theme: 'code', sticker: 'rocket' });
  assert.equal(result.status, 502);
  assert.deepEqual(result.data, { error: 'database' });
  assert.deepEqual(writes, [{ nickname: '', content: 'Hello', color: 'sky', relation: 'friend', theme: 'code', sticker: 'rocket' }]);
});

test('rate-limited requests do not write messages', async () => {
  rateAllowed = false;
  const result = await post({ content: 'Hello', color: 'ivory', theme: 'glow', sticker: 'heart' });
  assert.equal(result.status, 429);
  assert.equal(writes.length, 0);
});
