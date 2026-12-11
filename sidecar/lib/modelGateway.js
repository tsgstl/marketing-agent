/**
 * 模型网关：统一 OpenAI 兼容协议。
 * 默认 BOLI 系列 = 本机 Ollama（11434 代理 / 11436 真后端），可加 DeepSeek / 自定义。
 */
const store = require('./store');
const gpu = require('./gpu');

const DEFAULT_MODELS = [
  {
    id: 'model_boli_64k',
    provider: 'boli',
    name: 'BOLI Qwen3.5 9B 64K',
    model: 'qwen3.5:9b-64k',
    baseUrl: 'http://127.0.0.1:11434/v1',
    apiKey: '',
    group: 'BOLI 系列',
    contextLength: 65536,
    capabilities: ['chat', 'plan'],
    enabled: true,
    isDefault: true
  },
  {
    id: 'model_boli_embed',
    provider: 'boli',
    name: 'BOLI Nomic Embed',
    model: 'nomic-embed-text',
    baseUrl: 'http://127.0.0.1:11434',
    apiKey: '',
    group: 'BOLI 系列',
    contextLength: 8192,
    capabilities: ['embedding'],
    enabled: true,
    isDefault: false
  },
  {
    id: 'model_deepseek',
    provider: 'deepseek',
    name: 'DeepSeek Chat',
    model: 'deepseek-chat',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    group: 'DeepSeek',
    contextLength: 65536,
    capabilities: ['chat', 'plan'],
    enabled: false,
    isDefault: false
  }
];

function ensure() {
  if (!store.read('models', null)) store.write('models', DEFAULT_MODELS);
}

function list(mask = true) {
  ensure();
  const models = store.read('models', []);
  if (!mask) return models;
  return models.map((m) => ({
    ...m,
    apiKey: m.apiKey ? `已配置（${m.apiKey.slice(0, 3)}***${m.apiKey.slice(-2)}）` : '',
    hasKey: Boolean(m.apiKey)
  }));
}

function get(id) {
  ensure();
  return store.read('models', []).find((m) => m.id === id) || null;
}

function defaultChat() {
  ensure();
  const models = store.read('models', []);
  return (
    models.find((m) => m.isDefault && m.enabled && m.capabilities.includes('chat')) ||
    models.find((m) => m.enabled && m.capabilities.includes('chat')) ||
    null
  );
}

function defaultEmbedding() {
  ensure();
  const models = store.read('models', []);
  return models.find((m) => m.enabled && m.capabilities.includes('embedding')) || null;
}

async function save(input) {
  ensure();
  const models = store.read('models', []);
  const idx = models.findIndex((m) => m.id === input.id);

  // 传空字符串表示"不改 key"，传 __CLEAR__ 表示清空
  let apiKey = input.apiKey;
  if (apiKey === undefined || apiKey === null || apiKey === '') {
    apiKey = idx >= 0 ? models[idx].apiKey : '';
  } else if (apiKey === '__CLEAR__') {
    apiKey = '';
  }

  const record = {
    id: input.id || store.uid('model'),
    provider: input.provider || 'custom',
    name: input.name || '未命名模型',
    model: input.model || '',
    baseUrl: (input.baseUrl || '').replace(/\/+$/, ''),
    apiKey,
    group: input.group || '自定义模型',
    contextLength: Number(input.contextLength) || 32768,
    capabilities: Array.isArray(input.capabilities)
      ? input.capabilities
      : ['chat'],
    enabled: input.enabled !== false,
    isDefault: Boolean(input.isDefault)
  };

  if (record.isDefault) models.forEach((m) => (m.isDefault = false));

  if (idx >= 0) models[idx] = record;
  else models.push(record);

  await store.write('models', models);
  store.log('model', { event: 'save', id: record.id, provider: record.provider });
  return record;
}

async function remove(id) {
  ensure();
  const models = store.read('models', []).filter((m) => m.id !== id);
  await store.write('models', models);
  store.log('model', { event: 'remove', id });
}

/** 统一 chat 调用（本地模型走 GPU 互斥锁，避免与 ComfyUI 抢显存） */
async function chat({ modelId, messages, temperature = 0.7, maxTokens = 2048, signal }) {
  const m = modelId ? get(modelId) : defaultChat();
  if (!m) throw new Error('没有可用的对话模型，请先在「模型管理」中启用一个');

  const run = () => chatOnce(m, { messages, temperature, maxTokens, signal });
  return isLocal(m) ? gpu.withGpu('llm', run) : run();
}

function isLocal(m) {
  return m.provider === 'boli' || /127\.0\.0\.1|localhost|192\.168\./.test(m.baseUrl || '');
}

async function chatOnce(m, { messages, temperature, maxTokens, signal }) {
  const url = `${m.baseUrl}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (m.apiKey) headers.Authorization = `Bearer ${m.apiKey}`;

  const started = Date.now();
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: m.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false
    }),
    signal
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`模型 ${m.name} 返回 ${resp.status}：${text.slice(0, 300)}`);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content ?? '';

  store.log('model-call', {
    modelId: m.id,
    model: m.model,
    latencyMs: Date.now() - started,
    promptChars: JSON.stringify(messages).length,
    outputChars: content.length,
    usage: data?.usage || null
  });

  return { content, usage: data?.usage || null, model: m.model };
}

/** 文本向量：Ollama 用 /api/embeddings，OpenAI 兼容用 /v1/embeddings */
async function embed(texts) {
  const m = defaultEmbedding();
  if (!m) throw new Error('没有启用的 embedding 模型');

  const out = [];
  for (const t of texts) {
    if (m.baseUrl.endsWith('/v1')) {
      const resp = await fetch(`${m.baseUrl}/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(m.apiKey ? { Authorization: `Bearer ${m.apiKey}` } : {})
        },
        body: JSON.stringify({ model: m.model, input: t })
      });
      if (!resp.ok) throw new Error(`embedding 返回 ${resp.status}`);
      const d = await resp.json();
      out.push(d.data?.[0]?.embedding || []);
    } else {
      const resp = await fetch(`${m.baseUrl}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: m.model, prompt: t })
      });
      if (!resp.ok) throw new Error(`embedding 返回 ${resp.status}`);
      const d = await resp.json();
      out.push(d.embedding || []);
    }
  }
  return out;
}

module.exports = {
  ensure,
  list,
  get,
  save,
  remove,
  chat,
  embed,
  defaultChat,
  defaultEmbedding
};
