// Moves between the flow's hash routes and reports every route change to onRoute.
// Push navigation goes through location.hash (the browser fires hashchange); replace
// navigation uses history.replaceState, which fires no hashchange, so it reports itself.
import { parseRoute } from './route.js';

// '', '#' and '#/' all mean the Search step; a hash given without '#' gets one.
function normalizeHash(hash) {
  const text = String(hash ?? '').replace(/^#/, '');
  return text === '' ? '#/' : `#${text}`;
}

export function createHashNavigator({ win = window, onRoute }) {
  const current = () => parseRoute(win.location.hash);

  function start() {
    win.addEventListener('hashchange', () => onRoute(current(), { initial: false }));
    onRoute(current(), { initial: true });
  }

  function go(hash, { replace = false } = {}) {
    const target = normalizeHash(hash);
    if (target === normalizeHash(win.location.hash)) return;
    if (replace) {
      win.history.replaceState(null, '', target);
      onRoute(parseRoute(target), { initial: false });
    } else {
      win.location.hash = target;
    }
  }

  return { go, current, start };
}
