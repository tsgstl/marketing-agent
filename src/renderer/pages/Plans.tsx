import React, { useState } from 'react'
import type { AppContextValue } from '../App'

export default function Plans({ ctx }: { ctx: AppContextValue }) {
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const plan = ctx.plans.find((item) => item.id === selected)
  const tasks = selected ? ctx.tasks.filter((task) => task.planId === selected) : []

  const create = async () => {
    if (!goal.trim()) { ctx.notify('请填写营销目标'); return }
    await ctx.runWithBusy('正在创建计划并拆解任务…', async () => {
      const created = await window.agent.plans.create(name || goal.slice(0, 18), goal, true)
      setSelected(created.id)
      await ctx.refresh()
    })
  }

  return (
    <div className="page two-column">
      <section className="panel">
        <div className="panel-head"><h3>新建营销计划</h3><span className="hint">目标会自动拆解为执行方案</span></div>
        <label className="field"><span>计划名称</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：秋季新品上市" /></label>
        <label className="field"><span>营销目标</span><textarea value={goal} onChange={(event) => setGoal(event.target.value)} rows={4} placeholder="例如：为工厂新品制作短视频带货与产品介绍资料，提升询盘转化" /></label>
        <button className="primary-btn wide" onClick={() => void create()}>生成执行方案</button>
        <div className="divider" />
        <div className="panel-head"><h3>计划列表</h3></div>
        {ctx.plans.map((item) => (
          <button key={item.id} className={`plan-row ${selected === item.id ? 'active' : ''}`} onClick={() => setSelected(item.id)}>
            <span className="status-chip">{item.status}</span>
            <span><b>{item.name}</b><small>{item.goal}</small></span>
          </button>
        ))}
        {!ctx.plans.length && <div className="empty">尚无计划。填写上方目标开始。</div>}
      </section>

      <section className="panel">
        <div className="panel-head"><h3>{plan ? plan.name : '执行方案详情'}</h3>{plan && <button className="ghost-btn small" onClick={() => void window.agent.plans.generate(plan.id).then(ctx.refresh)}>重新生成</button>}</div>
        {plan && <div className="goal-box"><small>目标</small><p>{plan.goal}</p></div>}
        <div className="kanban">
          {tasks.map((task) => (
            <article className="task-card" key={task.id}>
              <div className="task-card-head"><span className={`task-dot ${task.status}`} /><b>{task.title}</b><code>{task.type}</code></div>
              <p>{task.payload}</p>
              <div className="progress"><span style={{ width: `${task.progress}%` }} /></div>
              <div className="task-actions">
                <button className="ghost-btn small" onClick={() => void window.agent.tasks.update(task.id, { status: 'draft', title: task.title }).then(ctx.refresh)}>编辑</button>
                <button className="primary-btn small" onClick={() => ctx.runWithBusy('正在执行任务…', async () => { await window.agent.tasks.run(task.id); await ctx.refresh() })}>执行任务</button>
              </div>
            </article>
          ))}
          {!tasks.length && <div className="empty">选择一个计划查看任务看板。</div>}
        </div>
      </section>
    </div>
  )
}
