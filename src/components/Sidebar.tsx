import React from 'react';
import { NAV } from '../config/nav';

interface Props {
  route: string;
  online: boolean;
  onNavigate: (route: string) => void;
}

const GRAND_OWNER = new Set(['knowledge', 'content']);

const Sidebar: React.FC<Props> = ({ route, online, onNavigate }) => {
  const path = route.split('?')[0];

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="name">智能营销智能体</div>
        <div className="ver">MARKETING AGENT v1.0</div>
      </div>

      <nav className="nav">
        {NAV.map((g) => {
          const active = path.startsWith(g.route);
          return (
            <div key={g.id}>
              <div
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => onNavigate(g.route)}
              >
                <span className="ico">{g.icon}</span>
                <span>{g.label}</span>
              </div>

              {active && g.children && (
                <div className="nav-sub">
                  {g.children.map((c) => (
                    <a
                      key={c.id}
                      className={`sub-item ${route === c.route ? 'active' : ''}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(c.route);
                      }}
                      href={c.route}
                    >
                      {c.label}
                    </a>
                  ))}

                  {GRAND_OWNER.has(g.id) && g.grand && (
                    <>
                      <div className="sub-item" style={{ opacity: 0.5, cursor: 'default' }}>
                        二级场景
                      </div>
                      {g.grand.map((x) => (
                        <a
                          key={x.route}
                          className={`sub-item ${route === x.route ? 'active' : ''}`}
                          style={{ paddingLeft: 40, fontSize: 12 }}
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigate(x.route);
                          }}
                          href={x.route}
                        >
                          {x.label}
                        </a>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="sidebar-foot">
        <span className={`dot ${online ? 'on' : ''}`} />
        <span>{online ? '本地网关已连接' : '网关未连接'}</span>
      </div>
    </aside>
  );
};

export default Sidebar;
