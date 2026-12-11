/**
 * 内容生成器：图文 / 海报文案 / 视频脚本 / 文档 / 图片提示词。
 * 所有生成都先检索知识库，保证内容贴合企业实际资料。
 */
const gw = require('./modelGateway');
const kb = require('./kb');
const store = require('./store');
const comfy = require('./comfy');

async function contextBlock(query, topK = 5) {
  try {
    const hits = await kb.search(query, topK);
    if (!hits.length) return '（知识库无命中，按通用行业常识生成）';
    return hits
      .map((h, i) => `【资料${i + 1}】${h.text.replace(/\s+/g, ' ').slice(0, 500)}`)
      .join('\n\n');
  } catch (e) {
    return `（知识库检索失败：${e.message}）`;
  }
}

const PROMPTS = {
  copywriting: {
    system: '你是资深品牌文案，擅长把工厂/实体店的真实卖点写成能转化的短文案。',
    user: (p, ctx) => `基于以下企业资料，写一篇转化型图文文案。

主题：${p.title}
要求：${p.detail || '贴合企业实际，突出差异化卖点'}
平台：${p.channel || '抖音/小红书通用'}

企业资料：
${ctx}

输出 Markdown：
## 标题（3 个备选）
## 正文（150-300 字，可分点）
## 行动号召
## 配图建议（2-3 条）`
  },

  poster: {
    system: '你是商业海报策划，输出可直接交给设计师或 AI 绘图工具的分层指令。',
    user: (p, ctx) => `基于企业资料，为下面需求设计一张海报。

主题：${p.title}
要求：${p.detail || '突出核心卖点'}

企业资料：
${ctx}

输出 Markdown：
## 主标题
## 副标题
## 画面描述（主体、构图、景别）
## 配色方案（含色值）
## 文字层级（主/副/辅助）
## AI 绘图提示词（英文，逗号分隔，含镜头与光线）`
  },

  script: {
    system: '你是短视频编导，写口播脚本，节奏快、有钩子、有留白。',
    user: (p, ctx) => `基于企业资料，写一条短视频脚本。

主题：${p.title}
要求：${p.detail || '60 秒内，强钩子'}
视频类型：${p.videoType || '产品介绍'}

企业资料：
${ctx}

输出 Markdown：
## 一句话主题
## 分镜表（表格：镜号 | 时长 | 画面 | 口播 | 字幕）
## 前 3 秒钩子（3 个备选）
## BGM 与音效建议
## 结尾引导`
  },

  video: {
    system: '你是短视频制作总监，把脚本拆成可执行的制作清单与 AI 视频生成参数。',
    user: (p, ctx) => `基于企业资料，输出视频制作方案。

主题：${p.title}
要求：${p.detail || '30-60 秒成片'}
类型：${p.videoType || '产品展示'}

企业资料：
${ctx}

输出 Markdown：
## 成片概述
## 素材清单（需准备的产品图/场景照/人物出镜）
## 分镜与生成参数（表格：镜号 | 时长 | 画面提示词 | 运镜 | 首帧参考）
## 转场与节奏
## 字幕与配音
## 交付规格（分辨率/码率/格式）`
  },

  document: {
    system: '你是 B2B 方案写手，写结构严谨、可直接发给客户的介绍文档。',
    user: (p, ctx) => `基于企业资料，写一份介绍文档。

主题：${p.title}
要求：${p.detail || '面向潜在客户'}

企业资料：
${ctx}

输出 Markdown：
## 公司简介
## 核心能力
## 产品与服务
## 典型场景
## 合作流程
## 联系我们`
  },

  image: {
    system:
      '你是提示词工程师，为图像生成模型写出高质量提示词。画面里不要出现任何文字、字母、logo 或水印——这些由后期排版叠加。',
    user: (p, ctx) => `基于企业资料，为下面需求生成图像提示词。

主题：${p.title}
要求：${p.detail || '商业摄影质感'}

企业资料：
${ctx}

输出 Markdown：
## 中文画面描述
## 英文提示词（Positive，逗号分隔，含风格/光线/镜头/分辨率关键词；明确描述画面中无任何文字与 logo）
## 负向提示词
## 建议尺寸与版本（1:1 / 3:4 / 16:9）
## 批量变体（3 条，改主体或场景）`
  }
};

/**
 * 从模型输出的 Markdown 里抠出英文提示词。
 * 优先取 "## 英文提示词" 段，其次取最长的一行逗号分隔英文短语。
 */
function extractEnglishPrompt(md) {
  const lines = String(md || '').split(/\r?\n/);
  const idx = lines.findIndex((l) => /英文提示词|Positive|positive prompt/i.test(l));
  const candidates = [];

  if (idx >= 0) {
    for (let i = idx + 1; i < Math.min(idx + 6, lines.length); i++) {
      const l = lines[i].trim().replace(/^[-*>\d.\s]+/, '').replace(/`/g, '');
      if (!l) continue;
      if (/^#/.test(l)) break;
      if (/[a-zA-Z]{3}/.test(l)) candidates.push(l);
    }
  }

  // 兜底：全文里英文占比最高、含逗号的一行
  if (!candidates.length) {
    for (const l of lines) {
      const t = l.trim().replace(/^[-*>\d.\s]+/, '').replace(/`/g, '');
      if (t.length < 30 || !/,/.test(t)) continue;
      const latin = (t.match(/[a-zA-Z]/g) || []).length;
      if (latin / t.length > 0.85) candidates.push(t);
    }
  }

  const best = candidates.sort((a, b) => b.length - a.length)[0] || '';
  return best.replace(/\s+/g, ' ').slice(0, 1200);
}

