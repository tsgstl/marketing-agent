import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Card, Empty, Badge, Progress } from '../components/Common';
import api, { type TaskRecord, type AssetRecord } from '../services/api';

interface Props {
  params: URLSearchParams;
  tasks: TaskRecord[];
}

const Mobile: React.FC<Props> = ({ params, tasks }) => {
  const tab = params.get('tab') || 'qr';

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [qr, setQr] = useState<{ code: string; url: string; expiresAt: number } | null>(null);
  const [left, setLeft] = useState(0);
  const [sessions, setSessions] = useState<any[]>([]);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [err, setErr] = useState('');
  const [lan, setLan] = useState('');

  const gen = async () => {
    try {
      const r = await api.qr();
      setQr(r);
      setLeft(Math.max(0, Math.round((r.expiresAt - Date.now()) / 1000)));
      if (canvasRef.current) {
        await QRCode.toCanvas(canvasRef.current, r.url, {
          width: 210,
          margin: 1,
          color: { dark: '#0b0d12', light: '#ffffff' }
        });
      }
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    setErr('');
    if (tab === 'qr') {
      void gen();
      api.config().then((c) => setLan(c.lan)).catch(() => {});
      api.sessions().then(setSessions).catch(() => {});
    }
    if (tab === 'asset') {
      api.assets().then((r) => setAssets(r.assets)).catch((e) => setErr(e.message));
    }
  }, [tab]);

  useEffect(() => {
    if (!qr) return;
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((qr.expiresAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) window.clearInterval(t);
    }, 1000);
    return () => window.clearInterval(t);
  }, [qr]);

  if (tab === 'task') {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>远程任务控制</h1>
            <div className="desc">手机上看到的队列与桌面端完全一致，可取消 / 重试</div>
          </div>
        </div>
        <Card title="任务队列">
          {tasks.length === 0 ? (
            <Empty text="暂无任务" />
          ) : (
            <table>
              <thead>
                <tr>
                  <th>任务</th>
                  <th style={{ width: 90 }}>状态</th>
                  <th style={{ width: 130 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {tasks.slice(0, 20).map((t) => (
                  <tr key={t.id} className="body">
                    <td>
                      <div style={{ fontSize: 13 }}>{t.title}</div>
                      <div className="muted">{t.message}</div>
                      <Progress percent={t.percent} status={t.status} />
                    </td>
                    <td><Badge status={t.status} /></td>
                    <td>
                      {t.status === 'failed' && (
                        <button className="ghost sm" onClick={() => api.retryTask(t.id)}>
                          重试
                        </button>
                      )}
                      {(t.status === 'queued' || t.status === 'running') && (
                        <button className="ghost sm" onClick={() => api.cancelTask(t.id)}>
                          取消
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </>
    );
  }

  if (tab === 'asset') {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>远程素材查看</h1>
            <div className="desc">共 {assets.length} 个素材，含解析与向量化状态</div>
          </div>
        </div>
        <Card title="素材">
          {assets.length === 0 ? (
            <Empty text="素材库为空" />
          ) : (
            <table>
              <tbody>
                {assets.map((a) => (
                  <tr key={a.id} className="body">
                    <td>
                      <div style={{ fontSize: 13 }}>{a.name}</div>
                      <div className="muted">
                        {a.kind} · {a.chunkCount} 段 · {a.vectorCount} 向量
                      </div>
                    </td>
                    <td style={{ width: 90 }} className="muted">{a.parseStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>扫码连接</h1>
          <div className="desc">手机与电脑同一局域网，扫码后即可远程操作全站功能</div>
        </div>
        <button className="ghost sm" onClick={gen}>重新生成</button>
      </div>

      {err && <div className="err-box">{err}</div>}

      <div className="split">
        <Card title="二维码">
          <div style={{ textAlign: 'center' }}>
            <div className="qr-box">
              <canvas ref={canvasRef} />
            </div>
            <div style={{ marginTop: 14 }} className="muted">
              剩余有效 {left}s
            </div>
            <div style={{ marginTop: 6, fontSize: 12 }} className="mono">
              {(qr?.url || '').replace(/^http:\/\//, '')}
            </div>
            <div className="muted" style={{ marginTop: 14, lineHeight: 1.8 }}>
              手机扫码 → 自动换取 Token（12 小时）
              <br />
              局域网地址：{lan || '-'}
              <br />
              如手机打不开，检查防火墙是否放行 {3000} 端口
            </div>
            {qr && (
              <div
                className="tag on"
                style={{ marginTop: 12, cursor: 'pointer', padding: '6px 12px' }}
                onClick={() => navigator.clipboard?.writeText(qr.code)}
              >
                点击复制一次性代码：{qr.code}
              </div>
            )}
          </div>
        </Card>

        <Card title="已连接的设备">
          {sessions.length === 0 ? (
            <Empty text="还没有设备连接" />
          ) : (
            <table>
              <tbody>
                {sessions.map((s, i) => (
                  <tr key={i} className="body">
                    <td>
                      <div style={{ fontSize: 13 }}>{s.device}</div>
                      <div className="muted">
                        到期 {new Date(s.expiresAt).toLocaleString('zh-CN')}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <button
            className="ghost"
            style={{ marginTop: 14 }}
            onClick={async () => {
              await api.revoke();
              setSessions([]);
            }}
          >
            断开所有设备
          </button>
        </Card>
      </div>
    </>
  );
};

export default Mobile;
