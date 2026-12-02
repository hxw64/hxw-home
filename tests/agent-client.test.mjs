import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/script.js', import.meta.url), 'utf8');
const start = source.indexOf('  var agentQA = {');
const end = source.indexOf('  function submitFeedback(', start);
assert.ok(start >= 0 && end > start, 'Digital twin entry point must exist');
const agentSource = source.slice(start, end);

function createClient(responses, { lang = 'zh', aboutText1, refreshedProfiles = [] } = {}) {
  const requests = [];
  const profileReads = [];
  const elements = new Map();
  function element() {
    return {
      children: [], listeners: {}, value: '', disabled: false,
      classList: { add() {}, remove() {} },
      appendChild(child) { this.children.push(child); },
      addEventListener(type, listener) { this.listeners[type] = listener; },
      querySelector() { return elements.get('submit'); },
      querySelectorAll() { return []; }
    };
  }
  for (const id of ['chatLog', 'chatForm', 'chatInput', 'chatQuick', 'submit', 'agentContextStatus']) {
    elements.set(id, element());
  }
  elements.get('agentContextStatus').hidden = true;
  const strings = {
    aboutText1,
    agentHello: '你好', agentOffline: '暂时答不上来',
    agentOfflineFallback: '固定答复：', agentNoContext: '暂时记不住上文', agentLimit: '请稍后'
  };
  const context = vm.createContext({
    document: { getElementById: id => elements.get(id) || null, createElement: element },
    window: { setTimeout, clearTimeout, setInterval, clearInterval },
    reduceMotion: true,
    current: lang,
    AGENT_COOLDOWN_MS: 0,
    t: (key, answerLang) => answerLang === 'en' && key === 'agentOffline' && lang === 'zh' ? 'I cannot answer that right now' : strings[key] || key,
    loadAboutProfile: async () => {
      profileReads.push(requests.length);
      const refreshed = refreshedProfiles.shift();
      if (refreshed !== undefined && refreshed !== null) { strings.aboutText1 = refreshed; }
    },
    escapeHtml: value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
    showToast() {},
    edgeFetch: async (name, body) => {
      requests.push({ name, body: JSON.parse(JSON.stringify(body)) });
      const response = responses.shift();
      if (response instanceof Error) { throw response; }
      return response;
    }
  });
  vm.runInContext(agentSource + '\ninitAgent(null);', context);
  return {
    requests,
    profileReads,
    bubbles: () => elements.get('chatLog').children.map(item => item.children[0].textContent),
    lastBubble: () => elements.get('chatLog').children.at(-1).children[0],
    contextStatusHidden: () => elements.get('agentContextStatus').hidden,
    send: async text => {
      elements.get('chatInput').value = text;
      elements.get('chatForm').listeners.submit({ preventDefault() {} });
      await new Promise(resolve => setImmediate(resolve));
    }
  };
}

test('a known question uses AI first and the next question carries its context', async () => {
  const client = createClient([
    { answer: '贝贝是我的小狗。', context_supported: true },
    { answer: '她喜欢打滚。', context_supported: true }
  ]);
  await client.send('贝贝是谁？');
  await client.send('她喜欢做什么？');
  assert.equal(client.requests.length, 2);
  assert.equal(client.requests[0].body.question, '贝贝是谁？');
  assert.deepEqual(client.requests[0].body.history, []);
  assert.deepEqual(client.requests[1].body.history, [{ question: '贝贝是谁？', answer: '贝贝是我的小狗。' }]);
  assert.equal(client.bubbles().at(-1), '她喜欢打滚。');
  assert.equal(client.contextStatusHidden(), true);
});

test('an older service is not treated as having conversation memory', async () => {
  const client = createClient([{ answer: '贝贝是我的小狗。' }, { answer: '我不知道。' }]);
  await client.send('贝贝是谁？');
  await client.send('她喜欢做什么？');
  assert.equal(client.contextStatusHidden(), false);
  assert.ok(!client.bubbles().includes('暂时记不住上文'));
  assert.deepEqual(client.requests[1].body.history, []);
});

