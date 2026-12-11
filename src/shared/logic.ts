import type { AssistantCommand, TaskDraft, VideoType } from './types'

export const VIDEO_TYPES: Array<{ value: VideoType; label: string; glyph: string }> = [
  { value: 'product', label: '产品介绍', glyph: '◈' },
  { value: 'ancient', label: '古代创意', glyph: '卷' },
  { value: 'drama', label: '短剧', glyph: '剧' },
  { value: 'commerce', label: '带货', glyph: '￥' },
  { value: 'music', label: '音乐产品结合', glyph: '♫' },
  { value: 'showcase', label: '多维度产品展示', glyph: '◇' },
  { value: 'persona', label: '虚拟/植入人物形象', glyph: '人' }
]

export function safeFileName(name: string): string {
  const forbidden = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*'])
  const cleaned = Array.from(name)
    .map((char) => (forbidden.has(char) ? '_' : char))
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code >= 32 && code <= 126 || code >= 0x4E00 && code <= 0x9FFF
    })
    .join('')
  return cleaned.trim().slice(0, 120) || 'untitled'
}
export function buildExecutionPlan(goal: string, materialNames: string[] = []): TaskDraft[] {
  const target = goal.trim() || '提升品牌曝光与询盘转化'
  const materialHint = materialNames.length ? `引用素材：${materialNames.slice(0, 5).join('、')}` : '使用知识库资料'
  const drafts: TaskDraft[] = [
    {
      title: '企业卖点提炼',
      type: 'reasoning',
      payload: `目标：${target}。${materialHint}。输出核心卖点、目标人群、差异化表达。`
    },
    {
      title: '营销主视觉生成',
      type: 'image',
      payload: `根据目标“${target}”生成营销主视觉创意。${materialHint}。`
    },
    {
      title: '朋友圈/社群图文生成',
      type: 'post',
      payload: `根据目标“${target}”生成可直接发布的图文内容。${materialHint}。`
    },
    {
      title: '海报版式生成',
      type: 'poster',
      payload: `根据目标“${target}”生成海报结构与文案。${materialHint}。`
    },
    {
      title: '产品介绍视频脚本',
      type: 'videoScript',
      payload: `根据目标“${target}”生成60秒产品介绍视频脚本。${materialHint}。`
    }
  ]

  if (/视频|短视频|短剧|带货|直播|虚拟人/.test(target)) {
    for (const item of VIDEO_TYPES) {
      drafts.push({
        title: `${item.label}视频生成`,
        type: `video:${item.value}`,
        payload: `视频类型：${item.label}。目标：${target}。${materialHint}。`
      })
    }
  }

  if (/文档|介绍|手册|方案|PPT/.test(target)) {
    drafts.push({
      title: '产品介绍文档生成',
      type: 'document',
      payload: `根据目标“${target}”生成产品介绍文档。${materialHint}。`
    })
  }

  return drafts
}

export function parseAssistantCommand(text: string): AssistantCommand {
  const raw = text.trim()
  if (/打开|进入|跳转/.test(raw)) {
    const pages: Array<[RegExp, string]> = [
      [/工作台|首页/, 'dashboard'],
      [/素材|知识库/, 'materials'],
      [/计划/, 'plans'],
      [/内容|图文|海报/, 'content'],
      [/视频/, 'video'],
      [/模型|配置|后台/, 'settings'],
      [/移动|扫码/, 'mobile'],
      [/摄像|采集/, 'capture']
    ]
    const page = pages.find(([pattern]) => pattern.test(raw))?.[1] ?? 'dashboard'
    return { intent: 'navigate', page, raw }
  }
  if (/创建|新建/.test(raw) && /计划/.test(raw)) {
    return { intent: 'create-plan', value: raw.replace(/.*(计划|方案)/, '').trim() || raw, raw }
  }
  if (/生成|执行/.test(raw) && /计划|方案/.test(raw)) {
    return { intent: 'generate-plan', value: raw, raw }
  }
  if (/运行|执行/.test(raw) && /任务/.test(raw)) {
    return { intent: 'run-task', value: raw.match(/[a-f0-9-]{8,}/)?.[0], raw }
  }
  if (/导出|下载/.test(raw)) {
    const format = (raw.match(/word|pdf|ppt|mp4/i)?.[0] ?? 'docx').toLowerCase()
    return { intent: 'export', value: format === 'ppt' ? 'pptx' : format, raw }
  }
  if (/模型|切换/.test(raw)) {
    return { intent: 'set-model', value: raw.match(/deepseek|boli[-\w]*|custom/i)?.[0], raw }
  }
  if (/查找|搜索|素材/.test(raw)) {
    return { intent: 'search-material', value: raw.replace(/.*(查找|搜索)/, '').trim(), raw }
  }
  if (/摄像|拍照|录制/.test(raw)) {
    return { intent: 'capture', raw }
  }
  return { intent: 'unknown', raw }
}



