import { h } from './dom.js';
import { icon } from './icons.js';
import { openSkiMapUrl } from '../lib/openSkiMap.js';

const CLASSES = {
  icon: 'inline-flex items-center rounded p-1 text-sky-700 hover:bg-sky-50 hover:text-sky-800',
  text: 'inline-flex items-center gap-1 text-sm font-medium text-white underline underline-offset-2 hover:text-ice-100',
};

/** External link to the resort on openskimap.org, or null when no URL can be built. Never put it inside a button. */
export function openSkiMapLink(resort, { variant = 'icon', className } = {}) {
  const url = openSkiMapUrl(resort);
  if (!url) return null;
  return h(
    'a',
    {
      href: url,
      target: '_blank',
      rel: 'noopener noreferrer',
      'aria-label': `View ${resort.name} on OpenSkiMap (opens in a new tab)`,
      title: 'View on OpenSkiMap',
      'data-testid': 'openskimap-link',
      dataset: { linkKind: url.includes('?obj=') ? 'area' : 'map' },
      className: className ?? CLASSES[variant] ?? CLASSES.icon,
    },
    icon('externalLink', { className: 'h-4 w-4' }),
    variant === 'text' ? 'View on OpenSkiMap' : null,
  );
}
