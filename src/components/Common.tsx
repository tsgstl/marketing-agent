import React from 'react';

export const Card: React.FC<{
  title?: string;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}> = ({ title, children, className = '', style }) => (
  <section className={`card ${className}`} style={style}>
    {title && <h3>{title}</h3>}
    {children}
  </section>
);

export const Tile: React.FC<{
  icon: string;
  title: string;
  desc?: string;
  onClick?: () => void;
}> = ({ icon, title, desc, onClick }) => {
  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return (
    <div className="tile" onMouseMove={onMove} onClick={onClick}>
      <span className="ico">{icon}</span>
      <div className="t">{title}</div>
      {desc && <div className="d">{desc}</div>}
    </div>
  );
};

export const Stat: React.FC<{ n: number | string; label: string }> = ({ n, label }) => (
  <div className="stat">
    <div className="n">{n}</div>
    <div className="l">{label}</div>
  </div>
);

const STATUS_TEXT: Record<string, string> = {
  queued: '排队',
  running: '执行中',
  done: '完成',
  failed: '失败',
  canceled: '已取消'
};

export const Badge: React.FC<{ status: string }> = ({ status }) => (
  <span className={`badge b-${status}`}>{STATUS_TEXT[status] || status}</span>
);

export const Progress: React.FC<{ percent: number; status: string }> = ({ percent, status }) => (
  <div className="bar">
    <i
      className={status === 'done' ? 'ok' : status === 'failed' ? 'err' : ''}
      style={{ width: `${Math.max(2, percent)}%` }}
    />
  </div>
);

export const Empty: React.FC<{ text: string }> = ({ text }) => <div className="empty">{text}</div>;
