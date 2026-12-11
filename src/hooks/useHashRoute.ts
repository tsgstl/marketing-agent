import { useEffect, useState } from 'react';

/** 极简 hash 路由：返回当前 route 与跳转函数 */
export function useHashRoute() {
  const [route, setRoute] = useState(() => {
    const h = window.location.hash.replace(/^#/, '');
    return h || '/workbench';
  });

  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace(/^#/, '');
      setRoute(h || '/workbench');
    };
    window.addEventListener('hashchange', onHash);
    if (!window.location.hash) window.location.hash = '/workbench';
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (next: string) => {
    window.location.hash = next;
  };

  const [path, query = ''] = route.split('?');
  const params = new URLSearchParams(query);

  return { route, path, params, navigate };
}
