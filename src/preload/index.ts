import { contextBridge, ipcRenderer } from 'electron'
import type { Asset, Config, ExportFormat, GatewayStatus, Material, MaterialCategory, Plan, Task, Template } from '../shared/types'
import type { MaterialInput } from '../main/repository'

type Unsubscribe = () => void
type EventHandler<T = unknown> = (payload: T) => void

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args)
const listen = <T>(channel: string, handler: EventHandler<T>): Unsubscribe => {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => handler(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  config: {
    get: () => invoke<Config>('app:getConfig'),
    save: (patch: Partial<Config>) => invoke<Config>('app:saveConfig', patch)
  },
  materials: {
    list: () => invoke<Material[]>('material:list'),
    add: (input: MaterialInput) => invoke<Material>('material:add', input),
    remove: (id: string) => invoke<boolean>('material:remove', id)
  },
  plans: {
    list: () => invoke<Plan[]>('plan:list'),
    create: (name: string, goal: string, autoGenerate = false) => invoke<Plan>('plan:create', { name, goal, autoGenerate }),
    get: (id: string) => invoke<{ plan?: Plan; tasks: Task[] }>('plan:get', id),
    generate: (id: string) => invoke<{ planId: string; tasks: Task[] }>('plan:generate', id),
    update: (id: string, patch: Partial<Pick<Plan, 'name' | 'goal' | 'status'>>) => invoke<Plan | undefined>('plan:update', { id, patch })
  },
  tasks: {
    list: (planId?: string) => invoke<Task[]>('task:list', planId),
    update: (id: string, patch: Partial<Pick<Task, 'title' | 'status' | 'progress' | 'payload'>>) => invoke<Task | undefined>('task:update', { id, patch }),
    run: (id: string) => invoke<Asset>('task:run', id)
  },
  content: {
    generate: (payload: { kind: string; title: string; payload: string }) => invoke<Asset>('content:generate', payload)
  },
  assets: {
    list: () => invoke<Asset[]>('asset:list'),
    export: (id: string, format: ExportFormat) => invoke<string>('asset:export', { id, format }),
    openFolder: () => invoke<string>('asset:openFolder')
  },
  templates: {
    list: () => invoke<Template[]>('template:list'),
    teardown: (id: string) => invoke<Template & { breakdown: string[] } | null>('template:teardown', id)
  },
  hardware: {
    saveCapture: (payload: { name: string; type: string; data: Uint8Array; withAudio?: boolean }) => invoke<Material>('hardware:saveCapture', payload)
  },
  gateway: {
    status: () => invoke<GatewayStatus>('gateway:getStatus'),
    start: () => invoke<GatewayStatus>('gateway:start'),
    stop: () => invoke<GatewayStatus>('gateway:stop')
  },
  assistant: {
    command: (text: string) => invoke<{ intent: string; message: string; data?: unknown; raw: string }>('assistant:command', text)
  },
  system: {
    openPath: (filePath: string) => invoke<string>('app:openPath', filePath)
  },
  events: {
    onGeneration: (handler: EventHandler<{ taskId?: string; stage: string; progress: number; message: string }>) => listen('generation-event', handler),
    onPlanGenerated: (handler: EventHandler<{ planId: string; tasks: Task[] }>) => listen('plan-generated', handler),
    onTaskGenerated: (handler: EventHandler<{ task: Task; asset: Asset }>) => listen('task-generated', handler),
    onAssistantResult: (handler: EventHandler<unknown>) => listen('assistant-result', handler),
    onGatewayError: (handler: EventHandler<string>) => listen('gateway-error', handler)
  }
}

contextBridge.exposeInMainWorld('agent', api)
export type AgentApi = typeof api
export type { MaterialCategory }

