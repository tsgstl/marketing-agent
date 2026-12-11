import React, { useState } from 'react'
import type { VideoType } from '../../shared/types'
import { VIDEO_TYPES } from '../../shared/logic'
import type { AppContextValue } from '../App'

export default function VideoCenter({ ctx }: { ctx: AppContextValue }) {
  const [videoType, setVideoType] = useState<VideoType>('product')
  const [title, setTitle] = useState('产品短视频')
  const [prompt, setPrompt] = useState('生成适合抖音、视频号和门店大屏传播的短视频方案')
  const [teardown, setTeardown] = useState<{ name: string; breakdown: string[] } | null>(null)
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([])

  const generate = async () => {
    await ctx.runWithBusy('视频智能体正在编排分镜…', async () => {
      await window.agent.content.generate({ kind: `video:${videoType}`, title, payload: `${prompt}；素材：${selectedMaterials.join('、')}` })
      await ctx.refresh()
    })
  }

  const openTeardown = async (id: string) => {
    const result = await window.agent.templates.teardown(id)
    if (result) setTeardown({ name: result.name, breakdown: result.breakdown })
  }

  return (
    <div className="page">
      <section className="panel">
        <div className="panel-head"><div><h3>视频创作矩阵</h3><p>七类视频创作模板，支持专属图片、视频、文字素材与本机摄像头采集</p></div><button className="ghost-btn small" onClick={() => ctx.setPage('capture')}>调用摄像头</button></div>
        <div className="video-type-grid">
          {VIDEO_TYPES.map((item) => (
            <button key={item.value} className={`video-type-card ${videoType === item.value ? 'active' : ''}`} onClick={() => setVideoType(item.value)}>
              <span>{item.glyph}</span><b>{item.label}</b><small>{item.value.toUpperCase()}</small>
            </button>
          ))}
        </div>
      </section>

      <div className="two-column wide-left">
        <section className="panel">
          <div className="panel-head"><h3>视频任务配置</h3></div>
          <label className="field"><span>视频标题</span><input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="field"><span>创作要求</span><textarea rows={4} value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
          <div className="field"><span>素材选择</span><div className="chip-list">
            {ctx.materials.map((material) => (
              <button key={material.id} className={`chip ${selectedMaterials.includes(material.id) ? 'active' : ''}`} onClick={() => setSelectedMaterials((values) => values.includes(material.id) ? values.filter((id) => id !== material.id) : [...values, material.id])}>{material.name}</button>
            ))}
            {!ctx.materials.length && <em>暂无素材，可先上传或使用硬件采集</em>}
          </div></div>
          <button className="primary-btn wide" onClick={() => void generate()}>生成视频脚本与分镜</button>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>爆款视频模板</h3><span className="hint">点击拆解结构</span></div>
          <div className="template-list">
            {ctx.templates.map((template) => (
              <button key={template.id} className="template-row" onClick={() => void openTeardown(template.id)}>
                <span className="template-index">{template.videoType.slice(0, 2).toUpperCase()}</span>
                <span><b>{template.name}</b><small>{template.structure}</small></span>
                <em>{template.metrics}</em>
              </button>
            ))}
          </div>
          {teardown && <div className="teardown"><h4>{teardown.name} · 拆解结果</h4><ol>{teardown.breakdown.map((line) => <li key={line}>{line}</li>)}</ol></div>}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head"><h3>我的视频与脚本</h3></div>
        <div className="asset-list">
          {ctx.assets.filter((asset) => asset.kind.startsWith('video:')).map((asset) => (
            <article className="asset-card" key={asset.id}>
              <div className="asset-thumb video"><span>▶</span></div>
              <div><b>{asset.title}</b><p>{asset.meta.slice(0, 180)}</p><div className="export-row">
                <button className="ghost-btn small" onClick={() => void window.agent.assets.export(asset.id, 'mp4').then((filePath) => ctx.notify(`H.264 MP4 已生成：${filePath}`))}>导出 MP4</button>
                <button className="ghost-btn small" onClick={() => void window.agent.assets.export(asset.id, 'docx').then((filePath) => ctx.notify(`脚本文档已导出：${filePath}`))}>导出脚本</button>
              </div></div>
            </article>
          ))}
          {!ctx.assets.some((asset) => asset.kind.startsWith('video:')) && <div className="empty">选择视频类型后生成第一条脚本与分镜。</div>}
        </div>
      </section>
    </div>
  )
}