test('the status disappears once the service supports conversation memory', async () => {
  const client = createClient([{ answer: '你好。' }, { answer: '你好呀。', context_supported: true }]);
  await client.send('你好');
  assert.equal(client.contextStatusHidden(), false);
  await client.send('你好呀');
  assert.equal(client.contextStatusHidden(), true);
});

test('an unavailable AI service uses a clearly labelled local answer', async () => {
  const client = createClient([new Error('offline')]);
  await client.send('贝贝是谁？');
  assert.equal(client.requests.length, 1);
  assert.match(client.bubbles().at(-1), /^固定答复：贝贝是我家的小狗/);
});

test('a server fallback is labelled and the notice is not added to conversation history', async () => {
  const client = createClient([
    { answer: '我参与了主页项目。', fallback: true, context_supported: true },
    { answer: '我负责页面开发。', context_supported: true }
  ]);
  await client.send('你做过什么项目？');
  assert.equal(client.bubbles().at(-1), '固定答复：我参与了主页项目。');
  await client.send('你负责什么？');
  assert.equal(client.requests[1].body.history[0].answer, '我参与了主页项目。');
});

test('offline project questions do not trigger unrelated local answers', async () => {
  const client = createClient([new Error('offline'), new Error('offline'), new Error('offline')]);
  for (const question of ['给我介绍一下你的耳周脑电海报', '你的耳周脑电音乐推荐项目做过实验吗？', '介绍一下你的项目']) {
    await client.send(question);
    assert.equal(client.bubbles().at(-1), '暂时答不上来', question);
  }
});

test('offline identity and education answers use the homepage introduction in either language', async () => {
  const cases = [
    { lang: 'zh', aboutText1: '主页中文简介', questions: ['你是谁', '你学什么'] },
    { lang: 'en', aboutText1: 'Homepage introduction in English', questions: ['Who are you?', 'What do you study?'] }
  ];
  for (const { lang, aboutText1, questions } of cases) {
    const refreshed = aboutText1 + ' · updated';
    const client = createClient(questions.map(() => new Error('offline')), {
      lang, aboutText1, refreshedProfiles: [refreshed, null]
    });
    for (const question of questions) {
      await client.send(question);
      assert.equal(client.bubbles().at(-1), '固定答复：' + refreshed, question);
      assert.equal(client.requests.at(-1).body.lang, lang);
    }
    assert.deepEqual(client.profileReads, [1, 2]);
  }
});

test('the client includes the material revision with the next turn', async () => {
  const revision = 'a'.repeat(64);
  const client = createClient([
    { answer: '手机端导航太挤。', context_supported: true, context_revision: revision },
    { answer: '后来改成了菜单。', context_supported: true, context_revision: revision }
  ]);
  await client.send('遇到什么问题？');
  await client.send('怎么解决的？');
  assert.deepEqual(client.requests[1].body.history, [
    { question: '遇到什么问题？', answer: '手机端导航太挤。', revision }
  ]);
});

test('structured answers render lists and emphasis without interpreting HTML', async () => {
  const client = createClient([{
    answer: '遇到了这些问题：\n\n- **手机导航**：做成菜单\n- 留言板：优化布局\n\n<script>alert(1)</script>',
    context_supported: true
  }]);
  await client.send('有哪些问题？');
  assert.equal(client.lastBubble().innerHTML,
    '<p>遇到了这些问题：</p><ul><li><strong>手机导航</strong>：做成菜单</li><li>留言板：优化布局</li></ul><p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
});


test('an English question uses English fallback in the Chinese interface', async () => {
  const client = createClient([new Error('offline')], { lang: 'zh' });
  await client.send('Can you disclose your private home address?');
  assert.equal(client.bubbles().at(-1), 'I cannot answer that right now');
});
