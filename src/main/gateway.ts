import path from 'node:path'
import os from 'node:os'
import express from 'express'
import multer from 'multer'
import QRCode from 'qrcode'
import { WebSocketServer } from 'ws'
import type { Server } from 'node:http'
import type { AssistantCommand, Config, GatewayStatus, MaterialCategory } from '../shared/types'
import { parseAssistantCommand } from '../shared/logic'
import { exportAsset } from './exporters'
import { Store, type MaterialInput } from './repository'

export type GatewayEmitter = (channel: string, payload: unknown) => void

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 80 * 1024 * 1024 } })

function getLanIp(): string {
  const entries = Object.values(os.networkInterfaces()).flat()
  return entries.find((item) => item && item.family === 'IPv4' && !item.internal)?.address ?? '127.0.0.1'
}

export class Gateway {
  private token = ''
  private server?: Server
  private wss?: WebSocketServer
  private status: GatewayStatus | null = null

  constructor(private readonly store: Store, private readonly emit: GatewayEmitter, private readonly mobileDir: string) {}

  getStatus(): GatewayStatus {
    if (this.status) return this.status
    const config = this.store.getConfig()
    const lanIp = getLanIp()
    const port = config.gateway.port
    const token = this.token || Math.random().toString(36).slice(2, 10)
    this.token = token
    const url = `http://${lanIp}:${port}/?token=${token}`
    this.status = {
      running: Boolean(this.server),
      port,
      lanIp,
      token,
      url,
      qrDataUrl: ''
    }
    void QRCode.toDataURL(url, { width: 360, margin: 1, color: { dark: '#34E7FF', light: '#070B14' } })
      .then((dataUrl) => { if (this.status) this.status.qrDataUrl = dataUrl })
      .catch(() => undefined)
    return this.status
  }

