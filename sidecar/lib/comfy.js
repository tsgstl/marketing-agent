/**
 * ComfyUI 图像生成适配层。
 *
 * 只依赖 node 内建 http/https，不引第三方包。
 * 通路档位（按 12GB 显存实测）：
 *   zimage  Z-Image Turbo 6B fp8，1024²，8 步，热 24s，首载 128s  ← 默认
 *   sd15    DreamShaper 8 SD1.5，768²，28 步，热 10s              ← 草稿
 *   flux    Flux.1-dev fp8，12GB 会大量换页，仅作为慢速高质量选项
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const store = require('./store');
const gpu = require('./gpu');

const COMFY_BASE = (process.env.COMFY_BASE || 'http://127.0.0.1:8188').replace(/\/$/, '');
const IMAGE_DIR = path.join(store.DIRS.output, 'images');
fs.mkdirSync(IMAGE_DIR, { recursive: true });

/* ------------------------------ HTTP 工具 ------------------------------ */

function request(method, urlPath, body, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const u = new URL(COMFY_BASE + urlPath);
    const lib = u.protocol === 'https:' ? https : http;
    const payload = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || 80,
        path: u.pathname + u.search,
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': payload.length }
          : {}
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const text = buf.toString('utf8');
          if (res.statusCode >= 400) {
            const err = new Error(`ComfyUI ${res.statusCode}: ${text.slice(0, 400)}`);
            err.statusCode = res.statusCode;
            err.body = text;
            return reject(err);
          }
          try {
            resolve(text ? JSON.parse(text) : {});
          } catch {
            resolve({ raw: text, buffer: buf });
          }
        });
      }
    );
    req.setTimeout(timeout, () => req.destroy(new Error(`ComfyUI 请求超时（${timeout}ms）`)));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** 二进制下载（取图用） */
