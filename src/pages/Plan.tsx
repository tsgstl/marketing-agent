import React, { useEffect, useState } from 'react';
import { Card, Empty, Badge, Progress } from '../components/Common';
import api, { type PlanRecord, type TaskRecord } from '../services/api';

interface Props {
  params: URLSearchParams;
  onNavigate: (r: string) => void;
}

const TEMPLATES = [
  { name: 'B2B 招商引流', goal: '为新型号产品做招商引流，两个月收集 200 条经销商线索', channel: '抖音,小红书' },
  { name: '工厂实力展示', goal: '通过车间实拍与产线细节建立工厂可信度，获取企业客户询盘', channel: '视频号' },
  { name: '实体店到店', goal: '周边 5 公里到店引流，30 天新增 500 会员', channel: '抖音' },
  { name: '新品上市', goal: '新品上市首月完成冷启动，积累 300 条真实用户评价', channel: '小红书' }
];

const Plan: React.FC<Props> = ({ params, onNavigate }) => {
  const isTemplate = params.get('view') === 'template';

  const [goal, setGoal] = useState('');
  const [industry, setIndustry] = useState('');
  const [budget, setBudget] = useState('');
  const [channel, setChannel] = useState('抖音');
  const [extra, setExtra] = useState('');
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [sel, setSel] = useState<PlanRecord | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      setPlans(await api.plans());
      setErr('');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const open = async (id: string) => {
    const r = await api.planDetail(id);
    setSel(r.plan);
    setTasks(r.tasks || []);
  };

  const create = async () => {
    if (!goal.trim()) return;
    setBusy(true);
    setErr('');
    try {
      await api.generatePlan({
        goal,
        industry,
        budget,
        channels: channel.split(','),
        extra
      });
      setTimeout(load, 2500);
      setTimeout(load, 9000);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const enqueue = async (id: string) => {
    try {
      const r = await api.enqueuePlan(id);
      window.alert(`已入队 ${r.enqueued} 个任务，去工作台看进度`);
      onNavigate('/workbench');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  if (isTemplate) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>方案模板库</h1>
            <div className="desc">选择模板一键填入目标，再按自己行业微调</div>
          </div>
        </div>
        <div className="grid c2">
          {TEMPLATES.map((t) => (
            <Card key={t.name} title={t.name}>
              <div style={{ fontSize: 13, lineHeight: 1.7, color: '#c3cadb' }}>{t.goal}</div>
              <div style={{ marginTop: 10 }}>
                <span className="tag on">{t.channel}</span>
              </div>
              <button
                className="ghost sm"
                style={{ marginTop: 12 }}
                onClick={() => {
                  setGoal(t.goal);
                  setChannel(t.channel);
                  onNavigate('/plan');
                }}
              >
                用这个模板
              </button>
            </Card>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>营销计划</h1>
          <div className="desc">目标 → 检索知识库 → 模型出方案 → 拆任务入队</div>
        </div>
      </div>

      {err && <div className="err-box">{err}</div>}

      <div className="split" style={{ marginBottom: 16 }}>
        <Card title="新建计划">
          <label className="field">
            <span>营销目标（越具体越好）</span>
            <textarea
              rows={4}
              value={goal}
              placeholder="例：为新型号工业风机做招商引流，两个月内收集 200 条经销商线索"
              onChange={(e) => setGoal(e.target.value)}
            />
          </label>
          <div className="row" style={{ marginBottom: 12 }}>
            <label className="field" style={{ marginBottom: 0 }}>
              <span>行业</span>
              <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="制造业" />
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span>预算档位</span>
              <input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="3-5 万 / 月" />
            </label>
          </div>
          <label className="field">
            <span>主投渠道</span>
            <input value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="抖音,小红书" />
          </label>
          <label className="field">
            <span>补充要求（选填）</span>
            <textarea rows={2} value={extra} onChange={(e) => setExtra(e.target.value)} />
          </label>
          <button onClick={create} disabled={busy || !goal.trim()}>
            {busy ? '已提交，生成中…' : '生成执行方案'}
          </button>
          <div className="muted" style={{ marginTop: 8 }}>
            生成走队列，本地 9B 模型大约 30-90 秒。完成后刷新列表可见。
          </div>
        </Card>

        <Card title="计划列表">
          {plans.length === 0 ? (
            <Empty text="还没有计划" />
          ) : (
            <table>
              <tbody>
                {plans.map((p) => (
                  <tr
                    key={p.id}
                    className="body"
                    style={{ cursor: 'pointer' }}
                    onClick={() => open(p.id)}
                  >
                    <td>
                      <div style={{ fontSize: 13 }}>{p.title}</div>
                      <div className="muted">
                        {(p.phases || []).reduce((n, x) => n + (x.tasks?.length || 0), 0)} 个任务 ·{' '}
                        {p.status}
                      </div>
                    </td>
                    <td style={{ width: 60, textAlign: 'right' }}>
                      <button
                        className="ghost sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          enqueue(p.id);
                        }}
                      >
                        执行
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      {sel && (
        <Card title={`计划详情 · ${sel.title}`}>
          <div className="grid c2" style={{ marginBottom: 14 }}>
            <div>
              <div className="muted">目标</div>
              <div style={{ fontSize: 13 }}>{sel.goal}</div>
            </div>
            <div>
              <div className="muted">人群</div>
              <div style={{ fontSize: 13 }}>{sel.audience || '-'}</div>
            </div>
            <div>
              <div className="muted">定位</div>
              <div style={{ fontSize: 13 }}>{sel.positioning || '-'}</div>
            </div>
            <div>
              <div className="muted">渠道</div>
              <div style={{ fontSize: 13 }}>{(sel.channels || []).join(' / ') || '-'}</div>
            </div>
          </div>

          {(sel.kpi || []).length > 0 && (
            <>
              <div className="muted" style={{ marginBottom: 6 }}>KPI</div>
              <table style={{ marginBottom: 14 }}>
                <tbody>
                  {sel.kpi.map((k, i) => (
                    <tr key={i}>
                      <td style={{ width: '40%' }}>{k.name}</td>
                      <td className="muted">{k.target}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {(sel.phases || []).map((ph, i) => (
            <div key={i} style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                阶段 {i + 1} · {ph.name}
                <span className="muted" style={{ fontWeight: 400 }}> · {ph.durationDays} 天</span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 70 }}>类型</th>
                    <th>任务</th>
                    <th style={{ width: '32%' }}>交付物</th>
                  </tr>
                </thead>
                <tbody>
                  {ph.tasks.map((t, j) => (
                    <tr key={j} className="body">
                      <td><span className="tag">{t.type}</span></td>
                      <td>
                        <div>{t.title}</div>
                        <div className="muted">{t.detail}</div>
                      </td>
                      <td className="muted">{t.deliverable}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {(sel.risks || []).length > 0 && (
            <>
              <div className="muted" style={{ marginBottom: 6 }}>风险与提醒</div>
              {sel.risks.map((r, i) => (
                <div key={i} style={{ fontSize: 12.5, color: 'var(--warn)' }}>
                  · {r}
                </div>
              ))}
            </>
          )}

          {tasks.length > 0 && (
            <>
              <div className="muted" style={{ margin: '16px 0 6px' }}>关联任务进度</div>
              {tasks.map((t) => (
                <div key={t.id} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span>{t.title}</span>
                    <Badge status={t.status} />
                  </div>
                  <Progress percent={t.percent} status={t.status} />
                </div>
              ))}
            </>
          )}

          <button style={{ marginTop: 14 }} onClick={() => enqueue(sel.id)}>
            按此方案批量生成内容
          </button>
        </Card>
      )}
    </>
  );
};

export default Plan;
