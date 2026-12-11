import React, { useState } from 'react'
import type { AppContextValue } from '../App'

export default function ModelSettings({ ctx }: { ctx: AppContextValue }) {
  const config = ctx.config
  const [draft, setDraft] = useState(config)

  React.useEffect(() => setDraft(config), [config])
  if (!config || !draft) return <div className="page"><div className="empty">配置加载中…</div></div>

  const patch = (value: Partial<typeof draft>) => setDraft({ ...draft, ...value })

  const save = async () => {
    await ctx.runWithBusy('正在保存后台配置…', async () => {
      const next = await window.agent.config.save(draft)
      ctx.setConfig(next)
    })
  }

  return (
    <div className="page settings-page">
      <section className="panel">
        <div className="panel-head"><div><h3>模型配置</h3><p>默认 BOLI 系列；可接入 DeepSeek 与任意兼容接口</p></div><button className="primary-btn small" onClick={() => void save()}>保存配置</button></div>
        <div className="provider-grid">
          {Object.entries(draft.providers).map(([key, provider]) => (
            <button key={key} className={`provider-card ${draft.llmModel.startsWith(key) || draft.llmModel === key ? 'active' : ''}`} onClick={() => patch({ llmModel: provider.models[0] || key, baseUrl: provider.baseUrl })}>
              <span>{key === 'boli' ? '◈' : key === 'deepseek' ? 'DS' : '⌘'}</span>
              <b>{key.toUpperCase()}</b>
              <small>{provider.models.join(' / ') || '自定义模型'}</small>
            </button>
          ))}
        </div>
        <div className="form-grid">
          <label className="field"><span>当前模型</span><input value={draft.llmModel} onChange={(event) => patch({ llmModel: event.target.value })} /></label>
          <label className="field"><span>Base URL</span><input value={draft.baseUrl} onChange={(event) => patch({ baseUrl: event.target.value })} /></label>
          <label className="field"><span>API Key</span><input type="password" value={draft.apiKey} onChange={(event) => patch({ apiKey: event.target.value })} placeholder="本地保存，不明文展示" /></label>
          <label className="field"><span>网关端口</span><input type="number" value={draft.gateway.port} onChange={(event) => patch({ gateway: { ...draft.gateway, port: Number(event.target.value) } })} /></label>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h3>后台开关</h3></div>
        <div className="switch-grid">
          <label className="switch-row">
            <span><b>局域网移动控制</b><small>扫码后通过 LAN 访问桌面端全部能力</small></span>
            <input type="checkbox" checked={draft.gateway.lanEnabled} onChange={(event) => patch({ gateway: { ...draft.gateway, lanEnabled: event.target.checked } })} />
          </label>
          <label className="switch-row">
            <span><b>摄像头</b><small>允许采集图片与视频</small></span>
            <input type="checkbox" checked={draft.hardware.cameraEnabled} onChange={(event) => patch({ hardware: { ...draft.hardware, cameraEnabled: event.target.checked } })} />
          </label>
          <label className="switch-row">
            <span><b>麦克风</b><small>采集视频时同步录音</small></span>
            <input type="checkbox" checked={draft.hardware.microphoneEnabled} onChange={(event) => patch({ hardware: { ...draft.hardware, microphoneEnabled: event.target.checked } })} />
          </label>
        </div>
        <div className="config-json"><small>配置文件路径</small><code>%APPDATA%\superagent-pro\data\config.json</code></div>
      </section>
    </div>
  )
}
