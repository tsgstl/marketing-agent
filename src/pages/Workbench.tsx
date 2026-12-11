import React from 'react';
import { Card, Tile, Stat, Badge, Progress, Empty } from '../components/Common';
import type { TaskRecord } from '../services/api';
import api from '../services/api';

interface Props {
  stats: any;
  tasks: TaskRecord[];
  onNavigate: (r: string) => void;
  onRefresh: () => void;
}

const Workbench: React.FC<Props> = ({ stats, tasks, onNavigate, onRefresh }) => {
  const recent = tasks.slice(0, 6);
  const running = tasks.filter((t) => t.status === 'running');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>工作台</h1>
          <div className="desc">任务总览 · 一眼看到在跑什么、卡在哪</div>
        </div>
        <button className="ghost sm" onClick={onRefresh}>
          刷新
        </button>
      </div>

      <Card title="队列总览" style={{ marginBottom: 16 }}>
        <div className="grid c4">
          <Stat n={stats.running ?? 0} label="执行中" />
          <Stat n={stats.queued ?? 0} label="排队" />
          <Stat n={stats.done ?? 0} label="已完成" />
          <Stat n={stats.failed ?? 0} label="失败" />
        </div>
        <div className="muted" style={{ marginTop: 8 }}>
          并发上限 {stats.concurrency ?? '-'} · 失败重试 {stats.maxRetry ?? '-'} 次
        </div>
      </Card>

      <div className="grid c4" style={{ marginBottom: 16 }}>
        <Tile
          icon="◇"
          title="新建营销计划"
          desc="从目标生成执行方案与任务清单"
          onClick={() => onNavigate('/plan')}
        />
        <Tile
          icon="◍"
          title="上传企业资料"
          desc="文档解析入库，供生成时引用"
          onClick={() => onNavigate('/knowledge')}
        />
        <Tile
          icon="◆"
          title="生产内容"
          desc="图文 / 海报 / 脚本 / 视频"
          onClick={() => onNavigate('/content')}
        />
        <Tile
          icon="⧉"
          title="手机远程控制"
          desc="扫码后手机上操作全站"
          onClick={() => onNavigate('/mobile')}
        />
      </div>

      <div className="split">
        <Card title="最近任务">
          {recent.length === 0 ? (
            <Empty text="还没有任务。先去「营销计划」生成一份方案" />
          ) : (
            <table>
              <tbody>
                {recent.map((t) => (
                  <tr key={t.id} className="body">
                    <td style={{ width: '46%' }}>
                      <div style={{ fontSize: 13 }}>{t.title}</div>
                      <div className="muted">{t.message}</div>
                      <Progress percent={t.percent} status={t.status} />
                    </td>
                    <td style={{ width: 70, textAlign: 'right' }}>
                      <Badge status={t.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Card title="正在执行">
            {running.length === 0 ? (
              <Empty text="当前没有执行中的任务" />
            ) : (
              running.map((t) => (
                <div key={t.id} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 13 }}>{t.title}</div>
                  <div className="muted">{t.message}</div>
                  <Progress percent={t.percent} status={t.status} />
                </div>
              ))
            )}
          </Card>

          <Card title="快捷入口">
            <div className="grid" style={{ gap: 8 }}>
              <button className="ghost" onClick={() => onNavigate('/video?tab=breakdown')}>
                爆款视频拆解
              </button>
              <button className="ghost" onClick={() => onNavigate('/settings?tab=model')}>
                模型管理
              </button>
              <button className="ghost" onClick={() => onNavigate('/settings?tab=export')}>
                导出中心
              </button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
};

export default Workbench;
