import React, { useEffect, useRef, useState } from 'react';
import { Card, Empty } from '../components/Common';
import api, { type AssetRecord } from '../services/api';

interface Props {
  params: URLSearchParams;
}

const CATS = [
  { key: 'all', label: '全部' },
  { key: 'intro', label: '公司介绍' },
  { key: 'scene', label: '场景照片' },
  { key: 'product', label: '产品图' },
  { key: 'person', label: '人物出镜照' },
  { key: 'doc', label: '文档' },
  { key: 'other', label: '其他' }
];

const Knowledge: React.FC<Props> = ({ params }) => {
  const cat = params.get('cat') || 'all';
  const view = params.get('view');

  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<any[]>([]);
  const [current, setCurrent] = useState<string>('doc');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    try {
      const r = await api.assets(cat === 'all' ? undefined : cat);
      setAssets(r.assets);
      setErr('');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    void load();
  }, [cat]);

  const upload = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setBusy(true);
    setMsg('');
    setErr('');
    let ok = 0;
    for (const f of Array.from(files)) {
      try {
        const r = await api.uploadAsset(f, current, []);
        ok += 1;
        if (r.warning) setMsg((m) => `${m}\n${r.name}：${r.warning}`);
      } catch (e: any) {
        setErr((m) => `${m}\n${f.name}：${e.message}`);
      }
    }
    setMsg((m) => `成功入库 ${ok} 个文件\n${m}`.trim());
    setBusy(false);
    void load();
  };

  const search = async () => {
    if (!query.trim()) return;
    try {
      const r = await api.searchKb(query, 6);
      setHits(r);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const del = async (id: string) => {
    if (!window.confirm('确认删除该素材？向量索引会一起移除')) return;
    await api.removeAsset(id);
    void load();
  };

  const totalChunks = assets.reduce((n, a) => n + (a.chunkCount || 0), 0);
  const totalVectors = assets.reduce((n, a) => n + (a.vectorCount || 0), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{view === 'parse' ? '文档解析与向量化' : '知识库 / 素材库'}</h1>
          <div className="desc">
            {assets.length} 个素材 · {totalChunks} 个文本块 · {totalVectors} 条向量
          </div>
        </div>
        <label className="fixed">
          <input
            ref={fileRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => upload(e.target.files)}
          />
          <button onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? '入库中…' : '上传素材'}
          </button>
        </label>
      </div>

      {err && <div className="err-box">{err}</div>}
      {msg && <div className="ok-box" style={{ whiteSpace: 'pre-wrap' }}>{msg}</div>}

      <div className="grid c2" style={{ marginBottom: 16 }}>
        <Card title="上传目标分类">
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <select value={current} onChange={(e) => setCurrent(e.target.value)}>
              {CATS.filter((c) => c.key !== 'all').map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <button className="ghost fixed" onClick={() => fileRef.current?.click()}>
              选择文件
            </button>
          </div>
          <div className="muted" style={{ marginTop: 10, lineHeight: 1.7 }}>
            支持 txt / md / docx / pptx / xlsx / pdf / 图片。
            <br />
            docx、pptx 用内置 zip 解析提取文本，无需装库；pdf 需系统有 pdftotext。
          </div>
        </Card>

        <Card title="知识库检索">
          <div className="row">
            <input
              placeholder="输入问题，试一下能不能召回企业资料"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && search()}
            />
            <button className="fixed ghost" onClick={search}>
              检索
            </button>
          </div>
          <div style={{ marginTop: 12 }}>
            {hits.length === 0 ? (
              <div className="muted">暂无检索结果</div>
            ) : (
              hits.map((h, i) => (
                <div key={i} style={{ marginBottom: 10, fontSize: 12.5 }}>
                  <span className="tag on">score {h.score?.toFixed(3)}</span>
                  <div style={{ color: '#b9c0d0', lineHeight: 1.6 }}>
                    {h.text.slice(0, 220)}…
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Card title={view === 'parse' ? '解析状态明细' : '素材列表'}>
        {assets.length === 0 ? (
          <Empty text="还没有素材。上传企业介绍、产品图、文档，生成内容时才会引用真实资料" />
        ) : (
          <table>
            <thead>
              <tr>
                <th>名称</th>
                <th style={{ width: 90 }}>分类</th>
                <th style={{ width: 90 }}>类型</th>
                <th style={{ width: 80 }}>文本块</th>
                <th style={{ width: 80 }}>向量</th>
                <th style={{ width: 90 }}>状态</th>
                <th style={{ width: 60 }}></th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.id} className="body">
                  <td>
                    <div>{a.name}</div>
                    {a.warning && (
                      <div className="muted" style={{ color: 'var(--warn)' }}>
                        {a.warning}
                      </div>
                    )}
                  </td>
                  <td className="muted">{a.category}</td>
                  <td className="muted">{a.kind}</td>
                  <td className="mono">{a.chunkCount}</td>
                  <td className="mono">{a.vectorCount}</td>
                  <td>
                    <span className={`badge ${a.parseStatus === 'parsed' ? 'b-done' : a.parseStatus === 'partial' ? 'b-queued' : 'b-failed'}`}>
                      {a.parseStatus}
                    </span>
                  </td>
                  <td>
                    <button className="ghost sm" onClick={() => del(a.id)}>
                      删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
};

export default Knowledge;
