import { useCallback, useEffect, useState } from 'react';

export interface Route {
  name: 'home' | 'relics' | 'unit';
  unitId?: string;
  tab?: 'tags' | 'all';
  tag?: string;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '');
  if (!raw) return { name: 'home' };
  const [pathPart, queryPart = ''] = raw.split('?');
  const params = new URLSearchParams(queryPart);
  if (pathPart === 'relics') return { name: 'relics' };
  if (pathPart.startsWith('unit/')) {
    let unitId = pathPart.slice('unit/'.length);
    try {
      unitId = decodeURIComponent(unitId);
    } catch {
      /* keep raw */
    }
    const tab = params.get('tab') === 'all' ? 'all' : 'tags';
    return { name: 'unit', unitId, tab };
  }
  const tag = params.get('tag') || undefined;
  return { name: 'home', tag };
}

export function useHashRoute(): [Route, (hash: string, opts?: { replace?: boolean }) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((hash: string, opts?: { replace?: boolean }) => {
    const target = hash.startsWith('#') ? hash : `#${hash}`;
    if (window.location.hash === target) {
      setRoute(parseHash(target));
      return;
    }
    if (opts?.replace) {
      const url = `${window.location.pathname}${window.location.search}${target}`;
      window.history.replaceState(null, '', url);
      setRoute(parseHash(target));
    } else {
      window.location.hash = target;
    }
  }, []);

  return [route, navigate];
}
