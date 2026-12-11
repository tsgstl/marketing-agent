import { useEffect, useRef, useState } from 'react';
import api, { BASE, type TaskRecord } from '../services/api';

/** WebSocket 订阅任务进度，断线自动重连 */
export function useTasks() {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [stats, setStats] = useState<any>({});
  const [online, setOnline] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<number | null>(null);

  const refresh = async () => {
    try {
      const r = await api.tasks();
      setTasks(r.tasks);
      setStats(r.stats);
      setOnline(true);
    } catch {
      setOnline(false);
    }
  };

  useEffect(() => {
    let closed = false;

    const connect = () => {
      if (closed) return;
      const url = BASE.replace(/^http/, 'ws') + '/ws';
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => setOnline(true);

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'hello') {
            setTasks(msg.tasks || []);
            setStats(msg.stats || {});
          } else if (msg.type === 'task') {
            setTasks((prev) => {
              const idx = prev.findIndex((t) => t.id === msg.task.id);
              if (idx < 0) return [msg.task, ...prev];
              const next = [...prev];
              next[idx] = msg.task;
              return next;
            });
          }
        } catch {
          /* ignore */
        }
      };

      ws.onclose = () => {
        setOnline(false);
        if (!closed) {
          timerRef.current = window.setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => ws.close();
    };

    refresh();
    connect();

    const poll = window.setInterval(() => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) refresh();
    }, 6000);

    return () => {
      closed = true;
      window.clearInterval(poll);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      wsRef.current?.close();
    };
  }, []);

  return { tasks, stats, online, refresh };
}
