import axios from 'axios';

export const BASE = (import.meta as any).env?.VITE_MA_API || 'http://127.0.0.1:3000';

const http = axios.create({
  baseURL: BASE,
  timeout: 600000,
  headers: { 'Content-Type': 'application/json' }
});

http.interceptors.response.use(
  (r) => r,
  (e) => {
    const msg =
      e.response?.data?.error ||
      e.response?.data?.message ||
      e.message ||
      '请求失败';
    return Promise.reject(new Error(msg));
  }
);

export interface ModelRecord {
  id: string;
  provider: string;
  name: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  hasKey?: boolean;
  group: string;
  contextLength: number;
  capabilities: string[];
  enabled: boolean;
  isDefault: boolean;
}

export interface AssetRecord {
  id: string;
  name: string;
  kind: string;
  category: string;
  tags: string[];
  size: number;
  parseStatus: string;
  chunkCount: number;
  vectorCount: number;
  warning: string;
  textPreview: string;
  parsedAt: string;
}

export interface TaskRecord {
  id: string;
  type: string;
  planId: string | null;
  title: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'canceled';
  percent: number;
  message: string;
  attempts: number;
  error: string | null;
  result: any;
  createdAt: string;
  finishedAt: string | null;
}

export interface PlanRecord {
  id: string;
  title: string;
  goal: string;
  audience: string;
  positioning: string;
  channels: string[];
  kpi: Array<{ name: string; target: string }>;
  phases: Array<{
    name: string;
    durationDays: number;
    tasks: Array<{ type: string; title: string; detail: string; deliverable: string }>;
  }>;
  risks: string[];
  status: string;
  contextCount: number;
  createdAt: string;
}

export interface ImageRecord {
  id: string;
  name: string;
  filename: string;
  path: string;
  url: string;
  bytes: number;
  width: number;
  height: number;
  preset: string;
  prompt: string;
  negative: string;
  seed: number;
  steps: number;
  elapsed: number;
  contention?: number;
  taskId: string | null;
  projectTitle: string;
  createdAt: string;
}

export interface ComfyStatus {
  online: boolean;
  base: string;
  version?: string;
  python?: string;
  gpu?: string;
  vramTotal?: number;
  vramFree?: number;
  presets?: string[];
  error?: string;
}

export const api = {
  health: () => http.get('/health').then((r) => r.data),

  config: () => http.get('/api/config').then((r) => r.data),
  saveConfig: (patch: any) => http.post('/api/config', patch).then((r) => r.data),

  models: () => http.get('/api/models').then((r) => r.data.models as ModelRecord[]),
  saveModel: (m: Partial<ModelRecord>) => http.post('/api/models', m).then((r) => r.data),
  removeModel: (id: string) => http.delete(`/api/models/${id}`).then((r) => r.data),
  testModel: (id: string) =>
    http.post(`/api/models/${id}/test`).then((r) => r.data as { ok: boolean; latencyMs: number; reply?: string; error?: string }),

  assets: (category?: string) =>
    http.get('/api/assets', { params: category ? { category } : {} }).then((r) => r.data),
  uploadAsset: (file: File, category: string, tags: string[]) =>
    http
      .post(`/api/assets/upload?name=${encodeURIComponent(file.name)}&category=${category}&tags=${tags.join(',')}`, file, {
        headers: { 'Content-Type': 'application/octet-stream' }
      })
      .then((r) => r.data as AssetRecord),
  removeAsset: (id: string) => http.delete(`/api/assets/${id}`).then((r) => r.data),
  searchKb: (q: string, topK = 6) =>
    http.get('/api/kb/search', { params: { q, topK } }).then((r) => r.data.hits),

  plans: () => http.get('/api/plans').then((r) => r.data.plans as PlanRecord[]),
  planDetail: (id: string) =>
    http.get(`/api/plans/${id}`).then((r) => r.data as { plan: PlanRecord; tasks: TaskRecord[] }),
  generatePlan: (payload: any) => http.post('/api/plans/generate', payload).then((r) => r.data),
  enqueuePlan: (id: string) => http.post(`/api/plans/${id}/enqueue`).then((r) => r.data),

  tasks: (params: Record<string, string> = {}) =>
    http.get('/api/tasks', { params }).then((r) => r.data as { tasks: TaskRecord[]; stats: any }),
  retryTask: (id: string) => http.post(`/api/tasks/${id}/retry`).then((r) => r.data),
  cancelTask: (id: string) => http.post(`/api/tasks/${id}/cancel`).then((r) => r.data),

  generate: (payload: any) => http.post('/api/generate', payload).then((r) => r.data),
  contents: (taskId?: string) =>
    http.get('/api/contents', { params: taskId ? { taskId } : {} }).then((r) => r.data.contents),

  exportDoc: (payload: { format: string; title: string; content: string }) =>
    http.post('/api/export', payload).then((r) => r.data as { path: string; name: string; format: string; size: number; hint?: string }),
  outputs: () => http.get('/api/outputs').then((r) => r.data.outputs),

  qr: () => http.post('/api/auth/qr').then((r) => r.data as { code: string; url: string; expiresAt: number }),
  sessions: () => http.get('/api/auth/sessions').then((r) => r.data.sessions),
  revoke: () => http.post('/api/auth/revoke').then((r) => r.data),

  assistant: (text: string) => http.post('/api/assistant', { text }).then((r) => r.data),

  comfyStatus: () => http.get('/api/comfy/status').then((r) => r.data as ComfyStatus),
  comfyGenerate: (payload: {
    prompt: string;
    negative?: string;
    preset?: string;
    ratio?: string;
    width?: number;
    height?: number;
    seed?: number;
    steps?: number;
    title?: string;
  }) => http.post('/api/comfy/generate', payload).then((r) => r.data as ImageRecord),
  comfyFree: () => http.post('/api/comfy/free').then((r) => r.data),
  comfyInterrupt: () => http.post('/api/comfy/interrupt').then((r) => r.data),
  images: (limit = 60) =>
    http.get('/api/images', { params: { limit } }).then((r) => r.data.images as ImageRecord[]),

  videos: (limit = 40) =>
    http.get('/api/videos', { params: { limit } }).then((r) => r.data as { videos: VideoRecord[]; presets: any; sizes: any }),
  videoGenerate: (payload: {
    prompt: string;
    negative?: string;
    preset?: string;
    ratio?: string;
    seconds?: number;
    seed?: number;
    steps?: number;
    title?: string;
  }) => http.post('/api/comfy/video', payload).then((r) => r.data as VideoRecord)
};

export interface VideoRecord {
  id: string;
  name: string;
  url: string;
  path: string;
  width: number;
  height: number;
  fps: number;
  frames: number;
  seconds: number;
  preset: string;
  prompt: string;
  seed: number;
  steps: number;
  elapsed: number;
  bytes: number;
  contention?: number;
  projectTitle?: string;
}

export default api;