function download(urlPath, timeout = 60000) {
  return new Promise((resolve, reject) => {
    const u = new URL(COMFY_BASE + urlPath);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(
      {
        hostname: u.hostname,
        port: u.port || 80,
        path: u.pathname + u.search
      },
      (res) => {
        if (res.statusCode >= 400) {
          return reject(new Error(`取图失败 ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.setTimeout(timeout, () => req.destroy(new Error('取图超时')));
    req.on('error', reject);
  });
}

/* ------------------------------ 状态探测 ------------------------------ */

async function status() {
  try {
    const s = await request('GET', '/system_stats', null, 5000);
    const dev = (s.devices || [])[0] || {};
    return {
      online: true,
      base: COMFY_BASE,
      version: s.system?.comfyui_version || 'unknown',
      python: s.system?.python_version || '',
      gpu: dev.name || '',
      vramTotal: dev.vram_total || 0,
      vramFree: dev.vram_free || 0,
      presets: Object.keys(PRESETS),
      videoPresets: Object.keys(VIDEO_PRESETS),
      videoSizes: VIDEO_SIZES
    };
  } catch (e) {
    return { online: false, base: COMFY_BASE, error: e.message };
  }
}

/* ------------------------------ 尺寸与档位 ------------------------------ */

const RATIOS = {
  '1:1': [1024, 1024],
  '3:4': [768, 1024],
  '4:3': [1024, 768],
  '9:16': [576, 1024],
  '16:9': [1024, 576],
  '2:3': [832, 1216],
  '3:2': [1216, 832]
};

/** 统一对齐到 64 的倍数 */
function normalizeSize(width, height, ratio) {
  let w = width;
  let h = height;
  if ((!w || !h) && ratio && RATIOS[ratio]) {
    [w, h] = RATIOS[ratio];
  }
  w = w || 1024;
  h = h || 1024;
  const snap = (v) => Math.max(256, Math.min(1536, Math.round(v / 64) * 64));
  return { width: snap(w), height: snap(h) };
}

const DEFAULT_NEG =
  'lowres, blurry, jpeg artifacts, watermark, signature, text, letters, words, typography, caption, logo, brand mark, gibberish, deformed, disfigured, extra limbs, bad anatomy, oversaturated, cartoonish 3d render';

const PRESETS = {
  zimage: {
    label: 'Z-Image Turbo（推荐，1024² 约 24s）',
    steps: 8,
    cfg: 1.0,
    sampler: 'euler',
    scheduler: 'simple',
    build: ({ positive, negative, width, height, seed, steps }) => ({
      '1': {
        class_type: 'UNETLoader',
        inputs: { unet_name: 'z_image_turbo_bf16.safetensors', weight_dtype: 'fp8_e4m3fn' }
      },
      '2': {
        class_type: 'CLIPLoader',
        inputs: { clip_name: 'qwen_3_4b.safetensors', type: 'qwen_image' }
      },
      '3': { class_type: 'VAELoader', inputs: { vae_name: 'ae.safetensors' } },
      '4': {
        class_type: 'TextEncodeZImageOmni',
        inputs: { clip: ['2', 0], prompt: positive, auto_resize_images: true }
      },
      '5': {
        class_type: 'CLIPTextEncode',
        inputs: { text: negative, clip: ['2', 0] }
      },
      '6': {
        class_type: 'EmptySD3LatentImage',
        inputs: { width, height, batch_size: 1 }
      },
      '7': {
        class_type: 'KSampler',
        inputs: {
          seed,
          steps,
          cfg: 1.0,
          sampler_name: 'euler',
          scheduler: 'simple',
          denoise: 1.0,
          model: ['1', 0],
          positive: ['4', 0],
          negative: ['5', 0],
          latent_image: ['6', 0]
        }
      },
      '8': { class_type: 'VAEDecode', inputs: { samples: ['7', 0], vae: ['3', 0] } },
      '9': { class_type: 'SaveImage', inputs: { filename_prefix: 'ma_zimage', images: ['8', 0] } }
    })
  },

  sd15: {
    label: 'SD1.5 DreamShaper（草稿，768² 约 10s）',
    steps: 28,
    cfg: 7.0,
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
    build: ({ positive, negative, width, height, seed, steps }) => ({
      '1': {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: 'dreamshaper_8.safetensors' }
      },
      '2': { class_type: 'CLIPTextEncode', inputs: { text: positive, clip: ['1', 1] } },
      '3': { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['1', 1] } },
      '4': { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
      '5': {
        class_type: 'KSampler',
        inputs: {
          seed,
          steps,
          cfg: 7.0,
          sampler_name: 'dpmpp_2m',
          scheduler: 'karras',
          denoise: 1.0,
          model: ['1', 0],
          positive: ['2', 0],
          negative: ['3', 0],
          latent_image: ['4', 0]
        }
      },
      '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
      '7': { class_type: 'SaveImage', inputs: { filename_prefix: 'ma_sd15', images: ['6', 0] } }
    })
  },

  flux: {
    label: 'Flux.1-dev fp8（慢，12GB 会换页，3-8 分钟）',
    slow: true,
    steps: 20,
    cfg: 1.0,
    sampler: 'euler',
    scheduler: 'simple',
    build: ({ positive, width, height, seed, steps }) => ({
      '1': {
        class_type: 'UNETLoader',
        inputs: { unet_name: 'flux1-dev.safetensors', weight_dtype: 'fp8_e4m3fn' }
      },
      '2': {
        class_type: 'DualCLIPLoader',
        inputs: {
          clip_name1: 'clip_l.safetensors',
          clip_name2: 't5xxl_fp8_e4m3fn.safetensors',
          type: 'flux'
        }
      },
      '3': { class_type: 'VAELoader', inputs: { vae_name: 'ae.safetensors' } },
      '4': {
        class_type: 'CLIPTextEncode',
        inputs: { text: positive, clip: ['2', 0] }
      },
      '5': { class_type: 'FluxGuidance', inputs: { conditioning: ['4', 0], guidance: 3.5 } },
      '6': { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['4', 0] } },
      '7': { class_type: 'EmptySD3LatentImage', inputs: { width, height, batch_size: 1 } },
      '8': {
        class_type: 'KSampler',
        inputs: {
          seed,
          steps,
          cfg: 1.0,
          sampler_name: 'euler',
          scheduler: 'simple',
          denoise: 1.0,
          model: ['1', 0],
          positive: ['5', 0],
          negative: ['6', 0],
          latent_image: ['7', 0]
        }
      },
      '9': { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: ['3', 0] } },
      '10': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'ma_flux', images: ['9', 0] }
      }
    })
  }
};

/* ------------------------------ 提交与轮询 ------------------------------ */

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function pngSize(buf) {
  if (buf.length > 24 && buf.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  return null;
}

/**
 * 生成一张图。
 * 外层走 GPU 互斥锁：进锁先卸掉 Ollama 已加载模型，避开 12GB 显存争抢。
 * @returns {{id,name,path,url,width,height,preset,prompt,seed,elapsed}}
 */
function generate(opts = {}) {
  return gpu.withGpu('comfy', () => generateInner(opts));
}

async function generateInner(opts = {}) {
  const presetKey = PRESETS[opts.preset] ? opts.preset : 'zimage';
  const preset = PRESETS[presetKey];
  const positive = String(opts.prompt || '').trim();
  if (!positive) throw new Error('缺少 prompt');

  const { width, height } = normalizeSize(opts.width, opts.height, opts.ratio);
  const seed = Number.isFinite(opts.seed) ? Number(opts.seed) : Math.floor(Math.random() * 2 ** 31);
  const steps = Number.isFinite(opts.steps) ? Number(opts.steps) : preset.steps;

  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};

  onProgress(4, '腾显存（卸载 Ollama 模型）');
  onProgress(8, `提交到 ComfyUI（${presetKey} ${width}×${height}）`);
  const clientId = store.uid('comfy');
  let submitted;
  try {
    submitted = await request('POST', '/prompt', {
      prompt: preset.build({
        positive,
        negative: opts.negative || DEFAULT_NEG,
        width,
        height,
        seed,
        steps
      }),
      client_id: clientId
    });
  } catch (e) {
    if (/ECONNREFUSED/.test(e.message) || /超时/.test(e.message)) {
      throw new Error('ComfyUI 未启动或不可达（默认 http://127.0.0.1:8188）');
    }
    throw e;
  }
  if (submitted.node_errors && Object.keys(submitted.node_errors).length) {
    const detail = JSON.stringify(submitted.node_errors).slice(0, 500);
    throw new Error(`工作流校验失败：${detail}`);
  }
  const promptId = submitted.prompt_id;
  if (!promptId) throw new Error(`提交失败：${JSON.stringify(submitted).slice(0, 300)}`);

  const t0 = Date.now();
  // 实测：1:1 热态约 24s，但非方形尺寸在 12GB 卡上会触发换页，最慢见过 300s；
  // 冷启动还要加约 130s 加载。超时给足，别把真跑完的任务判死。
  const hardTimeout = preset.slow ? 15 * 60 * 1000 : 10 * 60 * 1000;
  const guard = opts.guard !== false; // 出图期间防止第三方把 Ollama 拉回显存
  let lastPct = 10;
  let outputs = null;
  let guardKicks = 0;
  let warnedContend = false;

  while (Date.now() - t0 < hardTimeout) {
    await sleep(1200);

    // 守护：第三方客户端（TRAE/WorkBuddy/别的平台）会在出图中途把 Ollama 拉回显存，
    // 6.8GB + Z-Image 14GB 直接换页到几百秒。每 4 轮踢一次。
    if (guard && Math.round((Date.now() - t0) / 1200) % 4 === 0) {
      try {
        const loaded = await gpu.ollamaLoaded();
        if (loaded.length) {
          guardKicks++;
          if (!warnedContend) {
            warnedContend = true;
            onProgress(lastPct, `显存被 Ollama 抢占（${loaded.map((m) => m.name).join(',')}），已请求释放`);
          }
          // 只发 keep_alive:0，不等待，避免阻塞主轮询
          for (const m of loaded) {
            fetch(`${m.base}/api/generate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: m.name, keep_alive: 0 }),
              signal: AbortSignal.timeout(20000)
            }).catch(() => {});
          }
        }
      } catch {
        /* 守护失败不影响出图 */
      }
    }

    // 队列位置：running 说明开始执行，pending 说明还在排队
    let queueInfo = null;
    try {
      queueInfo = await request('GET', '/queue', null, 8000);
    } catch {
      /* 忽略瞬时失败 */
    }
    const running = (queueInfo?.queue_running || []).some((q) => String(q[1]) === promptId);
    const pendingIdx = (queueInfo?.queue_pending || []).findIndex((q) => String(q[1]) === promptId);
    const elapsed = (Date.now() - t0) / 1000;

    if (pendingIdx >= 0) {
      onProgress(Math.min(12, lastPct), `排队中（第 ${pendingIdx + 1} 位）`);
    } else if (running) {
      // 按经验曲线推进，避免长时间停在同一数字
      const guess = preset.slow ? 20 + Math.min(60, elapsed * 0.6) : 20 + Math.min(62, elapsed * 3);
      lastPct = Math.max(lastPct, Math.round(guess));
      onProgress(Math.min(82, lastPct), `采样中 ${Math.round(elapsed)}s`);
    }

    let hist;
    try {
      hist = await request('GET', `/history/${promptId}`, null, 10000);
    } catch {
      continue;
    }
    if (hist && hist[promptId]) {
      const entry = hist[promptId];
      const st = entry.status || {};
      if (st.status_str === 'error') {
        const msg = (st.messages || [])
          .filter((m) => Array.isArray(m) && m[0] === 'execution_error')
          .map((m) => m[1]?.exception_message)
          .filter(Boolean)
          .join('; ');
        throw new Error(`ComfyUI 执行失败：${msg || '未知错误'}`);
      }
      if (st.completed || st.status_str === 'success') {
        outputs = entry.outputs || {};
        break;
      }
    }
  }

  if (!outputs) throw new Error(`出图超时（${Math.round((Date.now() - t0) / 1000)}s）`);

  const images = Object.values(outputs)
    .flatMap((o) => o.images || [])
    .filter((i) => i.type === 'output');
  if (!images.length) throw new Error('ComfyUI 返回成功但没有图片产出');

  const img = images[0];
  onProgress(88, '下载图片');
  const qs = new URLSearchParams({
    filename: img.filename,
    subfolder: img.subfolder || '',
    type: img.type || 'output'
  });
  const buf = await download('/view?' + qs.toString());
  if (!buf.length) throw new Error('图片下载为空');

  const id = store.uid('img');
  const ext = path.extname(img.filename) || '.png';
  const name = `${id}${ext}`;
  const filePath = path.join(IMAGE_DIR, name);
  fs.writeFileSync(filePath, buf);

  const dim = pngSize(buf) || { width, height };
  const record = {
    id,
    name,
    filename: img.filename,
    path: filePath,
    url: `/api/images/${name}`,
    bytes: buf.length,
    width: dim.width,
    height: dim.height,
    preset: presetKey,
    prompt: positive,
    negative: opts.negative || DEFAULT_NEG,
    seed,
    steps,
    elapsed: Math.round((Date.now() - t0) / 1000),
    contention: guardKicks,
    taskId: opts.taskId || null,
    projectTitle: opts.title || '',
    createdAt: new Date().toISOString()
  };

  const list = store.read('images', []);
  list.push(record);
  await store.write('images', list.slice(-500));

  onProgress(95, '图片已落盘');
  return record;
}

