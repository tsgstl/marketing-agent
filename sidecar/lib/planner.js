/**
 * 计划引擎：营销目标 → 检索知识库 → LLM 生成结构化执行方案与任务清单。
 */
const gw = require('./modelGateway');
const kb = require('./kb');
const store = require('./store');

const PLAN_SCHEMA_HINT = `严格输出 JSON，不要任何解释、不要 markdown 代码块围栏：
{
  "title": "计划标题",
  "goal": "复述并细化营销目标",
  "audience": "目标人群画像",
  "positioning": "一句话核心卖点",
  "channels": ["抖音","小红书"],
  "kpi": [{"name":"指标","target":"目标值"}],
  "phases": [
    {
      "name": "阶段名",
      "durationDays": 7,
      "tasks": [
        {
          "type": "image|copywriting|poster|script|video|document",
          "title": "任务标题",
          "detail": "要做成什么样，越具体越好",
          "deliverable": "产出物描述"
        }
      ]
    }
  ],
  "risks": ["风险与应对"]
}`;

function extractJson(text) {
  if (!text) throw new Error('模型返回为空');

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;

  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('模型未返回合法 JSON');

  const raw = candidate.slice(start, end + 1);
  try {
    return JSON.parse(raw);
  } catch (e) {
    const repaired = raw
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u201c\u201d]/g, '"');
    return JSON.parse(repaired);
  }
}

/** 生成计划 */
async function generate({ goal, industry, budget, channels, modelId, extra }, ctx) {
  ctx.progress(10, '检索企业知识库');

  let contexts = [];
  try {
    contexts = await kb.search(goal, 6);
  } catch (e) {
    ctx.log(`知识库检索降级：${e.message}`);
  }

  ctx.progress(30, `命中 ${contexts.length} 段企业资料`);

  const kbBlock = contexts.length
    ? contexts
        .map((c, i) => `【资料${i + 1}】${c.text.replace(/\s+/g, ' ').slice(0, 600)}`)
        .join('\n\n')
    : '（知识库为空，按通用行业经验输出，并在 risks 中提示需补充企业资料）';

  const messages = [
    {
      role: 'system',
      content:
        '你是资深企业营销策划总监，擅长为中小制造企业与实体门店做可落地的营销方案。你只输出 JSON。'
    },
    {
      role: 'user',
      content: `请基于以下企业资料，输出一份可执行的营销计划。

营销目标：${goal}
行业：${industry || '未指定'}
预算档位：${budget || '未指定'}
主投渠道：${Array.isArray(channels) && channels.length ? channels.join('、') : '未指定'}
补充要求：${extra || '无'}

企业资料：
${kbBlock}

${PLAN_SCHEMA_HINT}

要求：
1. phases 2-4 个，每个 phase 的 tasks 3-6 条；
2. task.type 只能取 image / copywriting / poster / script / video / document；
3. 任务标题要具体到"做什么内容"，不要写"做图"这种空话；
4. 如果知识库缺少关键信息，在 risks 里明确指出缺什么。`
    }
  ];

  ctx.progress(45, '模型生成方案中（可能需要 30-90 秒）');

  const { content, model } = await gw.chat({
    modelId,
    messages,
    temperature: 0.6,
    maxTokens: 3500
  });

  ctx.progress(85, '解析方案结构');

  const plan = extractJson(content);

  const phases = (plan.phases || []).map((p, pi) => ({
    name: p.name || `阶段${pi + 1}`,
    durationDays: Number(p.durationDays) || 7,
    tasks: (p.tasks || []).map((t) => ({
      type: ['image', 'copywriting', 'poster', 'script', 'video', 'document'].includes(
        t.type
      )
        ? t.type
        : 'copywriting',
      title: t.title || '未命名任务',
      detail: t.detail || '',
      deliverable: t.deliverable || ''
    }))
  }));

  const totalTasks = phases.reduce((n, p) => n + p.tasks.length, 0);
  ctx.progress(95, `方案完成，共 ${totalTasks} 个任务`);

  return {
    title: plan.title || `营销计划：${goal.slice(0, 20)}`,
    goal: plan.goal || goal,
    audience: plan.audience || '',
    positioning: plan.positioning || '',
    channels: plan.channels || channels || [],
    kpi: plan.kpi || [],
    phases,
    risks: plan.risks || [],
    model,
    contextCount: contexts.length,
    contextRefs: contexts.map((c) => c.assetId)
  };
}

/** 把计划展开成任务队列任务 */
function taskSpecsFromPlan(plan) {
  const specs = [];
  for (const phase of plan.phases) {
    for (const t of phase.tasks) {
      specs.push({
        phase: phase.name,
        ...t
      });
    }
  }
  return specs;
}

async function savePlan(plan) {
  const record = {
    id: store.uid('plan'),
    ...plan,
    status: 'draft',
    createdAt: new Date().toISOString()
  };
  const list = store.read('plans', []);
  list.push(record);
  await store.write('plans', list);
  store.log('plan', { event: 'create', id: record.id, tasks: countTasks(record) });
  return record;
}

function countTasks(plan) {
  return (plan.phases || []).reduce((n, p) => n + (p.tasks?.length || 0), 0);
}

module.exports = { generate, savePlan, taskSpecsFromPlan, extractJson, countTasks };
