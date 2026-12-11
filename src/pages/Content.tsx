import React, { useEffect, useRef, useState } from 'react';
import { Card, Empty, Badge, Progress } from '../components/Common';
import api, { type TaskRecord, type ComfyStatus, BASE } from '../services/api';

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

const PRESETS = [
  { key: 'zimage', label: 'Z-Image Turbo', hint: '1024² · 8 步 · 约 25s · 推荐' },
  { key: 'sd15', label: 'SD1.5 DreamShaper', hint: '768² · 28 步 · 约 10s · 草稿' },
  { key: 'flux', label: 'Flux.1-dev fp8', hint: '1024² · 20 步 · 12GB 显存会换页，3-8 分钟' }
];

const RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9'];

const Content: React.FC<Props> = ({ params, tasks }) => {
  const type = params.get('type') || 'copywriting';
  const scene = params.get('scene') || '';
  const isVisual = type === 'image' || type === 'poster';

  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [videoScene, setVideoScene] = useState(scene || '产品介绍');
  const [preset, setPreset] = useState('zimage');
  const [ratio, setRatio] = useState(type === 'poster' ? '3:4' : '1:1');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState('');
  const [err, setErr] = useState('');
  const [contents, setContents] = useState<any[]>([]);
  const [active, setActive] = useState<any | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState('');
  const [comfy, setComfy] = useState<ComfyStatus | null>(null);
  const [gallery, setGallery] = useState<any[]>([]);
  const [renderVideo, setRenderVideo] = useState(false);
  const [videoSeconds, setVideoSeconds] = useState(3);
  const [videos, setVideos] = useState<any[]>([]);
  const pollRef = useRef<number | null>(null);

  const load = async () => {
    try {
      const [list, imgs, vids] = await Promise.all([
        api.contents(),
        isVisual ? api.images(24).catch(() => []) : Promise.resolve([]),
        type === 'video' ? api.videos(12).then((r) => r.videos).catch(() => []) : Promise.resolve([])
      ]);
      setContents(list);
      if (isVisual) setGallery(imgs as any[]);
      if (type === 'video') setVideos(vids as any[]);
      return list;
    } catch (e: any) {
      setErr(e.message);
      return [];
    }
  };

  const loadComfy = async () => {
    try {
      setComfy(await api.comfyStatus());
    } catch {
      setComfy({ online: false, base: '—', error: '网关不可达' });
    }
  };

  useEffect(() => {
    void load();
    void loadComfy();
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [type]);

  useEffect(() => {
    setRatio(type === 'poster' ? '3:4' : '1:1');
  }, [type]);

  /** 出图链路比纯文案长，按要求轮询到成品出现 */
  const startPolling = (baseline: number, timeoutSec: number) => {
    const started = Date.now();
    const block = renderVideo ? 2400 : preset === 'flux' ? 600 : 180;
    const limit = Math.max(timeoutSec, block);
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(async () => {
      const list = await load();
      if (list.length > baseline) {
        setWaiting('');
        window.clearInterval(pollRef.current!);
        return;
      }
      const el = Math.round((Date.now() - started) / 1000);
      setWaiting(`生成中… 已等待 ${el}s${el > 90 && isVisual ? '（首次加载模型较慢）' : ''}`);
      if (el > limit) {
        setWaiting(`超过 ${limit}s 仍未返回，去任务面板看错误详情`);
        window.clearInterval(pollRef.current!);
      }
    }, 4000);
  };

  const run = async () => {
    if (!title.trim()) return;
    setBusy(true);
    setErr('');
    setWaiting('');
    try {
      const baseline = contents.length;
      await api.generate({
        type,
        title,
        detail: detail + (type === 'video' ? `\n视频类型：${videoScene}` : ''),
        ...(isVisual ? { comfyPreset: preset, ratio } : {}),
        ...(type === 'video' && renderVideo
          ? { renderVideo: true, videoPreset: 'wan22', seconds: videoSeconds, ratio }
          : {})
      });
      setTitle('');
      setDetail('');
      setWaiting(renderVideo ? '已提交队列，视频需数分钟…' : '已提交队列…');
      startPolling(baseline, renderVideo ? 2400 : preset === 'flux' ? 900 : 300);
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
      setExportMsg(`已导出：${r.name}\n${r.path}${r.hint ? `\n${r.hint}` : ''}`);
      (window as any).ma?.showItem?.(r.path);
    } catch (e: any) {
      setExportMsg(`导出失败：${e.message}`);
    } finally {
      setExporting(false);
    }
  };

  const openImage = (img: any) => {
    setActive({
      id: img.id,
      title: img.projectTitle || '生成图片',
      content: `## 提示词\n\n${img.prompt}\n\n## 参数\n\n- 档位：${img.preset}\n- 尺寸：${img.width}×${img.height}\n- 步数：${img.steps}\n- 种子：${img.seed}\n- 耗时：${img.elapsed}s\n`,
      image: img,
      type: 'image'
    });
  };

  const openVideo = (v: any) => {
    setActive({
      id: v.id,
      title: v.projectTitle || '生成短片',
      content: `## 提示词\n\n${v.prompt}\n\n## 参数\n\n- 档位：${v.preset}\n- 尺寸：${v.width}×${v.height}\n- 时长：${v.frames} 帧 / ${v.seconds}s @ ${v.fps}fps\n- 步数：${v.steps}\n- 种子：${v.seed}\n- 耗时：${v.elapsed}s\n`,
      video: v,
      type: 'video'
    });
  };

  const imgUrl = (u: string) => {
    if (u.startsWith('http')) return u;
    const t = (window as any).maToken;
    return `${BASE}${u}${t ? `${u.includes('?') ? '&' : '?'}token=${t}` : ''}`;
  };

  const related = tasks.filter((t) => t.type === type || (type === 'video' && t.type === 'script'));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>内容生产 · {TYPES.find((t) => t.key === type)?.label || type}</h1>
          <div className="desc">
            {isVisual
              ? '填主题 → 模型出提示词 → ComfyUI 出真图 → 导出'
              : '选类型 → 填主题 → 队列生成 → 人工编辑 → 导出 Word / PDF / PPT'}
          </div>
        </div>
      </div>

      {err && <div className="err-box">{err}</div>}

      {isVisual && (
        <Card title="ComfyUI 出图引擎" style={{ marginBottom: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              {!comfy ? (
                <div className="muted">探测中…</div>
              ) : comfy.online ? (
                <div style={{ fontSize: 12.5, lineHeight: 1.9 }}>
                  <span style={{ color: 'var(--ok, #4ade80)' }}>● 在线</span>
                  <span className="muted">
                    {'  '}v{comfy.version} · {comfy.gpu} · 显存{' '}
                    {((comfy.vramFree || 0) / 1024 ** 3).toFixed(1)} /{' '}
                    {((comfy.vramTotal || 0) / 1024 ** 3).toFixed(1)} GB 空闲
                  </span>
                </div>
              ) : (
                <div style={{ fontSize: 12.5 }}>
                  <span style={{ color: '#f87171' }}>● 离线</span>
                  <span className="muted"> {comfy.base} — 请先启动 ComfyUI，再点刷新</span>
                </div>
              )}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="sm ghost" onClick={loadComfy}>
                  刷新状态
                </button>
                <button
                  className="sm ghost"
                  onClick={async () => {
                    await api.comfyFree().catch(() => {});
                    void loadComfy();
                  }}
                >
                  释放显存
                </button>
                <button
                  className="sm ghost"
                  onClick={async () => {
                    await api.comfyInterrupt().catch(() => {});
                    setWaiting('已中断');
                  }}
                >
                  中断出图
                </button>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <div className="muted" style={{ marginBottom: 6 }}>
              出图档位
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {PRESETS.map((p) => (
                <div
                  key={p.key}
                  onClick={() => setPreset(p.key)}
                  style={{
                    cursor: 'pointer',
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: `1px solid ${preset === p.key ? 'var(--accent,#6ea8fe)' : 'rgba(255,255,255,.12)'}`,
                    background: preset === p.key ? 'rgba(110,168,254,.12)' : 'transparent',
                    minWidth: 170
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{p.label}</div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {p.hint}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <div className="muted" style={{ marginBottom: 6 }}>
              画幅比例
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {RATIOS.map((r) => (
                <span
                  key={r}
                  className={`tag ${ratio === r ? 'on' : ''}`}
                  style={{ cursor: 'pointer', padding: '5px 11px' }}
                  onClick={() => setRatio(r)}
                >
                  {r}
                </span>
              ))}
            </div>
          </div>
        </Card>
      )}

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

          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,.08)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={renderVideo}
                onChange={(e) => setRenderVideo(e.target.checked)}
                style={{ width: 15, height: 15 }}
              />
              <span style={{ fontSize: 13 }}>渲染真实短片（Wan2.2 T2V 14B）</span>
            </label>
            <div className="muted" style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.7 }}>
              开启后先出脚本，再用 ComfyUI 渲一 mp4。14B 双专家在 12GB 显存上要换页，
              每段约 8-20 分钟；渲染期间本地模型会被挤出显存。
            </div>
            {renderVideo && (
              <div style={{ marginTop: 12 }}>
                <div className="muted" style={{ marginBottom: 6 }}>
                  时长
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[2, 3, 5].map((s) => (
                    <span
                      key={s}
                      className={`tag ${videoSeconds === s ? 'on' : ''}`}
                      style={{ cursor: 'pointer', padding: '5px 12px' }}
                      onClick={() => setVideoSeconds(s)}
                    >
                      {s} 秒
                    </span>
                  ))}
                  <span className="muted" style={{ fontSize: 11, alignSelf: 'center' }}>
                    16fps · 最多 81 帧
                  </span>
                </div>
                <div className="muted" style={{ marginBottom: 6, marginTop: 12 }}>
                  画幅（视频固定按最长边压到 480p）
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {['16:9', '9:16', '1:1'].map((r) => (
                    <span
                      key={r}
                      className={`tag ${ratio === r ? 'on' : ''}`}
                      style={{ cursor: 'pointer', padding: '5px 12px' }}
                      onClick={() => setRatio(r)}
                    >
                      {r}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      <div className="split" style={{ marginBottom: 16 }}>
        <Card title="生成需求">
          <label className="field">
            <span>主题</span>
            <input
              value={title}
              placeholder={isVisual ? '例：静音离心风机 X200 产品主图，不锈钢机身，展厅背景' : '例：新款静音离心风机的三个卖点'}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="field">
            <span>具体要求（选填）</span>
            <textarea
              rows={4}
              value={detail}
              placeholder={
                isVisual
                  ? '画面主体、背景、光线、颜色偏好、必须出现的元素…'
                  : '目标人群、语气、时长、必须出现的卖点…'
              }
              onChange={(e) => setDetail(e.target.value)}
            />
          </label>
          <button onClick={run} disabled={busy || !title.trim()}>
            {busy ? '已提交…' : isVisual ? '生成图片' : '开始生成'}
          </button>
          {waiting && (
            <div className="muted" style={{ marginTop: 10, fontSize: 12 }}>
              {waiting}
            </div>
          )}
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
        <Card title={isVisual ? '成品与图库' : '生成结果'}>
          {isVisual && gallery.length > 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
                gap: 8,
                marginBottom: 14
              }}
            >
              {gallery.map((g) => (
                <div
                  key={g.id}
                  onClick={() => openImage(g)}
                  title={g.prompt}
                  style={{
                    cursor: 'pointer',
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid rgba(255,255,255,.1)',
                    aspectRatio: `${g.width} / ${g.height}`,
                    background: '#000'
                  }}
                >
                  <img
                    src={imgUrl(g.url)}
                    alt={g.projectTitle || g.id}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              ))}
            </div>
          )}

          {type === 'video' && videos.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div className="muted" style={{ marginBottom: 8 }}>
                已渲染短片（{videos.length}）
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                {videos.map((v) => (
                  <div
                    key={v.id}
                    onClick={() => openVideo(v)}
                    title={v.prompt}
                    style={{
                      cursor: 'pointer',
                      borderRadius: 9,
                      overflow: 'hidden',
                      border: '1px solid rgba(255,255,255,.1)',
                      background: '#000'
                    }}
                  >
                    <video
                      src={imgUrl(v.url)}
                      muted
                      preload="metadata"
                      style={{ width: '100%', aspectRatio: `${v.width} / ${v.height}`, objectFit: 'cover', display: 'block' }}
                    />
                    <div className="muted" style={{ fontSize: 10.5, padding: '5px 7px' }}>
                      {v.width}×{v.height} · {v.seconds}s · {v.elapsed}s
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {contents.length === 0 ? (
            <Empty text={isVisual ? '还没有成品，先出一张图' : '还没有成品'} />
          ) : (
            <table>
              <tbody>
                {contents
                  .slice()
                  .reverse()
                  .map((c) => (
                    <tr key={c.id} className="body" style={{ cursor: 'pointer' }} onClick={() => setActive(c)}>
                      <td>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          {c.image && (
                            <img
                              src={imgUrl(c.image.url)}
                              alt=""
                              style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 5 }}
                            />
                          )}
                          <div>
                            <div style={{ fontSize: 13 }}>{c.title}</div>
                            <div className="muted">
                              {c.type} · {c.model} · {(c.content || '').length} 字
                              {c.image ? ` · 图 ${c.image.width}×${c.image.height} ${c.image.elapsed}s` : ''}
                              {c.imageError ? ' · 出图失败' : ''}
                            </div>
                          </div>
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
              {active.image && (
                <div style={{ marginBottom: 14 }}>
                  <img
                    src={imgUrl(active.image.url)}
                    alt=""
                    style={{ width: '100%', borderRadius: 10, display: 'block', border: '1px solid rgba(255,255,255,.1)' }}
                  />
                  <div className="urlbar">
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {active.image.path}
                    </span>
                    <button className="sm ghost" onClick={() => (window as any).ma?.showItem?.(active.image.path)}>
                      打开
                    </button>
                  </div>
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                    {active.image.preset} · {active.image.width}×{active.image.height} · {active.image.steps} 步 · seed{' '}
                    {active.image.seed} · {active.image.elapsed}s · {(active.image.bytes / 1024).toFixed(0)} KB
                    {active.image.contention > 0 && (
                      <span style={{ color: '#fbbf24' }}>
                        {' '}· 显存被抢 {active.image.contention} 次
                      </span>
                    )}
                  </div>
                </div>
              )}
              {active.imageError && (
                <div className="err-box" style={{ marginBottom: 12 }}>
                  出图失败：{active.imageError}
                </div>
              )}
              {active.video && (
                <div style={{ marginBottom: 14 }}>
                  <video
                    src={imgUrl(active.video.url)}
                    controls
                    loop
                    playsInline
                    style={{ width: '100%', borderRadius: 10, display: 'block', border: '1px solid rgba(255,255,255,.1)', background: '#000' }}
                  />
                  <div className="urlbar">
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {active.video.path}
                    </span>
                    <button className="sm ghost" onClick={() => (window as any).ma?.showItem?.(active.video.path)}>
                      打开
                    </button>
                  </div>
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                    {active.video.preset} · {active.video.width}×{active.video.height} · {active.video.frames} 帧 /{' '}
                    {active.video.seconds}s @ {active.video.fps}fps · {active.video.steps} 步 · seed {active.video.seed} ·{' '}
                    {active.video.elapsed}s · {(active.video.bytes / 1024 / 1024).toFixed(1)} MB
                    {active.video.contention > 0 && (
                      <span style={{ color: '#fbbf24' }}> · 显存被抢 {active.video.contention} 次</span>
                    )}
                  </div>
                </div>
              )}
              {active.videoError && (
                <div className="err-box" style={{ marginBottom: 12 }}>
                  视频渲染失败：{active.videoError}
                </div>
              )}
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