function listImages(limit = 60) {
  const all = store.read('images', []);
  return all.slice(-limit).reverse();
}

function findImage(name) {
  const safe = path.basename(name);
  const p = path.join(IMAGE_DIR, safe);
  if (!fs.existsSync(p)) return null;
  return { path: p, name: safe };
}

/* ============================ 视频通路 ============================ */
/**
 * Wan2.2 T2V 14B fp8 双专家（high/low noise）文生视频。
 *
 * 12GB 显存的实际约束：
 *   单专家 fp8 约 13.6GB，两个加起来 27GB，必然靠换页。
 *   480p / 2-3 秒 / 20 步是这条卡上唯一能接受的档位（实测见 docs/video.md）。
 *   frames 必须满足 (n-1) % 4 == 0，宽高必须是 16 的倍数。
 */
const VIDEO_DIR = path.join(store.DIRS.output, 'videos');
fs.mkdirSync(VIDEO_DIR, { recursive: true });

const VIDEO_SIZES = {
  '16:9': [832, 480],
  '9:16': [480, 832],
  '1:1': [512, 512],
  '4:3': [640, 480],
  '3:4': [480, 640]
};

const VIDEO_PRESETS = {
  wan22: {
    label: 'Wan2.2 T2V 14B fp8（480p，双专家，8-16 分钟）',
    slow: true,
    steps: 12,
    cfg: 3.5,
    fps: 16,
    build: ({ positive, negative, width, height, frames, seed, steps, shift }) => {
      const half = Math.max(1, Math.round(steps / 2));
      return {
        '1': {
          class_type: 'UNETLoader',
          inputs: {
            unet_name: 'wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors',
            weight_dtype: 'default'
          }
        },
        '2': {
          class_type: 'UNETLoader',
          inputs: {
            unet_name: 'wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors',
            weight_dtype: 'default'
          }
        },
        '3': { class_type: 'ModelSamplingSD3', inputs: { model: ['1', 0], shift } },
        '4': { class_type: 'ModelSamplingSD3', inputs: { model: ['2', 0], shift } },
        '5': {
          class_type: 'CLIPLoader',
          inputs: { clip_name: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors', type: 'wan' }
        },
        '6': { class_type: 'CLIPTextEncode', inputs: { clip: ['5', 0], text: positive } },
        '7': { class_type: 'CLIPTextEncode', inputs: { clip: ['5', 0], text: negative } },
        '8': {
          class_type: 'EmptyHunyuanLatentVideo',
          inputs: { width, height, length: frames, batch_size: 1 }
        },
        '9': {
          class_type: 'KSamplerAdvanced',
          inputs: {
            model: ['3', 0],
            add_noise: 'enable',
            noise_seed: seed,
            steps,
            cfg: 3.5,
            sampler_name: 'euler',
            scheduler: 'simple',
            positive: ['6', 0],
            negative: ['7', 0],
            latent_image: ['8', 0],
            start_at_step: 0,
            end_at_step: half,
            return_with_leftover_noise: 'enable'
          }
        },
        '10': {
          class_type: 'KSamplerAdvanced',
          inputs: {
            model: ['4', 0],
            add_noise: 'disable',
            noise_seed: seed,
            steps,
            cfg: 3.5,
            sampler_name: 'euler',
            scheduler: 'simple',
            positive: ['6', 0],
            negative: ['7', 0],
            latent_image: ['9', 0],
            start_at_step: half,
            end_at_step: 10000,
            return_with_leftover_noise: 'disable'
          }
        },
        '11': { class_type: 'VAELoader', inputs: { vae_name: 'wan_2.1_vae.safetensors' } },
        '12': { class_type: 'VAEDecode', inputs: { samples: ['10', 0], vae: ['11', 0] } },
        '13': { class_type: 'CreateVideo', inputs: { images: ['12', 0], fps: 16.0 } },
        '14': {
          class_type: 'SaveVideo',
          inputs: {
            video: ['13', 0],
            filename_prefix: 'ma_wan',
            format: 'mp4',
            codec: 'h264'
          }
        }
      };
    }
  }
};

/** 帧数对齐到 Wan 的时间压缩要求：(n-1) % 4 == 0 */
function normalizeFrames(seconds, fps = 16, max = 81) {
  let n = Math.round(Number(seconds || 2) * fps);
  n = Math.min(max, Math.max(9, n));
  const rem = (n - 1) % 4;
  if (rem) n += 4 - rem;
  return Math.min(max, n);
}

function normalizeVideoSize(width, height, ratio) {
  const base = VIDEO_SIZES[ratio] || VIDEO_SIZES['16:9'];
  let w = Number(width) || base[0];
  let h = Number(height) || base[1];
  w = Math.max(256, Math.round(w / 16) * 16);
  h = Math.max(256, Math.round(h / 16) * 16);
  // 12GB 卡的上限：总像素压到 480p 级别
  const cap = 832 * 480;
  if (w * h > cap) {
    const k = Math.sqrt(cap / (w * h));
    w = Math.max(256, Math.floor((w * k) / 16) * 16);
    h = Math.max(256, Math.floor((h * k) / 16) * 16);
    // 取整可能又超回去，逐级收缩长边
    let guard = 0;
    while (w * h > cap && guard++ < 40) {
      if (w >= h) w -= 16;
      else h -= 16;
    }
  }
  return { width: w, height: h };
}

/** 从 history.outputs 里捞出视频文件（SaveVideo 的节点输出键不固定） */
function extractVideo(outputs) {
  for (const nodeOut of Object.values(outputs || {})) {
    for (const key of Object.keys(nodeOut || {})) {
      const arr = nodeOut[key];
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (item && typeof item === 'object' && typeof item.filename === 'string') {
          if (/\.(mp4|webm|mov|mkv)$/i.test(item.filename)) return item;
        }
      }
    }
  }
  return null;
}

