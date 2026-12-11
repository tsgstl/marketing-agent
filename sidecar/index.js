/**
 * 智能营销智能体 — 本地服务网关
 * REST + WebSocket，桌面端与移动端共用。默认 3000 端口，仅监听可配置网卡。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const store = require('./lib/store');
const auth = require('./lib/auth');
const gw = require('./lib/modelGateway');
const kb = require('./lib/kb');
const queue = require('./lib/queue');
const planner = require('./lib/planner');
const generator = require('./lib/generator');
const exporter = require('./lib/export');
const comfy = require('./lib/comfy');
const gpu = require('./lib/gpu');
const ws = require('./lib/ws');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.MA_HOST || '0.0.0.0';
const MOBILE_PAGE = path.join(__dirname, 'mobile.html');

/* ------------------------------ 基础工具 ------------------------------ */

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS'
  });
  res.end(body);
}

function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8'));
}

/**
 * 选一个手机能连上的局域网 IP。
 * 优先 192.168.x > 10.x > 172.16-31.x，跳过虚拟网卡常见的 172.17-31 段与 WSL/Hyper-V。
 */
function lanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];

  for (const name of Object.keys(nets)) {
    const lower = name.toLowerCase();
    if (/vmware|virtualbox|vethernet|hyper-v|loopback|wsl|docker/.test(lower)) continue;

    for (const net of nets[name] || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      const ip = net.address;
      let score = 0;
      if (ip.startsWith('192.168.')) score = 100;
      else if (ip.startsWith('10.')) score = 80;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) score = 30;
      else score = 10;
      if (name.toLowerCase().startsWith('wi-fi') || name.toLowerCase().startsWith('wlan')) score += 15;
      if (name.toLowerCase().startsWith('以太网') || name.toLowerCase() === 'ethernet') score += 10;
      candidates.push({ ip, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.ip || '127.0.0.1';
}

/** 所有可用地址，方便用户在移动端页面手动选 */
function lanIpList() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        out.push({ iface: name, ip: net.address });
      }
    }
  }
  return out;
}

