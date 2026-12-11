import React, { useEffect, useState } from 'react';
import { Card, Empty, Badge, Progress } from '../components/Common';
import api, { type TaskRecord } from '../services/api';

interface Props {
  params: URLSearchParams;
  tasks: TaskRecord[];
}

const TYPES = [
  { key: 'image', label: '图片生成', scene: '' },
  { key: 'copywriting', label: '图文生成', scene: '' },
  { key: 'poster', label: '海报生成', scene: '' },
  { key: 'video', label: '短视频生成', scene: '' }
];

const VIDEO_SCENES = [
  '产品介绍',
  '古代创意',
  '短剧',
  '带货',
  '音乐产品结合',
  '多维度产品展示',
  '虚拟人物'
];

const Content: React.FC<Props> = ({ params, tasks }) => {
  const type = params.get('type') || 'copywriting';
  const scene = params.get('scene') || '';

  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [videoScene, setVideoScene] = useState(scene || '产品介绍');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [contents, setContents] = useState<any[]>([]);
  const [active, setActive] = useState<any | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState('');

  const load = async () => {
    try {
      setContents(await api.contents());
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    void load();
  }, [tasks.length]);

  const run = async () => {
    if (!title.trim()) return;
    setBusy(true);
    setErr('');
    try {
      await api.generate({
        type,
        title,
        detail: detail + (type === 'video' ? `\n视频类型：${videoScene}` : '')
      });
      setTitle('');
      setDetail('');
      setTimeout(load, 4000);
      setTimeout(load, 15000);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const doExport = async (format: string) => {
    if (!active) return;
    setExporting(true);
    setExportMsg('');
    try {
      const r = await api.exportDoc({
        format,
        title: active.title || '未命名',
        content: active.content || ''
      });
      setExportMsg(
        `已导出：${r.name}\n${r.path}${r.hint ? `\n${r.hint}` : ''}`
      );
      (window as any).ma?.showItem?.(r.path);
    } catch (e: any) {
      setExportMsg(`导出失败：${e.message}`);
    } finally {
      setExporting(false);
    }
  };

  const related = tasks.filter((t) => t.type === type || (type === 'video' && t.type === 'script'));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>内容生产 · {TYPES.find((t) => t.key === type)?.label || type}</h1>
          <div className="desc">
            选类型 → 填主题 → 队列生成 → 人工编辑 → 导出 Word / PDF / PPT
          </div>
        </div>
      </div>

      {err && <div className="err-box">{err}</div>}

      {type === 'video' && (
        <Card title="视频场景（7 类）" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {VIDEO_SCENES.map((s) => (
              <span
                key={s}
                className={`tag ${videoScene === s ? 'on' : ''}`}
                style={{ cursor: 'pointer', padding: '6px 12px' }}
                onClick={() => setVideoScene(s)}
              >
                {s}
              </span>
            ))}
          </div>
        </Card>
      )}

      <div className="split" style={{ marginBottom: 16 }}>
        <Card title="生成需求">
          <label className="field">
            <span>主题</span>
            <input
              value={title}
              placeholder="例：新款静音离心风机的三个卖点"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            <span>具体要求（选填）</span>
            <textarea
              rows={4}
              value={detail}
              placeholder="目标人群、语气、时长、必须出现的卖点…"
              onChange={(e) => setDetail(e.target.value)}
            />
          </label>
          <button onClick={run} disabled={busy || !title.trim()}>
            {busy ? '已提交…' : '开始生成'}
          </button>
        </Card>

        <Card title="同类任务">
          {related.length === 0 ? (
            <Empty text="还没有同类任务" />
          ) : (
            related.slice(0, 6).map((t) => (
              <div key={t.id} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span style={{ maxWidth: '72%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.title}
                  </span>
                  <Badge status={t.status} />
                </div>
                <Progress percent={t.percent} status={t.status} />
                <div className="muted">{t.message}</div>
              </div>
            ))
          )}
        </Card>
      </div>

      <div className="split">
        <Card title="生成结果">
          {contents.length === 0 ? (
            <Empty text="还没有成品" />
          ) : (
            <table>
              <tbody>
                {contents
                  .slice()
                  .reverse()
                  .map((c) => (
                    <tr
                      key={c.id}
                      className="body"
                      style={{ cursor: 'pointer' }}
                      onClick={() => setActive(c)}
                    >
                      <td>
                        <div style={{ fontSize: 13 }}>{c.title}</div>
                        <div className="muted">
                          {c.type} · {c.model} · {(c.content || '').length} 字
                        </div>
                      </td>
                      <td style={{ width: 50, textAlign: 'right' }} className="muted">
                        查看
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title={active ? `预览 · ${active.title}` : '预览'}>
          {!active ? (
            <Empty text="左侧点一条查看内容" />
          ) : (
            <>
              <pre className="out">{active.content}</pre>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="sm" disabled={exporting} onClick={() => doExport('docx')}>
                  Word
                </button>
                <button className="sm ghost" disabled={exporting} onClick={() => doExport('pdf')}>
                  PDF
                </button>
                <button className="sm ghost" disabled={exporting} onClick={() => doExport('pptx')}>
                  PPT
                </button>
                <button className="sm ghost" disabled={exporting} onClick={() => doExport('md')}>
                  MD
                </button>
              </div>
              {exportMsg && (
                <div className="ok-box" style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}>
                  {exportMsg}
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </>
  );
};

export default Content;
