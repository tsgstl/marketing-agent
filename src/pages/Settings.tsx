import React, { useEffect, useState } from 'react';
import { Card, Empty } from '../components/Common';
import api, { type ModelRecord } from '../services/api';

interface Props {
  params: URLSearchParams;
}

const EMPTY_MODEL: Partial<ModelRecord> = {
  provider: 'custom',
  name: '',
  model: '',
  baseUrl: '',
  apiKey: '',
  group: '自定义模型',
  contextLength: 32768,
  capabilities: ['chat'],
  enabled: true,
  isDefault: false
};

const Settings: React.FC<Props> = ({ params }) => {
  const tab = params.get('tab') || 'model';

  const [models, setModels] = useState<ModelRecord[]>([]);
  const [editing, setEditing] = useState<Partial<ModelRecord> | null>(null);
  const [testResult, setTestResult] = useState<Record<string, any>>({});
  const [config, setConfig] = useState<any>(null);
  const [outputs, setOutputs] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const load = async () => {
    try {
      setModels(await api.models());
      setConfig(await api.config());
      setOutputs(await api.outputs());
      setErr('');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveModel = async () => {
    if (!editing?.name || !editing?.model || !editing?.baseUrl) {
      setErr('名称、模型 ID、Base URL 必填');
      return;
    }
    try {
      await api.saveModel(editing);
      setEditing(null);
      setInfo('已保存。API Key 不会明文回显');
      void load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const test = async (id: string) => {
    setTestResult((p) => ({ ...p, [id]: { testing: true } }));
    try {
      const r = await api.testModel(id);
      setTestResult((p) => ({ ...p, [id]: r }));
    } catch (e: any) {
      setTestResult((p) => ({ ...p, [id]: { ok: false, error: e.message } }));
    }
  };

  const groups = ['BOLI 系列', 'DeepSeek', '自定义模型'];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>模型与后台配置</h1>
          <div className="desc">
            {tab === 'model'
              ? '默认 BOLI 系列，可加 DeepSeek 与任意 OpenAI 兼容模型'
              : tab === 'backend'
                ? '存储 / 网络 / 权限 / 硬件'
                : '导出产物统一管理'}
          </div>
        </div>
      </div>

      {err && <div className="err-box">{err}</div>}
      {info && <div className="ok-box">{info}</div>}

      {tab === 'model' && (
        <>
          <Card title="模型列表" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>名称</th>
                  <th style={{ width: 110 }}>模型 ID</th>
                  <th style={{ width: 130 }}>分组</th>
                  <th style={{ width: 90 }}>能力</th>
                  <th style={{ width: 90 }}>Key</th>
                  <th style={{ width: 80 }}>状态</th>
                  <th style={{ width: 150 }}></th>
                </tr>
              </thead>
              <tbody>
                {models.map((m) => (
                  <tr key={m.id} className="body">
                    <td>
                      <div>{m.name}</div>
                      <div className="muted">{m.baseUrl}</div>
                      {testResult[m.id] && !testResult[m.id].testing && (
                        <div
                          className="muted"
                          style={{ color: testResult[m.id].ok ? 'var(--ok)' : 'var(--err)' }}
                        >
                          {testResult[m.id].ok
                            ? `连通 ${testResult[m.id].latencyMs}ms · ${testResult[m.id].reply}`
                            : `失败：${testResult[m.id].error}`}
                        </div>
                      )}
                      {testResult[m.id]?.testing && <div className="muted">测试中…</div>}
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>{m.model}</td>
                    <td className="muted">{m.group}</td>
                    <td className="muted">{(m.capabilities || []).join('/')}</td>
                    <td className="muted">{m.hasKey ? '已配置' : '无'}</td>
                    <td>
                      <span className={`badge ${m.enabled ? 'b-done' : 'b-canceled'}`}>
                        {m.enabled ? '启用' : '停用'}
                      </span>
                      {m.isDefault && <span className="tag on" style={{ marginLeft: 4 }}>默认</span>}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="ghost sm" onClick={() => test(m.id)}>
                        测试
                      </button>{' '}
                      <button className="ghost sm" onClick={() => setEditing(m)}>
                        编辑
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button style={{ marginTop: 14 }} onClick={() => setEditing({ ...EMPTY_MODEL })}>
              新增模型
            </button>
          </Card>

          {editing && (
            <Card title={editing.id ? '编辑模型' : '新增模型'}>
              <div className="row" style={{ marginBottom: 12 }}>
                <label className="field" style={{ marginBottom: 0 }}>
                  <span>显示名称</span>
                  <input
                    value={editing.name || ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="DeepSeek Chat"
                  />
                </label>
                <label className="field" style={{ marginBottom: 0 }}>
                  <span>分组</span>
                  <select
                    value={editing.group || '自定义模型'}
                    onChange={(e) => setEditing({ ...editing, group: e.target.value })}
                  >
                    {groups.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="row" style={{ marginBottom: 12 }}>
                <label className="field" style={{ marginBottom: 0 }}>
                  <span>模型 ID</span>
                  <input
                    value={editing.model || ''}
                    onChange={(e) => setEditing({ ...editing, model: e.target.value })}
                    placeholder="deepseek-chat"
                  />
                </label>
                <label className="field" style={{ marginBottom: 0 }}>
                  <span>Base URL（OpenAI 兼容）</span>
                  <input
                    value={editing.baseUrl || ''}
                    onChange={(e) => setEditing({ ...editing, baseUrl: e.target.value })}
                    placeholder="https://api.deepseek.com/v1"
                  />
                </label>
              </div>

              <label className="field">
                <span>API Key（留空表示不修改）</span>
                <input
                  type="password"
                  value={editing.apiKey === '已配置' ? '' : editing.apiKey || ''}
                  onChange={(e) => setEditing({ ...editing, apiKey: e.target.value })}
                  placeholder="sk-..."
                />
              </label>

              <div className="row" style={{ marginBottom: 12 }}>
                <label className="field" style={{ marginBottom: 0 }}>
                  <span>上下文长度</span>
                  <input
                    type="number"
                    value={editing.contextLength || 32768}
                    onChange={(e) =>
                      setEditing({ ...editing, contextLength: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="field" style={{ marginBottom: 0 }}>
                  <span>能力（逗号分隔）</span>
                  <input
                    value={(editing.capabilities || []).join(',')}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        capabilities: e.target.value.split(',').map((s) => s.trim()).filter(Boolean)
                      })
                    }
                    placeholder="chat,embedding"
                  />
                </label>
              </div>

              <div className="row" style={{ marginBottom: 14 }}>
                <label className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    style={{ width: 16, height: 16 }}
                    checked={editing.enabled !== false}
                    onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
                  />
                  启用
                </label>
                <label className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    style={{ width: 16, height: 16 }}
                    checked={Boolean(editing.isDefault)}
                    onChange={(e) => setEditing({ ...editing, isDefault: e.target.checked })}
                  />
                  设为默认对话模型
                </label>
              </div>

              <div className="row" style={{ justifyContent: 'flex-start' }}>
                <button className="fixed" onClick={saveModel}>保存</button>
                <button className="ghost fixed" onClick={() => setEditing(null)}>取消</button>
              </div>
            </Card>
          )}
        </>
      )}

      {tab === 'backend' && config && (
        <div className="grid c2">
          <Card title="存储与网络">
            <div className="muted" style={{ lineHeight: 2, fontSize: 12.5 }}>
              <div>数据目录：{config.storageDir}</div>
              <div>监听地址：{config.host}:{config.port}</div>
              <div>局域网地址：{config.lan}</div>
              <div>移动端页面：http://{config.lan}:{config.port}/m</div>
            </div>
          </Card>
          <Card title="任务引擎">
            <div className="muted" style={{ lineHeight: 2, fontSize: 12.5 }}>
              <div>并发上限：{config.concurrency}</div>
              <div>失败重试：{config.maxRetry} 次</div>
            </div>
          </Card>
          <Card title="权限">
            <div className="muted" style={{ lineHeight: 2, fontSize: 12.5 }}>
              <div>移动端可控制：{config.permission?.mobileControl ? '是' : '否'}</div>
              <div>移动端可导出：{config.permission?.mobileExport ? '是' : '否'}</div>
            </div>
          </Card>
          <Card title="硬件">
            <div className="muted" style={{ lineHeight: 2, fontSize: 12.5 }}>
              <div>摄像头：{config.camera?.enabled ? '已启用' : '已停用'}</div>
              <div>摄像头设备：{config.camera?.deviceId || '系统默认'}</div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'export' && (
        <Card title="导出产物">
          {outputs.length === 0 ? (
            <Empty text="还没有导出过文件" />
          ) : (
            <table>
              <thead>
                <tr>
                  <th>文件名</th>
                  <th style={{ width: 90 }}>格式</th>
                  <th style={{ width: 90 }}>大小</th>
                  <th style={{ width: 160 }}>时间</th>
                  <th style={{ width: 70 }}></th>
                </tr>
              </thead>
              <tbody>
                {outputs.map((o) => (
                  <tr key={o.path} className="body">
                    <td>{o.name}</td>
                    <td className="muted">{o.format}</td>
                    <td className="mono">{(o.size / 1024).toFixed(1)} KB</td>
                    <td className="muted">{new Date(o.mtime).toLocaleString('zh-CN')}</td>
                    <td style={{ textAlign: 'right' }}>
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
      )}
    </>
  );
};

export default Settings;
