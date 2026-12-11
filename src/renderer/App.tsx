import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Asset, Config, GatewayStatus, Material, Plan, Task, Template } from '../shared/types'
import Dashboard from './pages/Dashboard'
import KnowledgeLibrary from './pages/KnowledgeLibrary'
import Plans from './pages/Plans'
import ContentStudio from './pages/ContentStudio'
import VideoCenter from './pages/VideoCenter'
import HardwareCapture from './pages/HardwareCapture'
import ModelSettings from './pages/ModelSettings'
import MobileCenter from './pages/MobileCenter'
import AIAssistant from './pages/AIAssistant'

export type PageKey = 'dashboard' | 'materials' | 'plans' | 'content' | 'video' | 'capture' | 'settings' | 'mobile'

const NAV: Array<{ key: PageKey; label: string; glyph: string; hint: string }> = [
  { key: 'dashboard', label: '工作台', glyph: '⌬', hint: 'Agent Core' },
  { key: 'materials', label: '知识/素材库', glyph: '◆', hint: 'Knowledge' },
  { key: 'plans', label: '营销计划', glyph: '⌁', hint: 'Campaigns' },
  { key: 'content', label: '内容生产', glyph: '✦', hint: 'Studio' },
  { key: 'video', label: '视频中心', glyph: '▶', hint: 'Video Lab' },
  { key: 'capture', label: '硬件采集', glyph: '◉', hint: 'Capture' },
  { key: 'mobile', label: '移动端控制', glyph: '▦', hint: 'LAN Pair' },
  { key: 'settings', label: '模型与配置', glyph: '⚙', hint: 'System' }
]

export interface AppContextValue {
  page: PageKey
  setPage: (page: PageKey) => void
  materials: Material[]
  plans: Plan[]
  tasks: Task[]
  assets: Asset[]
  templates: Template[]
  config: Config | null
  gateway: GatewayStatus | null
  busy: boolean
  toast: string
  refresh: () => Promise<void>
  notify: (message: string) => void
  runWithBusy: (message: string, action: () => Promise<void>) => Promise<void>
  setConfig: React.Dispatch<React.SetStateAction<Config | null>>
  setGateway: React.Dispatch<React.SetStateAction<GatewayStatus | null>>
}

export default function App() {
  const [page, setPage] = useState<PageKey>('dashboard')
  const [materials, setMaterials] = useState<Material[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [assets, setAssets] = useState<Asset[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [config, setConfig] = useState<Config | null>(null)
  const [gateway, setGateway] = useState<GatewayStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const toastTimer = useRef<number | null>(null)

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const [nextMaterials, nextPlans, nextTasks, nextAssets, nextTemplates, nextConfig, nextGateway] = await Promise.all([
        window.agent.materials.list(),
        window.agent.plans.list(),
        window.agent.tasks.list(),
        window.agent.assets.list(),
        window.agent.templates.list(),
        window.agent.config.get(),
        window.agent.gateway.status()
      ])
      setMaterials(nextMaterials)
      setPlans(nextPlans)
      setTasks(nextTasks)
      setAssets(nextAssets)
      setTemplates(nextTemplates)
      setConfig(nextConfig)
      setGateway(nextGateway)
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error))
    }
  }, [notify])

  const runWithBusy = useCallback(async (message: string, action: () => Promise<void>) => {
    setBusy(true)
    notify(message)
    try { await action() }
    catch (error) { notify(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }, [notify])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    const off1 = window.agent.events.onGeneration((event) => notify(`${event.stage}: ${event.message}`))
    const off2 = window.agent.events.onPlanGenerated(() => { void refresh(); notify('营销执行方案已生成') })
    const off3 = window.agent.events.onTaskGenerated(() => { void refresh(); notify('内容生成完成') })
    const off4 = window.agent.events.onGatewayError((message) => notify(`网关异常：${message}`))
    return () => { off1(); off2(); off3(); off4() }
  }, [notify, refresh])

  const context = useMemo<AppContextValue>(() => ({
    page, setPage, materials, plans, tasks, assets, templates, config, gateway, busy, toast,
    refresh, notify, runWithBusy, setConfig, setGateway
  }), [page, materials, plans, tasks, assets, templates, config, gateway, busy, toast, refresh, notify, runWithBusy])

  const activeNav = NAV.find((item) => item.key === page) ?? NAV[0]

  const pages: Record<PageKey, React.ReactNode> = {
    dashboard: <Dashboard ctx={context} />,
    materials: <KnowledgeLibrary ctx={context} />,
    plans: <Plans ctx={context} />,
    content: <ContentStudio ctx={context} />,
    video: <VideoCenter ctx={context} />,
    capture: <HardwareCapture ctx={context} />,
    settings: <ModelSettings ctx={context} />,
    mobile: <MobileCenter ctx={context} />
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">SA</div>
          <div><strong>SUPERAGENT</strong><span>MARKETING INTELLIGENCE</span></div>
        </div>
        <nav className="nav-list">
          {NAV.map((item) => (
            <button key={item.key} className={`nav-item ${page === item.key ? 'active' : ''}`} onClick={() => setPage(item.key)}>
              <span className="nav-glyph">{item.glyph}</span>
              <span className="nav-copy"><b>{item.label}</b><small>{item.hint}</small></span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="pulse-dot" />
          <div><b>AGENT ONLINE</b><small>LOCAL RUNTIME v1.0</small></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <p className="eyebrow">CONTROL DECK / {activeNav.hint.toUpperCase()}</p>
            <h1>{activeNav.label}</h1>
          </div>
          <div className="topbar-status">
            <div><small>模型</small><b>{config?.llmModel ?? 'loading'}</b></div>
            <div><small>网关</small><b className={gateway?.running ? 'ok' : 'muted'}>{gateway?.running ? 'LAN ON' : 'OFF'}</b></div>
            <button className="icon-btn" title="打开导出目录" onClick={() => window.agent.assets.openFolder()}>↗</button>
          </div>
        </header>

        <section className="content-view">{pages[page]}</section>
      </main>

      <button className={`assistant-fab ${assistantOpen ? 'open' : ''}`} onClick={() => setAssistantOpen((value) => !value)} title="AI 小助手">
        <span>{assistantOpen ? '×' : '✧'}</span>
      </button>
      {assistantOpen && <AIAssistant ctx={context} onClose={() => setAssistantOpen(false)} />}
      {busy && <div className="busy-bar"><span /></div>}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