  async start(): Promise<GatewayStatus> {
    if (this.server) return this.getStatus()
    const app = express()
    app.use(express.json({ limit: '20mb' }))
    app.use((req, res, next) => {
      const supplied = String(req.query.token || req.headers.authorization?.replace(/^Bearer\s+/i, '') || '')
      if (req.path !== '/' && req.path !== '/health' && supplied !== this.getStatus().token) {
        res.status(401).json({ error: 'invalid token' })
        return
      }
      next()
    })

    const mobileDir = path.join(__dirname, '../mobile')
    app.use(express.static(mobileDir))
    app.get('/health', (_req, res) => res.json({ ok: true }))

    app.get('/api/status', (_req, res) => res.json(this.getStatus()))
    app.get('/api/config', (_req, res) => res.json(this.store.getConfig()))
    app.put('/api/config', (req, res) => res.json(this.store.saveConfig(req.body as Partial<Config>)))

    app.get('/api/materials', (_req, res) => res.json(this.store.listMaterials()))
    app.post('/api/materials', upload.single('file'), (req, res) => {
      if (!req.file) { res.status(400).json({ error: 'file required' }); return }
      const input: MaterialInput = {
        name: req.file.originalname,
        category: (req.body.category || 'document') as MaterialCategory,
        type: req.file.mimetype || 'application/octet-stream',
        data: new Uint8Array(req.file.buffer),
        textContent: String(req.body.textContent || ''),
        tags: String(req.body.tags || '').split(',').map((item) => item.trim()).filter(Boolean)
      }
      const filePath = this.store.writeMaterialFile(input.name, input.data)
      const material = this.store.addMaterial({ ...input, filePath, textContent: input.textContent || '', tags: input.tags || [] })
      this.emit('material', material)
      res.status(201).json(material)
    })
    app.delete('/api/materials/:id', (req, res) => {
      this.store.removeMaterial(req.params.id)
      this.emit('material', { deleted: req.params.id })
      res.json({ ok: true })
    })

    app.get('/api/plans', (_req, res) => res.json(this.store.listPlans()))
    app.post('/api/plans', (req, res) => {
      const plan = this.store.createPlan(String(req.body.name || ''), String(req.body.goal || ''))
      this.emit('plan', plan)
      res.status(201).json(plan)
    })
    app.get('/api/plans/:id', (req, res) => {
      const plan = this.store.getPlan(req.params.id)
      if (!plan) { res.status(404).json({ error: 'plan not found' }); return }
      res.json({ plan, tasks: this.store.listTasks(plan.id) })
    })
    app.put('/api/plans/:id', async (req, res) => {
      if (req.body.generate === true) {
        try { res.json(await this.generateMobilePlan(req.params.id)) }
        catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : String(error) }) }
        return
      }
      res.json(this.store.updatePlan(req.params.id, req.body))
    })

    app.get('/api/tasks', (req, res) => res.json(this.store.listTasks(req.query.planId as string | undefined)))
    app.put('/api/tasks/:id', (req, res) => res.json(this.store.updateTask(req.params.id, req.body)))

    app.post('/api/content/generate', async (req, res) => {
      const plan = this.store.createPlan('内容生产任务', String(req.body.title || 'AI生成任务'))
      this.store.updatePlan(plan.id, { status: 'ready' })
      const [task] = this.store.createTasks(plan.id, [{
        title: String(req.body.title || 'AI生成任务'),
        type: String(req.body.kind || 'post'),
        payload: String(req.body.payload || '')
      }])
      try {
        const asset = await this.runMobileTask(task.id)
        this.emit('task-generated', { task, asset })
        res.status(201).json(asset)
      } catch (error) {
        res.status(500).json({ error: error instanceof Error ? error.message : String(error) })
      }
    })

    app.get('/api/assets', (_req, res) => res.json(this.store.listAssets()))
    app.post('/api/assets/:id/export', async (req, res) => {
      const asset = this.store.getAsset(req.params.id)
      if (!asset) { res.status(404).json({ error: 'asset not found' }); return }
      try {
        const format = String(req.body.format || 'docx') as 'docx' | 'pdf' | 'pptx' | 'mp4'
        const filePath = await exportAsset(asset, format, this.store.exportsDir)
        res.json({ filePath })
      } catch (error) {
        res.status(500).json({ error: error instanceof Error ? error.message : String(error) })
      }
    })

    app.get('/api/templates', (_req, res) => res.json(this.store.listTemplates()))
    app.get('/api/templates/:id', (req, res) => res.json(this.store.getTemplate(req.params.id) ?? { error: 'not found' }))

    app.post('/api/assistant', (req, res) => {
      const command = parseAssistantCommand(String(req.body.text || '')) as AssistantCommand
      this.emit('assistant', command)
      res.json(command)
    })

    this.server = app.listen(this.getStatus().port, '0.0.0.0')
    this.wss = new WebSocketServer({ server: this.server, path: '/ws' })
    this.wss.on('connection', (socket, request) => {
      const token = new URL(request.url || '/', 'http://localhost').searchParams.get('token')
      if (token !== this.getStatus().token) { socket.close(1008, 'invalid token'); return }
      socket.send(JSON.stringify({ channel: 'connected', payload: { ok: true } }))
    })
    this.status = null
    const status = this.getStatus()
    status.running = true
    return status
  }

  async stop(): Promise<GatewayStatus> {
    this.wss?.close()
    this.server?.close()
    this.wss = undefined
    this.server = undefined
    const status = this.getStatus()
    status.running = false
    return status
  }

  private async generateMobilePlan(planId: string) {
    const plan = this.store.getPlan(planId)
    if (!plan) throw new Error('Plan not found')
    this.store.updatePlan(planId, { status: 'running' })
    const { MockModelGateway } = await import('./providers')
    const gatewayModel = new MockModelGateway((event) => this.emit('generation', event))
    const drafts = await gatewayModel.generatePlan(plan.goal, this.store.listMaterials())
    this.store.createTasks(planId, drafts)
    this.store.updatePlan(planId, { status: 'ready' })
    const result = { planId, tasks: this.store.listTasks(planId) }
    this.emit('plan-generated', result)
    return result
  }

  private async runMobileTask(taskId: string) {
    const { MockModelGateway } = await import('./providers')
    const gatewayModel = new MockModelGateway((event) => this.emit('generation', event))
    const task = this.store.getTask(taskId)
    if (!task) throw new Error('Task not found')
    this.store.updateTask(taskId, { status: 'running', progress: 5 })
    const result = await gatewayModel.generateAsset(task, this.store.listMaterials())
    const filePath = this.store.writeGeneratedFile(`${task.title}.${result.extension}`, result.content)
    const asset = this.store.addAsset({ taskId, kind: result.kind, title: task.title, filePath, meta: result.meta })
    this.store.updateTask(taskId, { status: 'done', progress: 100 })
    return asset
  }

  broadcast(channel: string, payload: unknown): void {
    if (!this.wss) return
    const message = JSON.stringify({ channel, payload })
    for (const client of this.wss.clients) {
      if (client.readyState === client.OPEN) client.send(message)
    }
  }
}




