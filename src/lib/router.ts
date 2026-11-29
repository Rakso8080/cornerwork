import { useCallback, useEffect, useState } from 'react';

export interface Location {
  name: string;
  param?: string;
}

function parseHash(): Location {
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (!raw) return { name: 'home' };
  const [name, param] = raw.split('/');
  return { name: name || 'home', param: param || undefined };
}

export function useRoute() {
  const [location, setLocation] = useState<Location>(() => parseHash());

  useEffect(() => {
    const onChange = () => {
      setLocation(parseHash());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((path: string) => {
    const next = path.replace(/^#?\/?/, '');
    if (parseHash().name === next.split('/')[0] && next.split('/')[1] === parseHash().param) {
      setLocation(parseHash());
      return;
    }
    window.location.hash = `#/${next}`;
  }, []);

  const back = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else window.location.hash = '#/home';
  }, []);

  return { location, navigate, back };
}
