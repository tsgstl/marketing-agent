/**
 * GPU 互斥调度。
 *
 * 实测结论：12GB 显存无法同时驻留 Z-Image（约 7GB）与 qwen3.5:9b-64k（6.85GB）。
 * 两者共存时显存 11.9/12GB，GPU 100% 但全在换页，LLM 首字要几分钟甚至不返回。
 *
 * 所以任何"先 LLM 出提示词，再 ComfyUI 出图"的链路，必须先卸 LLM 再出图。
 * 本模块提供：
 *   - 全局串行锁，避免两个 GPU 重活同时跑
 *   - releaseOllama()：把 Ollama 已加载模型 keep_alive=0 卸掉，立刻腾出显存
 *   - withGpu(owner, fn)：互斥执行 + 自动释放对侧
 */
const store = require('./store');

let chain = Promise.resolve();
let currentOwner = null;
let lastOwner = null;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 串行执行，任何时刻只有一个 GPU 任务 */
function lock(fn) {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => {},
    () => {}
  );
  return run;
}

async function gpuSnapshot() {
  try {
    const net = require('net');
    return await new Promise((resolve) => {
      const s = net.connect({ host: '127.0.0.1', port: 8188 });
      s.setTimeout(1500);
      s.on('connect', () => {
        s.destroy();
        resolve(true);
      });
      s.on('timeout', () => {
        s.destroy();
        resolve(false);
      });
      s.on('error', () => resolve(false));
    });
  } catch {
    return false;
  }
}

/** 列出当前 Ollama 真后端已加载的模型 */
async function ollamaLoaded() {
  const bases = new Set();
  const models = store.read('models', []);
  for (const m of models) {
    if (m.provider === 'boli' || /127\.0\.0\.1:114\d\d/.test(m.baseUrl || '')) {
      // 只有 chat 类才吃显存，embedding 很小，不动它
      if (m.capabilities && m.capabilities.includes('chat')) bases.add(m.baseUrl);
    }
  }
  if (!bases.size) bases.add('http://127.0.0.1:11434/v1');

  const loaded = [];
  for (const base of bases) {
    const root = base.replace(/\/v1\/?$/, '');
    try {
      const r = await fetch(`${root}/api/ps`, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) continue;
      const d = await r.json();
      for (const m of d.models || []) loaded.push({ base: root, name: m.name, sizeVram: m.size_vram });
    } catch {
      /* 该后端不可达 */
    }
  }
  return loaded;
}

/**
 * 卸载所有已加载的 Ollama 对话模型，等显存真释放。
 * @returns {{unloaded:string[], freedMB:number}}
 */
async function releaseOllama(timeoutMs = 90000) {
  const loaded = await ollamaLoaded();
  if (!loaded.length) return { unloaded: [], freedMB: 0 };

  const freed = loaded.reduce((s, m) => s + (m.sizeVram || 0), 0);
  await Promise.all(
    loaded.map(async (m) => {
      try {
        await fetch(`${m.base}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: m.name, keep_alive: 0 }),
          signal: AbortSignal.timeout(30000)
        });
      } catch {
        /* 单个失败不影响其他 */
      }
    })
  );

  // 轮询确认真的卸掉了，别靠 sleep 猜
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const still = await ollamaLoaded();
    if (!still.length) break;
    await sleep(1200);
  }
  store.log('gpu', { event: 'release_ollama', models: loaded.map((m) => m.name), freedMB: Math.round(freed / 1024 / 1024) });
  return { unloaded: loaded.map((m) => m.name), freedMB: Math.round(freed / 1024 / 1024) };
}

/** 让 ComfyUI 卸载模型并清缓存 */
async function releaseComfy() {
  try {
    await fetch('http://127.0.0.1:8188/free', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unload_models: true, free_memory: true }),
      signal: AbortSignal.timeout(15000)
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** ComfyUI 报告的当前空闲显存（字节），离线返回 null */
async function comfyVramFree() {
  try {
    const r = await fetch('http://127.0.0.1:8188/system_stats', { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const d = await r.json();
    return (d.devices || [])[0]?.vram_free ?? null;
  } catch {
    return null;
  }
}

/**
 * 互斥执行一个 GPU 任务。
 * owner='comfy'：先卸 Ollama（Ollama 会一直保活占显存）
 * owner='llm'  ：ComfyUI 刚用过或显存不足时才卸 ComfyUI（它重载要 2 分钟，尽量别乱卸）
 */
function withGpu(owner, fn) {
  return lock(async () => {
    currentOwner = owner;
    try {
      if (owner === 'comfy') {
        const loaded = await ollamaLoaded();
        if (loaded.length) await releaseOllama();
      } else if (owner === 'llm') {
        const free = await comfyVramFree();
        const tight = free !== null && free < 3 * 1024 ** 3;
        if (lastOwner === 'comfy' || tight) await releaseComfy();
      }
      return await fn();
    } finally {
      currentOwner = null;
      lastOwner = owner;
    }
  });
}

function status() {
  return { owner: currentOwner, lastOwner, busy: currentOwner !== null };
}

module.exports = {
  lock,
  withGpu,
  releaseOllama,
  releaseComfy,
  ollamaLoaded,
  comfyVramFree,
  gpuSnapshot,
  status
};
