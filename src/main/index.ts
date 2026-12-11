import { app, BrowserWindow, Menu, ipcMain, shell } from 'electron'
import path from 'node:path'
import type { Asset, Config, ExportFormat, Material, Task } from '../shared/types'
import { parseAssistantCommand } from '../shared/logic'
import { Store, type MaterialInput } from './repository'
import { MockModelGateway, type GenerationEvent } from './providers'
import { exportAsset } from './exporters'
import { Gateway, type GatewayEmitter } from './gateway'

app.setName('superagent-pro')

let mainWindow: BrowserWindow | null = null
let store: Store
let model: MockModelGateway
let gateway: Gateway

const emitToRenderer = (channel: string, payload: unknown): void => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload)
}

const emitGateway: GatewayEmitter = (channel, payload) => {
  gateway?.broadcast(channel, payload)
}

const emitGeneration: GenerationEvent = (event) => {
  emitToRenderer('generation-event', event)
  emitGateway('generation', event)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1200,
    minHeight: 720,
    title: 'SuperAgent Pro · 智能营销智能体',
    backgroundColor: '#070B14',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  Menu.setApplicationMenu(null)
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) mainWindow.loadURL(devUrl)
  else mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
}

function registerIpc(): void {
  const on = (channel: string, handler: (...args: any[]) => any) => ipcMain.handle(channel, handler)

  on('app:getConfig', () => store.getConfig())
  on('app:saveConfig', (_event, patch: Partial<Config>) => {
    const config = store.saveConfig(patch)
    emitToRenderer('config-changed', config)
    return config
  })
  on('app:openPath', async (_event, filePath: string) => shell.openPath(filePath))

  on('material:list', () => store.listMaterials())
  on('material:add', (_event, input: MaterialInput) => {
    const filePath = store.writeMaterialFile(input.name, input.data)
    const material = store.addMaterial({
      name: input.name,
      category: input.category,
      type: input.type,
      filePath,
      textContent: input.textContent || extractTextPreview(input.data, input.type),
      tags: input.tags || []
    })
    emitGateway('material', material)
    return material
  })
  on('material:remove', (_event, id: string) => {
    store.removeMaterial(id)
    emitGateway('material', { deleted: id })
    return true
  })

  on('plan:list', () => store.listPlans())
  on('plan:create', (_event, payload: { name: string; goal: string; autoGenerate?: boolean }) => {
    const plan = store.createPlan(payload.name, payload.goal)
    emitGateway('plan', plan)
    if (payload.autoGenerate) generatePlanInternal(plan.id)
    return plan
  })
  on('plan:get', (_event, id: string) => ({
    plan: store.getPlan(id),
    tasks: store.listTasks(id)
  }))
  on('plan:generate', (_event, id: string) => generatePlanInternal(id))
  on('plan:update', (_event, payload: { id: string; patch: Partial<{ name: string; goal: string; status: 'draft' | 'ready' | 'running' | 'done' }> }) => {
    const plan = store.updatePlan(payload.id, payload.patch)
    emitGateway('plan', plan)
    return plan
  })

  on('task:list', (_event, planId?: string) => store.listTasks(planId))
  on('task:update', (_event, payload: { id: string; patch: Partial<Pick<Task, 'title' | 'status' | 'progress' | 'payload'>> }) => store.updateTask(payload.id, payload.patch))
  on('task:run', (_event, id: string) => runTaskInternal(id))
  on('content:generate', (_event, payload: { kind: string; title: string; payload: string }) => {
    const plan = store.createPlan('内容生产任务', payload.title)
    store.updatePlan(plan.id, { status: 'ready' })
    const [task] = store.createTasks(plan.id, [{ title: payload.title, type: payload.kind, payload: payload.payload }])
    return runTaskInternal(task.id)
  })

  on('asset:list', () => store.listAssets())
  on('asset:export', (_event, payload: { id: string; format: ExportFormat }) => {
    const asset = store.getAsset(payload.id)
    if (!asset) throw new Error('Asset not found')
    return exportAsset(asset, payload.format, store.exportsDir)
  })
  on('asset:openFolder', () => shell.openPath(store.exportsDir))

  on('template:list', () => store.listTemplates())
  on('template:teardown', (_event, id: string) => {
    const template = store.getTemplate(id)
    if (!template) return null
    return {
      ...template,
      breakdown: [
        `钩子：${template.structure.split('→')[0]}`,
        `中段：${template.structure.split('→').slice(1, -1).join(' → ')}`,
        `收口：${template.structure.split('→').slice(-1)[0]}`,
        `参考指标：${template.metrics}`,
        '复刻建议：保留前3秒强刺激，中段每8秒给一次信息增量，结尾明确引导动作。'
      ]
    }
  })

  on('hardware:saveCapture', (_event, payload: { name: string; type: string; data: Uint8Array; withAudio?: boolean }) => {
    const file = store.writeGeneratedFile(payload.name, Buffer.from(payload.data))
    const material = store.addMaterial({
      name: payload.name,
      category: 'capture',
      type: payload.type,
      filePath: file,
      textContent: payload.withAudio ? '本机摄像头与麦克风采集素材' : '本机摄像头采集素材',
      tags: ['camera', payload.withAudio ? 'audio' : 'image']
    })
    emitGateway('material', material)
    return material
  })

  on('gateway:getStatus', () => gateway.getStatus())
  on('gateway:start', () => gateway.start())
  on('gateway:stop', () => gateway.stop())

  on('assistant:command', async (_event, text: string) => {
    const command = parseAssistantCommand(text)
    const materials = store.listMaterials()
    const plans = store.listPlans()
    const tasks = store.listTasks()
    const assets = store.listAssets()
    let message = '已执行指令'
    let data: unknown = null

    if (command.intent === 'create-plan') {
      const goal = command.value || command.raw
      const plan = store.createPlan(goal.slice(0, 18), goal)
      message = `已创建计划「${plan.name}」`
      data = plan
    } else if (command.intent === 'generate-plan') {
      const plan = plans.find((item) => item.status === 'draft') ?? plans[0]
      if (!plan) message = '没有可生成的计划'
      else { await generatePlanInternal(plan.id); message = `已生成计划「${plan.name}」的执行任务`; data = plan.id }
    } else if (command.intent === 'run-task') {
      const task = (command.value && tasks.find((item) => item.id === command.value)) ?? tasks.find((item) => item.status !== 'done')
      if (!task) message = '没有可执行任务'
      else { await runTaskInternal(task.id); message = `已执行任务「${task.title}」`; data = task.id }
    } else if (command.intent === 'export') {
      const asset = assets[0]
      if (!asset) message = '暂无可导出内容'
      else {
        const format = (command.value === 'pdf' || command.value === 'pptx' || command.value === 'mp4' ? command.value : 'docx') as ExportFormat
        data = await exportAsset(asset, format, store.exportsDir)
        message = `已导出：${data}`
      }
    } else if (command.intent === 'set-model') {
      if (command.value) {
        const config = store.saveConfig({ llmModel: command.value })
        message = `模型已切换为 ${config.llmModel}`
        data = config
      }
    } else if (command.intent === 'search-material') {
      const keyword = (command.value || '').toLowerCase()
      data = materials.filter((item) => item.name.toLowerCase().includes(keyword) || item.textContent.toLowerCase().includes(keyword))
      message = `找到 ${(data as Material[]).length} 条相关素材`
    } else if (command.intent === 'capture') {
      message = '已打开发布采集台'
    } else if (command.intent === 'navigate') {
      message = `已跳转到${command.page || '工作台'}`
    } else {
      message = '可识别指令：打开视频中心、创建计划、生成计划、运行任务、导出PDF、搜索素材、切换模型、打开采集台'
    }
    const result = { ...command, message, data, at: new Date().toISOString() }
    emitToRenderer('assistant-result', result)
    emitGateway('assistant', result)
    return result
  })
}

