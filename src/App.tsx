import React from 'react';
import Sidebar from './components/Sidebar';
import AIPanel from './components/AIPanel';
import Workbench from './pages/Workbench';
import Knowledge from './pages/Knowledge';
import Plan from './pages/Plan';
import Content from './pages/Content';
import Video from './pages/Video';
import Settings from './pages/Settings';
import Mobile from './pages/Mobile';
import { useHashRoute } from './hooks/useHashRoute';
import { useTasks } from './hooks/useTasks';

const App: React.FC = () => {
  const { route, path, params, navigate } = useHashRoute();
  const { tasks, stats, online, refresh } = useTasks();

  const render = () => {
    if (path.startsWith('/knowledge')) return <Knowledge params={params} />;
    if (path.startsWith('/plan')) return <Plan params={params} onNavigate={navigate} />;
    if (path.startsWith('/content')) return <Content params={params} tasks={tasks} />;
    if (path.startsWith('/video')) return <Video params={params} />;
    if (path.startsWith('/settings')) return <Settings params={params} />;
    if (path.startsWith('/mobile')) return <Mobile params={params} tasks={tasks} />;
    return (
      <Workbench
        stats={stats}
        tasks={tasks}
        onNavigate={navigate}
        onRefresh={refresh}
      />
    );
  };

  return (
    <div className="shell">
      <Sidebar route={route} online={online} onNavigate={navigate} />
      <main className="main">
        {render()}
      </main>
      <AIPanel
        onAction={(intent) => {
          if (intent === 'create_plan' || intent === 'enqueue_plan') navigate('/plan');
          if (intent === 'generate') navigate('/content');
          refresh();
        }}
      />
    </div>
  );
};

export default App;
