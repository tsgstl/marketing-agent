import type { Material, Task, TaskDraft } from '../shared/types'
import { buildExecutionPlan } from '../shared/logic'
import { buildSvgAsset } from './exporters'

export type GenerationEvent = (event: { taskId?: string; stage: string; progress: number; message: string }) => void

export class MockModelGateway {
  constructor(private readonly emit: GenerationEvent = () => undefined) {}

  async generatePlan(goal: string, materials: Material[]): Promise<TaskDraft[]> {
    this.emit({ stage: 'reasoning', progress: 20, message: '正在理解营销目标与企业资料' })
    await this.delay(150)
    const drafts = buildExecutionPlan(goal, materials.map((item) => item.name))
    this.emit({ stage: 'reasoning', progress: 100, message: `已生成 ${drafts.length} 项执行任务` })
    return drafts
  }

  async generateAsset(task: Task, materials: Material[]): Promise<{ content: string; extension: string; kind: string; meta: string }> {
    const materialSummary = materials.map((item) => item.name).join('、') || '企业知识库'
    for (const progress of [20, 50, 80]) {
      await this.delay(80)
      this.emit({ taskId: task.id, stage: task.type, progress, message: `模型正在生成：${task.title}` })
    }
    if (task.type === 'image' || task.type === 'poster') {
      return {
        content: buildSvgAsset(task.title, materialSummary),
        extension: 'svg',
        kind: task.type,
        meta: `目标说明：${task.payload}\n参考素材：${materialSummary}\n模型：mock-vision`
      }
    }
    if (task.type.startsWith('video:')) {
      return {
        content: `MODE=video\nTYPE=${task.type}\nTITLE=${task.title}\nREFERENCES=${materialSummary}\nSTORYBOARD=开场钩子→卖点展示→信任背书→行动号召\n${task.payload}`,
        extension: 'txt',
        kind: task.type,
        meta: `视频类型：${task.type}\n目标说明：${task.payload}\n参考素材：${materialSummary}\n模型：mock-video`
      }
    }
    return {
      content: `# ${task.title}\n\n${task.payload}\n\n参考素材：${materialSummary}\n\n## 建议结构\n1. 目标人群\n2. 核心卖点\n3. 内容表达\n4. 转化动作\n`,
      extension: 'md',
      kind: task.type,
      meta: `目标说明：${task.payload}\n参考素材：${materialSummary}\n模型：mock-reasoner`
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}