function extractTextPreview(data: Uint8Array, type: string): string {
  if (type.includes('text') || /\.(txt|md|csv)$/i.test(type)) {
    return Buffer.from(data).toString('utf8').slice(0, 5000)
  }
  return ''
}

async function generatePlanInternal(planId: string) {
  const plan = store.getPlan(planId)
  if (!plan) throw new Error('Plan not found')
  store.updatePlan(planId, { status: 'running' })
  const tasks = await model.generatePlan(plan.goal, store.listMaterials())
  store.createTasks(planId, tasks)
  store.updatePlan(planId, { status: 'ready' })
  const result = { planId, tasks: store.listTasks(planId) }
  emitToRenderer('plan-generated', result)
  emitGateway('plan-generated', result)
  return result
}

async function runTaskInternal(taskId: string): Promise<Asset> {
  const task = store.getTask(taskId)
  if (!task) throw new Error('Task not found')
  store.updateTask(taskId, { status: 'running', progress: 5 })
  try {
    const result = await model.generateAsset(task, store.listMaterials())
    const filePath = store.writeGeneratedFile(`${task.title}.${result.extension}`, result.content)
    const asset = store.addAsset({ taskId, kind: result.kind, title: task.title, filePath, meta: result.meta })
    store.updateTask(taskId, { status: 'done', progress: 100 })
    emitToRenderer('task-generated', { task: store.getTask(taskId), asset })
    emitGateway('task-generated', { task: store.getTask(taskId), asset })
    return asset
  } catch (error) {
    store.updateTask(taskId, { status: 'failed', progress: 0, payload: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

app.whenReady().then(async () => {
  const dataRoot = path.join(app.getPath('userData'), 'data')
  store = new Store(dataRoot)
  model = new MockModelGateway(emitGeneration)
  gateway = new Gateway(store, emitGateway, path.join(app.getAppPath(), 'src/mobile'))
  registerIpc()
  createWindow()
  const config = store.getConfig()
  if (config.gateway.lanEnabled) {
    try { await gateway.start() } catch (error) { emitToRenderer('gateway-error', String(error)) }
  }
})

app.on('window-all-closed', () => {
  void gateway?.stop()
  app.quit()
})


