// Reports the user coming back to the app: the tab shown again, the window focused, or the page
// restored from the back-forward cache. One return may report more than once, so `onReturn` must
// be idempotent.

export function watchTabReturn({ doc = document, win = window, onReturn }) {
  const report = () => {
    if (doc.visibilityState === 'visible') onReturn();
  };
  const restored = (event) => {
    if (event.persisted) report();
  };
  doc.addEventListener('visibilitychange', report);
  win.addEventListener('focus', report);
  win.addEventListener('pageshow', restored);

  return function stop() {
    doc.removeEventListener('visibilitychange', report);
    win.removeEventListener('focus', report);
    win.removeEventListener('pageshow', restored);
  };
}
