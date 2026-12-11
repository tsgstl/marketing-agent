import React from 'react'
import type { AppContextValue } from '../App'

export default function Dashboard({ ctx }: { ctx: AppContextValue }) {
  const done = ctx.tasks.filter((task) => task.status === 'done').length
  const materialCount = ctx.materials.length
  const planCount = ctx.plans.length
  const assetCount = ctx.assets.length
  const nodes = [
    { label: '知识库', value: materialCount, page: 'materials' as const },
    { label: '计划', value: planCount, page: 'plans' as const },
    { label: '内容', value: assetCount, page: 'content' as const },
    { label: '视频', value: ctx.templates.length, page: 'video' as const }
  ]
  return (
    <div className="page dashboard-page">
      <section className="hero-panel">
        <div className="hero-copy">
          <span className="tag">MULTIMODAL AGENT / 1.0</span>
          <h2>把企业资料，变成持续产出的营销智能体。</h2>
          <p>上传产品、场景、人物与文档，设定目标，智能体自动拆解计划并生产图片、海报、图文、视频脚本和介绍文档。</p>
          <div className="hero-actions">
            <button className="primary-btn" onClick={() => ctx.setPage('plans')}>创建营销计划</button>
            <button className="ghost-btn" onClick={() => ctx.setPage('materials')}>导入企业资料</button>
          </div>
        </div>
        <div className="orbit-wrap">
          <div className="orbit orbit-a" />
          <div className="orbit orbit-b" />
          <div className="orbit-core"><b>AI</b><small>CORE</small></div>
          {nodes.map((node, index) => (
            <button key={node.label} className={`orbit-node node-${index}`} onClick={() => ctx.setPage(node.page)} title={node.label}>
              <span>{node.value}</span><small>{node.label}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="metric-row">
        <article className="metric-card"><small>知识素材</small><b>{materialCount}</b><span>已入库资料</span></article>
        <article className="metric-card"><small>营销计划</small><b>{planCount}</b><span>目标驱动方案</span></article>
        <article className="metric-card"><small>完成任务</small><b>{done}</b><span>异步生成任务</span></article>
        <article className="metric-card"><small>内容资产</small><b>{assetCount}</b><span>可导出成果</span></article>
      </section>

      <section className="panel-grid">
        <article className="panel">
          <div className="panel-head"><h3>最近计划</h3><button className="text-btn" onClick={() => ctx.setPage('plans')}>查看全部 →</button></div>
          {ctx.plans.slice(0, 5).map((plan) => (
            <div className="list-row" key={plan.id}>
              <span className="status-chip">{plan.status}</span>
              <div><b>{plan.name}</b><small>{plan.goal}</small></div>
            </div>
          ))}
          {!ctx.plans.length && <div className="empty">还没有计划。用右下角 AI 助手说“创建一个新品推广计划”。</div>}
        </article>
        <article className="panel">
          <div className="panel-head"><h3>最近任务</h3><button className="text-btn" onClick={() => ctx.setPage('content')}>进入生产 →</button></div>
          {ctx.tasks.slice(0, 6).map((task) => (
            <div className="list-row" key={task.id}>
              <span className={`task-dot ${task.status}`} />
              <div><b>{task.title}</b><small>{task.status} · {task.progress}%</small></div>
            </div>
          ))}
          {!ctx.tasks.length && <div className="empty">任务队列为空。创建计划后自动生成执行任务。</div>}
        </article>
      </section>
    </div>
  )
}
