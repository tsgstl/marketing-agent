import React, { useState, useRef, useEffect } from 'react';
import api from '../services/api';

interface Msg {
  role: 'user' | 'bot';
  text: string;
}

interface Props {
  onAction?: (intent: string) => void;
}

const QUICK = [
  '给厂里新到的激光切割机写个短视频脚本',
  '生成一个抖音招商引流计划',
  '查一下现在的任务进度',
  '把刚才的文案导出成 Word'
];

const AIPanel: React.FC<Props> = ({ onAction }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: 'bot',
      text: '我是调度助手。可以直接说：\n· 生成一个 XX 营销计划\n· 写个 XX 的短视频脚本\n· 查任务进度\n· 导出文案'
    }
  ]);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [msgs, open]);

  const send = async (text?: string) => {
    const t = (text ?? input).trim();
    if (!t || busy) return;
    setInput('');
    setMsgs((m) => [...m, { role: 'user', text: t }]);
    setBusy(true);

    try {
      const r = await api.assistant(t);
      const extra = r.executed ? '\n\n✓ 已自动执行' : '';
      setMsgs((m) => [...m, { role: 'bot', text: `${r.reply || '已处理'}${extra}` }]);
      if (r.executed && onAction) onAction(r.intent);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: 'bot', text: `出错了：${e.message}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="ai-fab" onClick={() => setOpen((v) => !v)} title="AI 小助手">
        ✦
      </div>

      {open && (
        <div className="ai-panel">
          <div className="ai-head">
            <span>✦ AI 小助手</span>
            <span
              style={{ cursor: 'pointer', color: 'var(--text-faint)' }}
              onClick={() => setOpen(false)}
            >
              ✕
            </span>
          </div>

          <div className="ai-body" ref={bodyRef}>
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                {m.text}
              </div>
            ))}
            {busy && <div className="msg bot">思考中…</div>}
          </div>

          <div style={{ padding: '0 14px 8px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {QUICK.map((q) => (
              <span
                key={q}
                className="tag"
                style={{ cursor: 'pointer' }}
                onClick={() => send(q)}
              >
                {q}
              </span>
            ))}
          </div>

          <div className="ai-foot">
            <input
              value={input}
              placeholder="说点什么，或点上面的快捷指令"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button className="fixed" onClick={() => send()} disabled={busy}>
              发送
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default AIPanel;