/**
 * 生成一段视频。走 GPU 互斥锁，进锁先卸 Ollama。
 * @returns {{id,name,path,url,width,height,fps,frames,seconds,preset,elapsed}}
 */
function generateVideo(opts = {}) {
  return gpu.withGpu('comfy', () => generateVideoInner(opts));
}

async function generateVideoInner(opts = {}) {
  const presetKey = VIDEO_PRESETS[opts.preset] ? opts.preset : 'wan22';
  const preset = VIDEO_PRESETS[presetKey];
  const positive = String(opts.prompt || '').trim();
  if (!positive) throw new Error('缺少 prompt');

  const { width, height } = normalizeVideoSize(opts.width, opts.height, opts.ratio);
  const fps = preset.fps;
  const frames = normalizeFrames(opts.seconds, fps, opts.maxFrames || 81);
  const seed = Number.isFinite(opts.seed) ? Number(opts.seed) : Math.floor(Math.random() * 2 ** 31);
  const steps = Math.min(30, Math.max(4, Number(opts.steps) || preset.steps));
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};

  onProgress(4, '腾显存（卸载 Ollama 模型）');
  onProgress(8, `提交视频任务（${width}×${height} ${frames}帧 ${steps}步）`);

  let submitted;
  try {
    submitted = await request('POST', '/prompt', {
      prompt: preset.build({
        positive,
        negative: opts.negative || DEFAULT_NEG,
        width,
        height,
        frames,
        seed,
        steps,
        shift: Number(opts.shift) || 8.0
      }),
      client_id: store.uid('comfy')
    });
  } catch (e) {
    if (/ECONNREFUSED/.test(e.message) || /超时/.test(e.message)) {
      throw new Error('ComfyUI 未启动或不可达（默认 http://127.0.0.1:8188）');
    }
    throw e;
  }
  if (submitted.node_errors && Object.keys(submitted.node_errors).length) {
    throw new Error(`工作流校验失败：${JSON.stringify(submitted.node_errors).slice(0, 500)}`);
  }
  const promptId = submitted.prompt_id;
  if (!promptId) throw new Error(`提交失败：${JSON.stringify(submitted).slice(0, 300)}`);

  const t0 = Date.now();
  // 14B 双专家在 12GB 上会换页，10 分钟起步；给到 45 分钟避免误杀
  const hardTimeout = Number(opts.timeout) || 45 * 60 * 1000;
  const guard = opts.guard !== false;
  let lastPct = 8;
  let outputs = null;
  let guardKicks = 0;

  while (Date.now() - t0 < hardTimeout) {
    await sleep(2500);

    if (guard && Math.round((Date.now() - t0) / 2500) % 4 === 0) {
      try {
        const loaded = await gpu.ollamaLoaded();
        if (loaded.length) {
          guardKicks++;
          onProgress(lastPct, `显存被 Ollama 抢占（${loaded.map((m) => m.name).join(',')}），已请求释放`);
          for (const m of loaded) {
            fetch(`${m.base}/api/generate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: m.name, keep_alive: 0 }),
              signal: AbortSignal.timeout(20000)
            }).catch(() => {});
          }
        }
      } catch {
        /* 守护失败不影响主流程 */
      }
    }

    let queueInfo = null;
    try {
      queueInfo = await request('GET', '/queue', null, 10000);
    } catch {
      /* 忽略 */
    }
    const running = (queueInfo?.queue_running || []).some((q) => String(q[1]) === promptId);
    const pendingIdx = (queueInfo?.queue_pending || []).findIndex((q) => String(q[1]) === promptId);
    const elapsed = (Date.now() - t0) / 1000;

    if (pendingIdx >= 0) {
      onProgress(Math.min(12, lastPct), `排队中（第 ${pendingIdx + 1} 位）`);
    } else if (running) {
      // 视频比图片慢一个量级：前 3 分钟主要花在加载模型，之后才推进
      const guess = elapsed < 180 ? 12 + elapsed * 0.04 : 20 + Math.min(58, (elapsed - 180) * 0.10);
      lastPct = Math.max(lastPct, Math.round(guess));
      onProgress(Math.min(82, lastPct), `采样中 ${Math.round(elapsed)}s`);
    }

    let hist;
    try {
      hist = await request('GET', `/history/${promptId}`, null, 12000);
    } catch {
      continue;
    }
    if (hist && hist[promptId]) {
      const entry = hist[promptId];
      const st = entry.status || {};
      if (st.status_str === 'error') {
        const msg = (st.messages || [])
          .filter((m) => Array.isArray(m) && m[0] === 'execution_error')
          .map((m) => m[1]?.exception_message)
          .filter(Boolean)
          .join('; ');
        throw new Error(`ComfyUI 视频执行失败：${msg || '未知错误'}`);
      }
      if (st.completed || st.status_str === 'success') {
        outputs = entry.outputs || {};
        break;
      }
    }
  }

  if (!outputs) throw new Error(`视频生成超时（${Math.round((Date.now() - t0) / 1000)}s）`);
  const vid = extractVideo(outputs);
  if (!vid) throw new Error('ComfyUI 返回成功但没有视频产出：' + JSON.stringify(outputs).slice(0, 300));

  onProgress(88, '下载视频');
  const qs = new URLSearchParams({
    filename: vid.filename,
    subfolder: vid.subfolder || '',
    type: vid.type || 'output'
  });
  const buf = await download('/view?' + qs.toString(), 300000);
  if (!buf.length) throw new Error('视频下载为空');

  const id = store.uid('vid');
  const ext = path.extname(vid.filename) || '.mp4';
  const name = `${id}${ext}`;
  const filePath = path.join(VIDEO_DIR, name);
  fs.writeFileSync(filePath, buf);

  const record = {
    id,
    name,
    filename: vid.filename,
    path: filePath,
    url: `/api/videos/${name}`,
    bytes: buf.length,
    width,
    height,
    fps,
    frames,
    seconds: Number((frames / fps).toFixed(2)),
    preset: presetKey,
    prompt: positive,
    negative: opts.negative || DEFAULT_NEG,
    seed,
    steps,
    elapsed: Math.round((Date.now() - t0) / 1000),
    contention: guardKicks,
    taskId: opts.taskId || null,
    projectTitle: opts.title || '',
    createdAt: new Date().toISOString()
  };

  const list = store.read('videos', []);
  list.push(record);
  await store.write('videos', list.slice(-200));

  onProgress(96, '视频已落盘');
  return record;
}

function listVideos(limit = 40) {
  return store.read('videos', []).slice(-limit).reverse();
}

function findVideo(name) {
  const safe = path.basename(name);
  const p = path.join(VIDEO_DIR, safe);
  if (!fs.existsSync(p)) return null;
  return { path: p, name: safe };
}

/** 释放 ComfyUI 占用的显存（跑别的活之前调） */
async function freeMemory() {
  try {
    await request('POST', '/free', { unload_models: true, free_memory: true }, 15000);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** 中断当前任务并清空队列 */
async function interrupt() {
  const results = [];
  for (const [m, p] of [
    ['POST', '/interrupt'],
    ['POST', '/queue']
  ]) {
    try {
      await request(m, p, m === 'POST' && p === '/queue' ? { clear: true } : null, 8000);
      results.push(`${p} ok`);
    } catch (e) {
      results.push(`${p} ${e.message}`);
    }
  }
  return { ok: true, results };
}

module.exports = {
  generate,
  generateVideo,
  status,
  listImages,
  findImage,
  listVideos,
  findVideo,
  freeMemory,
  interrupt,
  PRESETS,
  VIDEO_PRESETS,
  VIDEO_SIZES,
  IMAGE_DIR,
  VIDEO_DIR,
  normalizeSize,
  normalizeVideoSize,
  normalizeFrames
};