function isLoopback(req) {
  const ip = req.socket.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

/** 鉴权：本机放行，外部必须带 token（header 或 ?token=，后者供 <img> 用） */
function requireAuth(req, res, url) {
  if (isLoopback(req)) return true;
  const header = req.headers.authorization || '';
  let token = header.replace(/^Bearer\s+/i, '') || '';
  if (!token && url) token = url.searchParams.get('token') || '';
  if (auth.verify(token)) return true;
  json(res, 401, { error: '未授权，请先扫码连接' });
  return false;
}

/* ------------------------------ 配置 ------------------------------ */

const DEFAULT_CONFIG = {
  concurrency: queue.MAX_CONCURRENT,
  maxRetry: queue.MAX_RETRY,
  storageDir: store.DIRS.root,
  host: HOST,
  port: PORT,
  camera: { enabled: true, deviceId: '' },
  permission: { mobileControl: true, mobileExport: true },
  ui: { theme: 'dark', hoverEffects: true }
};

function getConfig() {
  return { ...DEFAULT_CONFIG, ...store.read('config', {}) };
}

async function saveConfig(patch) {
  const next = { ...getConfig(), ...patch };
  await store.write('config', next);
  return next;
}

/* ------------------------------ 任务处理器 ------------------------------ */

function registerHandlers() {
  // 静态注册的生成类处理器
  for (const type of ['image', 'copywriting', 'poster', 'script', 'video', 'document']) {
    // 处理器按 taskId 动态绑定，见 submitGenerator
  }
}

function submitGenerator(type, payload, extra = {}) {
  return queue.submit({
    type,
    planId: payload.planId || null,
    title: payload.title || type,
    payload: { ...payload, type },
    handler: async (p, ctx) => {
      const result = await generator.generateTask(type, p, ctx);
      const saved = await generator.saveContent(p.taskId || '', result);
      return { contentId: saved.id, title: result.title, model: result.model };
    }
  });
}

function submitPlan(payload) {
  return queue.submit({
    type: 'plan',
    title: `生成计划：${String(payload.goal || '').slice(0, 24)}`,
    payload,
    handler: async (p, ctx) => {
      const plan = await planner.generate(p, ctx);
      const saved = await planner.savePlan(plan);
      return {
        planId: saved.id,
        title: saved.title,
        taskCount: planner.countTasks(saved)
      };
    }
  });
}

/* ------------------------------ 路由表 ------------------------------ */

const server = http.createServer(async (req, res) => {
  const { method } = req;
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS'
    });
    return res.end();
  }

  try {
    /* ---------- 公开 ---------- */
    if (p === '/health') {
      return json(res, 200, {
        ok: true,
        port: PORT,
        host: HOST,
        lan: lanIp(),
        addresses: lanIpList(),
        dataDir: store.DIRS.root,
        auth: isLoopback(req) ? 'local' : 'token'
      });
    }

    if (p === '/m' || p === '/m/') {
      const html = fs.readFileSync(MOBILE_PAGE, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }

    if (p === '/api/auth/qr' && method === 'POST') {
      return json(res, 200, auth.createQr(lanIp(), PORT));
    }

    if (p === '/api/auth/exchange' && method === 'POST') {
      const body = await readJson(req);
      const r = auth.exchange(body.code, body.device);
      if (!r) return json(res, 400, { error: '二维码已失效，请重新扫码' });
      return json(res, 200, r);
    }

    /* ---------- 以下需鉴权 ---------- */
    if (!requireAuth(req, res, url)) return;

    if (p === '/api/config' && method === 'GET') {
      return json(res, 200, { ...getConfig(), lan: lanIp() });
    }
    if (p === '/api/config' && method === 'POST') {
      const body = await readJson(req);
      return json(res, 200, await saveConfig(body));
    }

    /* ---- 模型管理 ---- */
    if (p === '/api/models' && method === 'GET') {
      return json(res, 200, { models: gw.list(true), groups: ['BOLI 系列', 'DeepSeek', '自定义模型'] });
    }
    if (p === '/api/models' && method === 'POST') {
      const body = await readJson(req);
      const saved = await gw.save(body);
      return json(res, 200, { ...saved, apiKey: saved.apiKey ? '已配置' : '' });
    }
    if (p.match(/^\/api\/models\/[^/]+$/) && method === 'DELETE') {
      const id = p.split('/').pop();
      await gw.remove(id);
      return json(res, 200, { ok: true });
    }
    if (p.match(/^\/api\/models\/[^/]+\/test$/) && method === 'POST') {
      const id = p.split('/')[3];
      const started = Date.now();
      try {
        const r = await gw.chat({
          modelId: id,
          messages: [{ role: 'user', content: '只回复两个字母：OK' }],
          maxTokens: 16,
          temperature: 0
        });
        return json(res, 200, {
          ok: true,
          latencyMs: Date.now() - started,
          reply: r.content.slice(0, 100)
        });
      } catch (e) {
        return json(res, 200, { ok: false, latencyMs: Date.now() - started, error: e.message });
      }
    }

    /* ---- 素材 / 知识库 ---- */
    if (p === '/api/assets' && method === 'GET') {
      const category = url.searchParams.get('category');
      let list = kb.assets();
      if (category) list = list.filter((a) => a.category === category);
      return json(res, 200, { assets: list, categories: kb.CATEGORIES });
    }

    if (p === '/api/assets/upload' && method === 'POST') {
      const name = url.searchParams.get('name') || `upload_${Date.now()}`;
      const category = url.searchParams.get('category') || 'other';
      const tags = (url.searchParams.get('tags') || '').split(',').filter(Boolean);
      const buf = await readBody(req);

      if (!buf.length) return json(res, 400, { error: '空文件' });

      const safe = name.replace(/[\\/:*?"<>|]/g, '_');
      const target = path.join(store.DIRS.assets, `${Date.now()}_${safe}`);
      fs.writeFileSync(target, buf);

      const record = await kb.ingest({
        filePath: target,
        name: safe,
        category,
        tags
      });
      return json(res, 200, record);
    }

    if (p.match(/^\/api\/assets\/[^/]+$/) && method === 'DELETE') {
      await kb.removeAsset(p.split('/').pop());
      return json(res, 200, { ok: true });
    }

    if (p === '/api/kb/search' && method === 'GET') {
      const q = url.searchParams.get('q') || '';
      const topK = Number(url.searchParams.get('topK') || 6);
      const hits = await kb.search(q, topK);
      return json(res, 200, { hits });
    }

    /* ---- 计划 ---- */
    if (p === '/api/plans' && method === 'GET') {
      const plans = store.read('plans', []).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      return json(res, 200, { plans });
    }
    if (p === '/api/plans/generate' && method === 'POST') {
      const body = await readJson(req);
      if (!body.goal) return json(res, 400, { error: '缺少营销目标 goal' });
      const task = submitPlan(body);
      return json(res, 200, { taskId: task.id, status: task.status });
    }
    if (p.match(/^\/api\/plans\/[^/]+$/) && method === 'GET') {
      const id = p.split('/').pop();
      const plan = store.read('plans', []).find((x) => x.id === id);
      if (!plan) return json(res, 404, { error: '计划不存在' });
      const tasks = queue.list({ planId: id });
      return json(res, 200, { plan, tasks });
    }
    if (p.match(/^\/api\/plans\/[^/]+\/enqueue$/) && method === 'POST') {
      const id = p.split('/')[3];
      const plan = store.read('plans', []).find((x) => x.id === id);
      if (!plan) return json(res, 404, { error: '计划不存在' });

      const specs = planner.taskSpecsFromPlan(plan);
      const created = [];
      for (const s of specs) {
        const t = submitGenerator(s.type, { ...s, planId: id, title: s.title, detail: s.detail });
        created.push(t.id);
      }
      await store.update('plans', id, { status: 'running' });
      return json(res, 200, { enqueued: created.length, taskIds: created });
    }

    /* ---- 任务 ---- */
    if (p === '/api/tasks' && method === 'GET') {
      const filter = {
        planId: url.searchParams.get('planId') || undefined,
        status: url.searchParams.get('status') || undefined,
        type: url.searchParams.get('type') || undefined
      };
      return json(res, 200, { tasks: queue.list(filter), stats: queue.stats() });
    }
    if (p.match(/^\/api\/tasks\/[^/]+\/retry$/) && method === 'POST') {
      return json(res, 200, { ok: queue.retry(p.split('/')[3]) });
    }
    if (p.match(/^\/api\/tasks\/[^/]+\/cancel$/) && method === 'POST') {
      return json(res, 200, { ok: queue.cancel(p.split('/')[3]) });
    }

    /* ---- 内容生成 ---- */
    if (p === '/api/generate' && method === 'POST') {
      const body = await readJson(req);
      if (!body.title) return json(res, 400, { error: '缺少 title' });
      if (!['image', 'copywriting', 'poster', 'script', 'video', 'document'].includes(body.type)) {
        return json(res, 400, { error: 'type 非法' });
      }
      const task = submitGenerator(body.type, body);
      return json(res, 200, { taskId: task.id, status: task.status });
    }
    if (p === '/api/contents' && method === 'GET') {
      return json(res, 200, { contents: generator.contents(url.searchParams.get('taskId')) });
    }

    /* ---- 导出 ---- */
    if (p === '/api/export' && method === 'POST') {
      const body = await readJson(req);
      if (!body.format || !body.content) {
        return json(res, 400, { error: '缺少 format 或 content' });
      }
      const r = await exporter.run(body.format, {
        title: body.title || '未命名文档',
        content: body.content
      });
      return json(res, 200, r);
    }
    if (p === '/api/outputs' && method === 'GET') {
      return json(res, 200, { outputs: exporter.listOutputs() });
    }

    /* ---- ComfyUI 图像生成 ---- */
    if (p === '/api/comfy/status' && method === 'GET') {
      return json(res, 200, await comfy.status());
    }
    if (p === '/api/comfy/generate' && method === 'POST') {
      const body = await readJson(req);
      if (!body.prompt) return json(res, 400, { error: '缺少 prompt' });
      try {
        const img = await comfy.generate({
          prompt: body.prompt,
          negative: body.negative,
          preset: body.preset,
          ratio: body.ratio,
          width: body.width,
          height: body.height,
          seed: body.seed,
          steps: body.steps,
          title: body.title
        });
        return json(res, 200, img);
      } catch (e) {
        return json(res, 500, { error: e.message });
      }
    }
    if (p === '/api/comfy/video' && method === 'POST') {
      const body = await readJson(req);
      if (!body.prompt) return json(res, 400, { error: '缺少 prompt' });
      try {
        const vid = await comfy.generateVideo({
          prompt: body.prompt,
          negative: body.negative,
          preset: body.preset,
          ratio: body.ratio,
          width: body.width,
          height: body.height,
          seconds: body.seconds,
          frames: body.frames,
          seed: body.seed,
          steps: body.steps,
          timeout: body.timeout,
          title: body.title
        });
        return json(res, 200, vid);
      } catch (e) {
        return json(res, 500, { error: e.message });
      }
    }
    if (p === '/api/videos' && method === 'GET') {
      return json(res, 200, {
        videos: comfy.listVideos(Number(url.searchParams.get('limit') || 40)),
        presets: comfy.VIDEO_PRESETS,
        sizes: comfy.VIDEO_SIZES
      });
    }
    if (p.startsWith('/api/videos/') && method === 'GET') {
      const hit = comfy.findVideo(decodeURIComponent(p.slice('/api/videos/'.length)));
      if (!hit) return json(res, 404, { error: '视频不存在' });
      const stat = fs.statSync(hit.path);
      res.writeHead(200, {
        'Content-Type': hit.name.endsWith('.webm') ? 'video/webm' : 'video/mp4',
        'Content-Length': stat.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*'
      });
      return fs.createReadStream(hit.path).pipe(res);
    }
    if (p === '/api/comfy/free' && method === 'POST') {
      return json(res, 200, await comfy.freeMemory());
    }
    if (p === '/api/comfy/interrupt' && method === 'POST') {
      return json(res, 200, await comfy.interrupt());
    }
    if (p === '/api/gpu/status' && method === 'GET') {
      return json(res, 200, {
        ...gpu.status(),
        vramFree: await gpu.comfyVramFree(),
        ollama: (await gpu.ollamaLoaded()).map((m) => m.name)
      });
    }
    if (p === '/api/gpu/release' && method === 'POST') {
      const body = await readJson(req);
      const which = body.target || 'ollama';
      if (which === 'comfy') return json(res, 200, await gpu.releaseComfy());
      if (which === 'all') {
        return json(res, 200, {
          ollama: await gpu.releaseOllama(),
          comfy: await gpu.releaseComfy()
        });
      }
      return json(res, 200, await gpu.releaseOllama());
    }
    if (p === '/api/images' && method === 'GET') {
      return json(res, 200, { images: comfy.listImages(Number(url.searchParams.get('limit') || 60)) });
    }
    if (p.startsWith('/api/images/') && method === 'GET') {
      const hit = comfy.findImage(decodeURIComponent(p.slice('/api/images/'.length)));
      if (!hit) return json(res, 404, { error: '图片不存在' });
      const stat = fs.statSync(hit.path);
      res.writeHead(200, {
        'Content-Type': hit.name.endsWith('.png') ? 'image/png' : 'image/jpeg',
        'Content-Length': stat.size,
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*'
      });
      return fs.createReadStream(hit.path).pipe(res);
    }

    /* ---- 会话 ---- */
    if (p === '/api/auth/sessions' && method === 'GET') {
      return json(res, 200, { sessions: auth.listSessions() });
    }
    if (p === '/api/auth/revoke' && method === 'POST') {
      auth.revokeAll();
      return json(res, 200, { ok: true });
    }

    /* ---- AI 小助手 ---- */
    if (p === '/api/assistant' && method === 'POST') {
      const body = await readJson(req);
      const text = String(body.text || '').trim();
      if (!text) return json(res, 400, { error: '缺输入' });

      const systemPrompt = `你是「智能营销智能体」的调度助手。用户用自然语言下指令，你判断意图并返回 JSON。

可用意图：
- create_plan：创建营销计划，参数 { goal, industry, channels }
- enqueue_plan：执行已有计划，参数 { planId }
- generate：生成单个内容，参数 { type(image|copywriting|poster|script|video|document), title, detail }
- query_tasks：查询任务进度
- export：导出内容，参数 { format, title, content }
- list_assets：查看素材
- unknown：无法判断

严格输出 JSON：{"intent":"...","params":{},"reply":"给用户看的一句话"}`;

      const r = await gw.chat({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: text }
        ],
        temperature: 0.2,
        maxTokens: 500
      });

      let intent = { intent: 'unknown', params: {}, reply: '没听懂，能再说具体点吗？' };
      try {
        const s = r.content.indexOf('{');
        const e = r.content.lastIndexOf('}');
        intent = JSON.parse(r.content.slice(s, e + 1));
      } catch {
        intent.reply = r.content.slice(0, 200);
      }

      // 直接执行可安全自动化的意图
      if (intent.intent === 'create_plan' && intent.params?.goal) {
        const t = submitPlan(intent.params);
        return json(res, 200, { ...intent, executed: true, taskId: t.id });
      }
      if (intent.intent === 'enqueue_plan' && intent.params?.planId) {
        const plan = store.read('plans', []).find((x) => x.id === intent.params.planId);
        if (plan) {
          const specs = planner.taskSpecsFromPlan(plan);
          const ids = specs.map(
            (s) => submitGenerator(s.type, { ...s, planId: plan.id }).id
          );
          return json(res, 200, { ...intent, executed: true, taskIds: ids });
        }
      }
      if (intent.intent === 'generate' && intent.params?.title) {
        const t = submitGenerator(intent.params.type || 'copywriting', intent.params);
        return json(res, 200, { ...intent, executed: true, taskId: t.id });
      }

      return json(res, 200, intent);
    }

    return json(res, 404, { error: 'not found' });
  } catch (e) {
    store.log('error', { path: p, message: e.message });
    return json(res, 500, { error: e.message });
  }
});

/* ------------------------------ WebSocket ------------------------------ */

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  const token = url.searchParams.get('token') || '';
  const remote = req.socket.remoteAddress || '';
  const local =
    remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';

  if (!local && !auth.verify(token)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  const client = ws.upgrade(req, socket);

  // 首帧推送当前队列快照
  client.send({ type: 'hello', stats: queue.stats(), tasks: queue.list().slice(0, 50) });

  const unsub = queue.subscribe((task) => {
    client.send({ type: 'task', task });
  });

  client.onMessage((msg) => {
    if (msg && msg.type === 'ping') client.send({ type: 'pong', ts: Date.now() });
  });

  socket.on('close', unsub);
  socket.on('error', unsub);
});

/* ------------------------------ 启动 ------------------------------ */

gw.ensure();
registerHandlers();

server.listen(PORT, HOST, () => {
  const lan = lanIp();
  console.log(`[gateway] http://127.0.0.1:${PORT}  (LAN: http://${lan}:${PORT})`);
  console.log(`[gateway] data dir: ${store.DIRS.root}`);
  console.log(`[gateway] mobile page: http://${lan}:${PORT}/m`);
});
