import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import type { Asset, Material, MaterialCategory, Plan, Task, TaskDraft, Template, VideoType } from '../shared/types'
import { ConfigStore } from './config'

const now = () => new Date().toISOString()
const json = (value: unknown) => JSON.stringify(value ?? {})
const parseJson = <T>(value: string, fallback: T): T => {
  try { return JSON.parse(value) as T } catch { return fallback }
}

export class Store {
  readonly root: string
  readonly filesDir: string
  readonly exportsDir: string
  readonly configStore: ConfigStore
  private readonly db: Database.Database

  constructor(root: string) {
    this.root = root
    this.filesDir = path.join(root, 'files')
    this.exportsDir = path.join(root, 'exports')
    fs.mkdirSync(this.filesDir, { recursive: true })
    fs.mkdirSync(this.exportsDir, { recursive: true })
    this.configStore = new ConfigStore(root)
    this.db = new Database(path.join(root, 'agent.db'))
    this.init()
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS materials (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        type TEXT NOT NULL,
        filePath TEXT NOT NULL,
        textContent TEXT NOT NULL,
        tags TEXT NOT NULL,
        createdAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS plans (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        goal TEXT NOT NULL,
        status TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        planId TEXT NOT NULL,
        title TEXT NOT NULL,
        type TEXT NOT NULL,
        status TEXT NOT NULL,
        progress INTEGER NOT NULL,
        payload TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        taskId TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        filePath TEXT NOT NULL,
        meta TEXT NOT NULL,
        createdAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        videoType TEXT NOT NULL,
        structure TEXT NOT NULL,
        metrics TEXT NOT NULL,
        createdAt TEXT NOT NULL
      );
    `)
    const count = (this.db.prepare('SELECT COUNT(*) AS count FROM templates').get() as { count: number }).count
    if (count === 0) this.seedTemplates()
  }

  private seedTemplates(): void {
    const templates: Array<[string, VideoType, string, string]> = [
      ['3秒钩子产品爆款', 'product', '痛点开场→产品亮相→卖点三连→转化口令', '完播率38% 转化率6.2%'],
      ['古风反转种草', 'ancient', '古风场景→冲突对白→现代产品 reversal→记忆点收尾', '完播率42% 分享率9%'],
      ['职场短剧植入', 'drama', '尴尬困境→同事反转→产品解决→情绪金句', '完播率45% 评论率7%'],
      ['直播带货高能口播', 'commerce', '价格锚点→赠品堆叠→倒计时逼单→评论引导', '成交率8.1%'],
      ['音乐节奏产品混剪', 'music', '强节拍开场→镜头卡点→产品细节快切→品牌定格', '完播率51%'],
      ['多维度参数展示', 'showcase', '全景→细节→场景→对比→结论', '收藏率12%'],
      ['虚拟人讲解模板', 'persona', '虚拟主持开场→图文联动→口播讲解→CTA', '完播率36%']
    ]
    const insert = this.db.prepare('INSERT INTO templates VALUES (?, ?, ?, ?, ?, ?)')
    const tx = this.db.transaction(() => {
      for (const [name, videoType, structure, metrics] of templates) {
        insert.run(randomUUID(), name, videoType, structure, metrics, now())
      }
    })
    tx()
  }

  getConfig() { return this.configStore.get() }
  saveConfig(patch: Parameters<ConfigStore['save']>[0]) { return this.configStore.save(patch) }

  listMaterials(): Material[] {
    return (this.db.prepare('SELECT * FROM materials ORDER BY createdAt DESC').all() as any[]).map((row) => ({
      ...row,
      tags: parseJson<string[]>(row.tags, [])
    }))
  }

  addMaterial(input: Omit<Material, 'id' | 'createdAt'>): Material {
    const material: Material = { ...input, id: randomUUID(), createdAt: now() }
    this.db.prepare('INSERT INTO materials VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      material.id, material.name, material.category, material.type, material.filePath,
      material.textContent, json(material.tags), material.createdAt
    )
    return material
  }

  removeMaterial(id: string): void {
    this.db.prepare('DELETE FROM materials WHERE id = ?').run(id)
  }

  listPlans(): Plan[] {
    return this.db.prepare('SELECT * FROM plans ORDER BY updatedAt DESC').all() as Plan[]
  }

  createPlan(name: string, goal: string): Plan {
    const timestamp = now()
    const plan: Plan = { id: randomUUID(), name: name || goal.slice(0, 18), goal, status: 'draft', createdAt: timestamp, updatedAt: timestamp }
    this.db.prepare('INSERT INTO plans VALUES (?, ?, ?, ?, ?, ?)').run(plan.id, plan.name, plan.goal, plan.status, plan.createdAt, plan.updatedAt)
    return plan
  }

  getPlan(id: string): Plan | undefined {
    return this.db.prepare('SELECT * FROM plans WHERE id = ?').get(id) as Plan | undefined
  }

  updatePlan(id: string, patch: Partial<Pick<Plan, 'name' | 'goal' | 'status'>>): Plan | undefined {
    const current = this.getPlan(id)
    if (!current) return undefined
    const next = { ...current, ...patch, updatedAt: now() }
    this.db.prepare('UPDATE plans SET name = ?, goal = ?, status = ?, updatedAt = ? WHERE id = ?').run(next.name, next.goal, next.status, next.updatedAt, id)
    return next
  }

  createTasks(planId: string, drafts: TaskDraft[]): Task[] {
    const insert = this.db.prepare('INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const timestamp = now()
    const tasks = drafts.map((draft) => ({
      id: randomUUID(), planId, title: draft.title, type: draft.type,
      status: 'draft' as const, progress: 0, payload: draft.payload,
      createdAt: timestamp, updatedAt: timestamp
    }))
    const tx = this.db.transaction(() => {
      for (const task of tasks) insert.run(task.id, task.planId, task.title, task.type, task.status, task.progress, task.payload, task.createdAt, task.updatedAt)
    })
    tx()
    return tasks
  }

  listTasks(planId?: string): Task[] {
    if (planId) return this.db.prepare('SELECT * FROM tasks WHERE planId = ? ORDER BY createdAt ASC').all(planId) as Task[]
    return this.db.prepare('SELECT * FROM tasks ORDER BY createdAt DESC').all() as Task[]
  }

  getTask(id: string): Task | undefined {
    return this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Task | undefined
  }

  updateTask(id: string, patch: Partial<Pick<Task, 'title' | 'status' | 'progress' | 'payload'>>): Task | undefined {
    const current = this.getTask(id)
    if (!current) return undefined
    const next = { ...current, ...patch, updatedAt: now() }
    this.db.prepare('UPDATE tasks SET title = ?, status = ?, progress = ?, payload = ?, updatedAt = ? WHERE id = ?')
      .run(next.title, next.status, next.progress, next.payload, next.updatedAt, id)
    return next
  }

  addAsset(input: Omit<Asset, 'id' | 'createdAt'>): Asset {
    const asset: Asset = { ...input, id: randomUUID(), createdAt: now() }
    this.db.prepare('INSERT INTO assets VALUES (?, ?, ?, ?, ?, ?, ?)').run(asset.id, asset.taskId, asset.kind, asset.title, asset.filePath, asset.meta, asset.createdAt)
    return asset
  }

  listAssets(): Asset[] {
    return this.db.prepare('SELECT * FROM assets ORDER BY createdAt DESC').all() as Asset[]
  }

  getAsset(id: string): Asset | undefined {
    return this.db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Asset | undefined
  }

  listTemplates(): Template[] {
    return this.db.prepare('SELECT * FROM templates ORDER BY createdAt DESC').all() as Template[]
  }

  getTemplate(id: string): Template | undefined {
    return this.db.prepare('SELECT * FROM templates WHERE id = ?').get(id) as Template | undefined
  }

  writeMaterialFile(name: string, data: Uint8Array): string {
    const safe = `${randomUUID()}-${name.replace(/[<>:"/\\|?*]/g, '_')}`
    const filePath = path.join(this.filesDir, safe)
    fs.writeFileSync(filePath, Buffer.from(data))
    return filePath
  }

  writeGeneratedFile(name: string, content: string | Buffer): string {
    const safe = `${randomUUID()}-${name.replace(/[<>:"/\\|?*]/g, '_')}`
    const filePath = path.join(this.filesDir, safe)
    fs.writeFileSync(filePath, content)
    return filePath
  }
}

export type MaterialInput = {
  name: string
  category: MaterialCategory
  type: string
  data: Uint8Array
  textContent?: string
  tags?: string[]
}
