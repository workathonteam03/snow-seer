const INTERACTIVE = 'a, input, label, button, select, textarea, summary';

/**
 * Click handler that makes a whole row or tile open `href` (a hash route).
 * Clicks on interactive descendants keep their own behaviour, and a click that ends a text selection is ignored.
 * The name link stays the keyboard and screen-reader target, so this adds no tab stop or role.
 */
export function rowNavigate(href) {
  return (event) => {
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    if (window.getSelection?.()?.toString()) return;
    window.location.hash = href;
  };
}
