import React, { useEffect, useState } from 'react';
import { Card, Empty, Badge } from '../components/Common';
import api from '../services/api';

interface Props {
  params: URLSearchParams;
}

const TEMPLATES = [
  { name: '工厂实拍 · 产线巡览', dur: '45s', hook: '开场 3 秒出火花特写', use: '建立制造实力' },
  { name: '产品对比 · 前后差异', dur: '30s', hook: '左右分屏同框对比', use: '突出性能差异' },
  { name: '老板出镜 · 三句话讲清', dur: '25s', hook: '第一句直接报价', use: '招商与信任' },
  { name: '客户见证 · 现场反馈', dur: '40s', hook: '客户原声开场', use: '降低决策成本' },
  { name: '拆箱开箱 · 细节特写', dur: '35s', hook: '撕膜声 + 特写', use: '带货转化' },
  { name: '知识科普 · 避坑指南', dur: '60s', hook: '先给结论再讲原因', use: '涨粉与专业度' }
];

const Video: React.FC<Props> = ({ params }) => {
  const tab = params.get('tab') || 'template';

  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState('');
  const [outputs, setOutputs] = useState<any[]>([]);
  const [mine, setMine] = useState<any[]>([]);

  useEffect(() => {
    if (tab === 'mine') {
      api.outputs().then(setOutputs).catch(() => {});
      api.contents().then(setMine).catch(() => {});
    }
  }, [tab]);

  const breakdown = async () => {
    if (!url.trim()) return;
    setBusy(true);
    setErr('');
    setResult(null);
    try {
      // 走 BOLI 子模块（独立服务，默认 3000 端口冲突时由用户改 MA_BOLI_PORT）
      const r = await fetch('http://127.0.0.1:3100/api/douyin/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      if (!r.ok) throw new Error(`拆解服务返回 ${r.status}`);
      setResult(await r.json());
    } catch (e: any) {
      setErr(
        `${e.message}\n\n拆解需要 BOLI 子模块在 3100 端口运行：\ncd modules/video-breakdown && set PORT=3100 && node sidecar/index.js`
      );
    } finally {
      setBusy(false);
    }
  };

  if (tab === 'breakdown') {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>爆款视频拆解</h1>
            <div className="desc">解析抖音链接 → 节奏点 / 文案结构 / BGM 分段 / 洞察</div>
          </div>
        </div>

        {err && <div className="err-box">{err}</div>}

        <Card title="粘贴链接" style={{ marginBottom: 16 }}>
          <div className="row">
            <input
              value={url}
              placeholder="7.94 复制打开抖音… https://v.douyin.com/xxxxx/"
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && breakdown()}
            />
            <button className="fixed" onClick={breakdown} disabled={busy}>
              {busy ? '拆解中…' : '开始拆解'}
            </button>
          </div>
        </Card>

        {result && (
          <Card title="拆解结果">
            <pre className="out">{JSON.stringify(result, null, 2)}</pre>
          </Card>
        )}
      </>
    );
  }

  if (tab === 'mine') {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>我的视频</h1>
            <div className="desc">生成方案 {mine.length} 条 · 导出文件 {outputs.length} 个</div>
          </div>
        </div>

        <div className="split">
          <Card title="视频方案">
            {mine.filter((m) => m.type === 'video' || m.type === 'script').length === 0 ? (
              <Empty text="还没有视频方案，去「内容生产 → 短视频生成」做一条" />
            ) : (
              <table>
                <tbody>
                  {mine
                    .filter((m) => m.type === 'video' || m.type === 'script')
                    .reverse()
                    .map((m) => (
                      <tr key={m.id} className="body">
                        <td>
                          <div style={{ fontSize: 13 }}>{m.title}</div>
                          <div className="muted">{m.type} · {m.model}</div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="导出文件">
            {outputs.length === 0 ? (
              <Empty text="还没有导出过文件" />
            ) : (
              <table>
                <tbody>
                  {outputs.map((o) => (
                    <tr key={o.path} className="body">
                      <td>
                        <div style={{ fontSize: 13 }}>{o.name}</div>
                        <div className="muted">
                          {(o.size / 1024).toFixed(1)} KB · {new Date(o.mtime).toLocaleString('zh-CN')}
                        </div>
                      </td>
                      <td style={{ width: 60, textAlign: 'right' }}>
                        <button
                          className="ghost sm"
                          onClick={() => (window as any).ma?.showItem?.(o.path)}
                        >
                          定位
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>爆款视频模板</h1>
          <div className="desc">6 个可直接套用的结构，选一个去「内容生产」落地</div>
        </div>
      </div>

      <div className="grid c3">
        {TEMPLATES.map((t) => (
          <Card key={t.name} title={t.name}>
            <div style={{ fontSize: 12.5, lineHeight: 1.8, color: '#c3cadb' }}>
              <div>时长：{t.dur}</div>
              <div>钩子：{t.hook}</div>
              <div>适合：{t.use}</div>
            </div>
            <button
              className="ghost sm"
              style={{ marginTop: 12 }}
              onClick={() => {
                window.location.hash = `/content?type=video&scene=${encodeURIComponent(t.use)}`;
              }}
            >
              用这个结构
            </button>
          </Card>
        ))}
      </div>
    </>
  );
};

export default Video;
