export type MaterialCategory = 'company' | 'scene' | 'product' | 'people' | 'document' | 'capture'
export type TaskStatus = 'draft' | 'running' | 'done' | 'failed'
export type PlanStatus = 'draft' | 'ready' | 'running' | 'done'
export type VideoType = 'product' | 'ancient' | 'drama' | 'commerce' | 'music' | 'showcase' | 'persona'
export type ExportFormat = 'docx' | 'pdf' | 'pptx' | 'mp4'

export interface ProviderConfig {
  baseUrl: string
  models: string[]
  apiKey?: string
}

export interface Config {
  llmModel: string
  apiKey: string
  baseUrl: string
  providers: Record<string, ProviderConfig>
  gateway: { port: number; lanEnabled: boolean }
  hardware: { cameraEnabled: boolean; microphoneEnabled: boolean }
}

export interface Material {
  id: string
  name: string
  category: MaterialCategory
  type: string
  filePath: string
  textContent: string
  tags: string[]
  createdAt: string
}

export interface Plan {
  id: string
  name: string
  goal: string
  status: PlanStatus
  createdAt: string
  updatedAt: string
}

export interface Task {
  id: string
  planId: string
  title: string
  type: string
  status: TaskStatus
  progress: number
  payload: string
  createdAt: string
  updatedAt: string
}

export interface Asset {
  id: string
  taskId: string
  kind: string
  title: string
  filePath: string
  meta: string
  createdAt: string
}

export interface Template {
  id: string
  name: string
  videoType: VideoType
  structure: string
  metrics: string
  createdAt: string
}

export interface TaskDraft {
  title: string
  type: string
  payload: string
}

export type AssistantIntent =
  | 'navigate'
  | 'create-plan'
  | 'generate-plan'
  | 'run-task'
  | 'export'
  | 'set-model'
  | 'search-material'
  | 'capture'
  | 'unknown'

export interface AssistantCommand {
  intent: AssistantIntent
  page?: string
  value?: string
  raw: string
}

export interface GatewayStatus {
  running: boolean
  port: number
  lanIp: string
  token: string
  qrDataUrl: string
  url: string
}
