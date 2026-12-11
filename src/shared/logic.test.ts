import { describe, expect, it } from 'vitest'
import { buildExecutionPlan, parseAssistantCommand, safeFileName } from './logic'

describe('shared logic', () => {
  it('maps a video goal to all seven video types', () => {
    const tasks = buildExecutionPlan('生成短视频带货计划', ['product.png'])
    const videos = tasks.filter((task) => task.type.startsWith('video:'))
    expect(videos).toHaveLength(7)
    expect(tasks[0].payload).toContain('product.png')
  })

  it('parses assistant commands', () => {
    expect(parseAssistantCommand('打开视频中心')).toMatchObject({ intent: 'navigate', page: 'video' })
    expect(parseAssistantCommand('创建一个新能源推广计划')).toMatchObject({ intent: 'create-plan' })
    expect(parseAssistantCommand('导出PDF')).toMatchObject({ intent: 'export', value: 'pdf' })
  })

  it('sanitizes export filenames', () => {
    expect(safeFileName('a/b:c*.txt')).toBe('a_b_c_.txt')
    expect(safeFileName('')).toBe('untitled')
  })
})
