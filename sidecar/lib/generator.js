/**
 * 内容生成器：图文 / 海报文案 / 视频脚本 / 文档 / 图片提示词。
 * 所有生成都先检索知识库，保证内容贴合企业实际资料。
 */
const gw = require('./modelGateway');
const kb = require('./kb');
const store = require('./store');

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
    system: '你是提示词工程师，为图像生成模型写出高质量提示词。',
    user: (p, ctx) => `基于企业资料，为下面需求生成图像提示词。

主题：${p.title}
要求：${p.detail || '商业摄影质感'}

企业资料：
${ctx}

输出 Markdown：
## 中文画面描述
## 英文提示词（Positive，逗号分隔，含风格/光线/镜头/分辨率关键词）
## 负向提示词
## 建议尺寸与版本（1:1 / 3:4 / 16:9）
## 批量变体（3 条，改主体或场景）`
  }
};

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

  ctx.progress(90, '整理产出');

  return {
    type,
    title: payload.title,
    content,
    model,
    createdAt: new Date().toISOString()
  };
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
