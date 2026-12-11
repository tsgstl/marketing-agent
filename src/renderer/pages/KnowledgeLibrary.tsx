import React, { useRef, useState } from 'react'
import type { MaterialCategory } from '../../shared/types'
import type { AppContextValue } from '../App'

const CATEGORIES: Array<{ value: MaterialCategory; label: string }> = [
  { value: 'company', label: '公司介绍' },
  { value: 'scene', label: '场景照片' },
  { value: 'product', label: '产品图' },
  { value: 'people', label: '人物出镜照' },
  { value: 'document', label: '文档资料' },
  { value: 'capture', label: '采集素材' }
]

export default function KnowledgeLibrary({ ctx }: { ctx: AppContextValue }) {
  const [category, setCategory] = useState<MaterialCategory>('company')
  const [tags, setTags] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    await ctx.runWithBusy('正在解析并写入知识库…', async () => {
      for (const file of Array.from(files)) {
        const data = new Uint8Array(await file.arrayBuffer())
        await window.agent.materials.add({
          name: file.name,
          category,
          type: file.type || 'application/octet-stream',
          data,
          tags: tags.split(',').map((item) => item.trim()).filter(Boolean)
        })
      }
      await ctx.refresh()
      ctx.notify(`已入库 ${files.length} 个素材`)
    })
  }

  const filtered = ctx.materials.filter((material) => material.category === category)

  return (
    <div className="page">
      <section className="panel upload-panel">
        <div className="panel-head"><div><h3>素材入库</h3><p>支持图片、PPT、Word、TXT、PDF 与摄像头采集素材</p></div></div>
        <div className="upload-grid">
          {CATEGORIES.map((item) => (
            <button key={item.value} className={`category-card ${category === item.value ? 'active' : ''}`} onClick={() => setCategory(item.value)}>
              <span className="category-glyph">{item.value === 'document' ? '文' : item.value.slice(0, 1).toUpperCase()}</span>
              <b>{item.label}</b>
            </button>
          ))}
        </div>
        <div className="upload-actions">
          <input ref={inputRef} type="file" multiple hidden accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt,.md" onChange={(event) => void upload(event.target.files)} />
          <button className="primary-btn" onClick={() => inputRef.current?.click()}>＋ 上传素材</button>
          <input className="text-input grow" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="标签，用逗号分隔，例如：新品,工厂,高端" />
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h3>{CATEGORIES.find((item) => item.value === category)?.label} · {filtered.length} 项</h3><span className="hint">大模型将综合这些资料生成营销内容</span></div>
        <div className="material-grid">
          {filtered.map((material) => (
            <article className="material-card" key={material.id}>
              <div className="material-preview">
                {material.type.startsWith('image') || material.type === 'image/svg+xml' ? (
                  <img src={`file:///${material.filePath.replace(/\\/g, '/')}`} alt={material.name} />
                ) : <span>{material.name.split('.').pop()?.toUpperCase() || 'FILE'}</span>}
              </div>
              <div className="material-body">
                <b title={material.name}>{material.name}</b>
                <small>{material.tags.join(' · ') || '未打标签'}</small>
                <p>{material.textContent.slice(0, 80) || '已建立索引，可参与方案生成。'}</p>
                <button className="danger-text" onClick={() => void window.agent.materials.remove(material.id).then(ctx.refresh)}>移除</button>
              </div>
            </article>
          ))}
          {!filtered.length && <div className="empty">当前分类还没有素材。上传后即可参与智能体分析。</div>}
        </div>
      </section>
    </div>
  )
}