/** 把中文主题直接翻成英文提示词的兜底（LLM 已给过就不走这里） */
function fallbackPrompt(payload) {
  return [
    payload.title,
    payload.detail,
    'commercial photography, studio lighting, high detail, sharp focus, 8k'
  ]
    .filter(Boolean)
    .join(', ')
    .slice(0, 800);
}

/** 生成单个任务内容 */
async function generateTask(type, payload, ctx) {
  const tmpl = PROMPTS[type];
  if (!tmpl) throw new Error(`不支持的生成类型：${type}`);

  ctx.progress(10, '检索知识库');
  const context = await contextBlock(`${payload.title} ${payload.detail || ''}`);

  ctx.progress(30, '调用模型生成');
  const { content, model } = await gw.chat({
    modelId: payload.modelId,
    messages: [
      { role: 'system', content: tmpl.system },
      { role: 'user', content: tmpl.user(payload, context) }
    ],
    temperature: 0.75,
    maxTokens: 2600
  });

  const result = {
    type,
    title: payload.title,
    content,
    model,
    createdAt: new Date().toISOString()
  };

  // 图片 / 海报：文案出完接着让 ComfyUI 出真图
  if (type === 'image' || type === 'poster') {
    const preset = payload.comfyPreset || 'zimage';
    const ratio = payload.ratio || (type === 'poster' ? '3:4' : '1:1');
    let prompt = payload.prompt || extractEnglishPrompt(content) || fallbackPrompt(payload);

    ctx.progress(55, '解析图像提示词');
    // 提示词过短说明模型没给英文版，补一层翻译
    if (prompt.length < 40 || (prompt.match(/[a-zA-Z]/g) || []).length / prompt.length < 0.6) {
      try {
        const tr = await gw.chat({
          modelId: payload.modelId,
          messages: [
            {
              role: 'system',
              content:
                '你是图像提示词工程师。把用户的中文画面需求改写成一段英文 Stable Diffusion 提示词。只输出提示词本身，逗号分隔，不要解释、不要标题、不要换行。'
            },
            { role: 'user', content: `${payload.title}。${payload.detail || ''}` }
          ],
          temperature: 0.4,
          maxTokens: 220
        });
        const t = String(tr.content || '')
          .replace(/^[#*\-\s]+/gm, '')
          .replace(/\n+/g, ' ')
          .trim();
        if (t.length > 20) prompt = t.slice(0, 1200);
      } catch {
        /* 翻译失败就用原提示词 */
      }
    }

    ctx.progress(62, `ComfyUI 出图（${preset} ${ratio}）`);
    try {
      result.image = await comfy.generate({
        prompt,
        negative: payload.negative,
        preset,
        ratio,
        width: payload.width,
        height: payload.height,
        seed: payload.seed,
        steps: payload.steps,
        taskId: payload.taskId,
        title: payload.title,
        onProgress: (pct, msg) => ctx.progress(62 + Math.round(pct * 0.36), msg)
      });
      result.imagePrompt = prompt;
    } catch (e) {
      // 出图失败不毁掉文案产出，但要如实标记
      result.imageError = e.message;
      result.imagePrompt = prompt;
    }
  }

  // 视频：文案/分镜出完，可选让 Wan2.2 真的渲一段短片（分钟级，需显式开启）
  if (type === 'video' && payload.renderVideo) {
    const ratio = payload.ratio || '16:9';
    const seconds = Number(payload.seconds) || 3;
    let prompt = payload.prompt || payload.videoPrompt;
    if (!prompt) {
      try {
        const tr = await gw.chat({
          modelId: payload.modelId,
          messages: [
            {
              role: 'system',
              content:
                '你是视频提示词工程师。把需求改写成一段英文视频生成提示词，描述主体、动作、镜头运动、光线与风格。只输出提示词本身，逗号分隔，不超过 60 词，不要解释。'
            },
            {
              role: 'user',
              content: `${payload.title}。${payload.detail || ''}\n\n分镜/脚本参考：\n${content.slice(0, 800)}`
            }
          ],
          temperature: 0.5,
          maxTokens: 220
        });
        prompt = String(tr.content || '')
          .replace(/^[#*\-\s]+/gm, '')
          .replace(/\n+/g, ' ')
          .trim()
          .slice(0, 900);
      } catch {
        prompt = `${payload.title}, ${payload.detail || ''}, cinematic, professional commercial`;
      }
    }

    ctx.progress(60, `Wan2.2 渲染视频（${ratio} ${seconds}s）`);
    try {
      result.video = await comfy.generateVideo({
        prompt,
        negative: payload.negative,
        preset: payload.videoPreset || 'wan22',
        ratio,
        seconds,
        seed: payload.seed,
        steps: payload.videoSteps,
        timeout: payload.videoTimeout,
        taskId: payload.taskId,
        title: payload.title,
        onProgress: (pct, msg) => ctx.progress(60 + Math.round(pct * 0.36), msg)
      });
      result.videoPrompt = prompt;
    } catch (e) {
      result.videoError = e.message;
      result.videoPrompt = prompt;
    }
  }

  ctx.progress(98, '整理产出');
  return result;
}

/** 生成结果入库 */
async function saveContent(taskId, result) {
  const record = {
    id: store.uid('content'),
    taskId,
    ...result
  };
  const list = store.read('contents', []);
  list.push(record);
  await store.write('contents', list);
  return record;
}

function contents(taskId) {
  const all = store.read('contents', []);
  return taskId ? all.filter((c) => c.taskId === taskId) : all;
}

module.exports = { generateTask, saveContent, contents, PROMPTS };
