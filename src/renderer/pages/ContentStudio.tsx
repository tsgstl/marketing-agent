import React, { useState } from 'react'
import type { AppContextValue } from '../App'

const CONTENT_TYPES = [
  { value: 'image', label: '图片生成', glyph: '◇' },
  { value: 'post', label: '图文生成', glyph: '▤' },
  { value: 'poster', label: '海报生成', glyph: '◧' },
  { value: 'videoScript', label: '视频脚本', glyph: '▶' },
  { value: 'document', label: '介绍文档', glyph: '文' }
]

export default function ContentStudio({ ctx }: { ctx: AppContextValue }) {
  const [kind, setKind] = useState('poster')
  const [title, setTitle] = useState('春季新品营销主视觉')
  const [prompt, setPrompt] = useState('突出工厂实力、产品质感与交付能力，适合朋友圈和门店投放')
  const [selected, setSelected] = useState<string[]>([])

  const generate = async () => {
    await ctx.runWithBusy('内容智能体正在生成…', async () => {
      await window.agent.content.generate({ kind, title, payload: `${prompt}；素材：${selected.join('、')}` })
      await ctx.refresh()
    })
  }

  const exportAsset = async (id: string, format: 'docx' | 'pdf' | 'pptx') => {
    await ctx.runWithBusy(`正在导出 ${format.toUpperCase()}…`, async () => {
      const filePath = await window.agent.assets.export(id, format)
      ctx.notify(`已导出到 ${filePath}`)
    })
  }

  return (
    <div className="page two-column wide-left">
      <section className="panel">
        <div className="panel-head"><h3>生成配置</h3><span className="hint">模拟模型 · 可替换为真实模型</span></div>
        <div className="type-grid">
          {CONTENT_TYPES.map((item) => (
            <button key={item.value} className={`type-card ${kind === item.value ? 'active' : ''}`} onClick={() => setKind(item.value)}>
              <span>{item.glyph}</span><b>{item.label}</b>
            </button>
          ))}
        </div>
        <label className="field"><span>标题</span><input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="field"><span>生成要求</span><textarea rows={5} value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
        <div className="field"><span>引用素材</span><div className="chip-list">
          {ctx.materials.slice(0, 12).map((material) => (
            <button key={material.id} className={`chip ${selected.includes(material.id) ? 'active' : ''}`} onClick={() => setSelected((values) => values.includes(material.id) ? values.filter((id) => id !== material.id) : [...values, material.id])}>
              {material.name}
            </button>
          ))}
          {!ctx.materials.length && <em>请先到知识库上传素材</em>}
        </div></div>
        <button className="primary-btn wide" onClick={() => void generate()}>开始生成</button>
      </section>

      <section className="panel">
        <div className="panel-head"><h3>内容资产</h3><button className="text-btn" onClick={() => void ctx.refresh()}>刷新</button></div>
        <div className="asset-list">
          {ctx.assets.filter((asset) => !asset.kind.startsWith('video:')).map((asset) => (
            <article className="asset-card" key={asset.id}>
              <div className="asset-thumb">
                {asset.kind === 'image' || asset.kind === 'poster' ? <img src={`file:///${asset.filePath.replace(/\\/g, '/')}`} alt={asset.title} /> : <span>{asset.kind.toUpperCase()}</span>}
              </div>
              <div><b>{asset.title}</b><p>{asset.meta.slice(0, 120)}</p><div className="export-row">
                <button className="ghost-btn small" onClick={() => void exportAsset(asset.id, 'docx')}>Word</button>
                <button className="ghost-btn small" onClick={() => void exportAsset(asset.id, 'pdf')}>PDF</button>
                <button className="ghost-btn small" onClick={() => void exportAsset(asset.id, 'pptx')}>PPT</button>
              </div></div>
            </article>
          ))}
          {!ctx.assets.length && <div className="empty">生成后的图片、图文、海报与文档会显示在这里。</div>}
        </div>
      </section>
    </div>
  )
}
