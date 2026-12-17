import { h } from './dom.js';
import { icon } from './icons.js';
import { noticePlacement, noticeRole } from '../lib/notices.js';

// Inline banners (persistent notices): the .notice box, tinted per kind.
const KIND = {
  warning: { classes: 'notice notice--warning', icon: 'alertTriangle' },
  info: { classes: 'notice notice--info', icon: 'info' },
  success: { classes: 'notice notice--success', icon: 'checkCircle' },
  error: { classes: 'notice notice--error', icon: 'alertOctagon' },
};

// Toasts: white cards with a coloured left edge and icon.
const TOAST_KIND = {
  warning: { edge: 'toast--warning', tone: 'text-maybe-ink' },
  info: { edge: 'toast--info', tone: 'text-accent-ink' },
  success: { edge: 'toast--success', tone: 'text-go-ink' },
  error: { edge: 'toast--error', tone: 'text-nogo-ink' },
};

const BANNER = 'justify-between';
const TOAST = 'toast pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 text-sm';

const kindOf = (n) => (KIND[n.kind] ? n.kind : 'info');

/**
 * Put `nodes` into `container` in order, reusing nodes already there. Nodes that stay in place are
 * never detached, so hover and focus survive re-renders.
 */
function reconcile(container, nodes) {
  const keep = new Set(nodes);
  for (const child of [...container.children]) if (!keep.has(child)) child.remove();
  nodes.forEach((node, i) => {
    const at = container.children[i] ?? null;
    if (at !== node) container.insertBefore(node, at);
  });
}

/** One notice node: icon + message + dismiss button. `paint` sets the kind-dependent classes and icon. */
function noticeNode(n, getHandlers, { classesFor, toneFor }) {
  const iconSlot = h('span', { className: 'mt-0.5 shrink-0' });
  const text = h('span', { 'data-notice-message': '' });
  const node = h(
    'div',
    { 'data-notice-id': n.id },
    h('span', { className: 'flex items-start gap-2' }, iconSlot, text),
    h(
      'button',
      {
        type: 'button',
        className: 'btn-icon shrink-0',
        'aria-label': 'Dismiss notice',
        onClick: () => getHandlers().onDismiss(n.id),
      },
      icon('x', { className: 'h-4 w-4' }),
    ),
  );
  node.paint = (next) => {
    const kind = kindOf(next);
    node.className = classesFor(kind);
    node.setAttribute('role', noticeRole(next));
    if (iconSlot.dataset.kind !== kind) {
      iconSlot.dataset.kind = kind;
      iconSlot.className = `mt-0.5 shrink-0 ${toneFor(kind)}`;
      iconSlot.replaceChildren(icon(KIND[kind].icon, { className: 'h-4 w-4' }));
    }
    if (text.textContent !== next.message) text.textContent = next.message;
  };
  node.paint(n);
  return node;
}

function existingById(container) {
  const map = new Map();
  for (const el of container.querySelectorAll(':scope > [data-notice-id]')) map.set(el.dataset.noticeId, el);
  return map;
}

// Latest handlers per container: nodes are reused across renders, so their listeners read this.
const handlerRefs = new WeakMap();

/**
 * Persistent notices (errors, system warnings) plus the weather error with Retry, keyed by notice id.
 * `handlers`: onDismiss(id), onRetry().
 */
export function renderNotices(container, state, handlers) {
  handlerRefs.set(container, handlers);
  const getHandlers = () => handlerRefs.get(container);
  const existing = existingById(container);
  const nodes = state.notices
    .filter((n) => noticePlacement(n) === 'inline')
    .map((n) => {
      let node = existing.get(n.id);
      if (!node)
        node = noticeNode(n, getHandlers, { classesFor: (k) => `${BANNER} ${KIND[k].classes}`, toneFor: () => '' });
      else node.paint(n);
      return node;
    });

  if (state.weatherError) {
    let node = container.querySelector(':scope > [data-weather-error]');
    if (!node) {
      const text = h('span', { 'data-weather-message': '' });
      node = h(
        'div',
        { className: `${BANNER} items-center ${KIND.error.classes}`, role: 'alert', 'data-weather-error': '' },
        h(
          'span',
          { className: 'flex items-start gap-2' },
          h('span', { className: 'mt-0.5 shrink-0' }, icon(KIND.error.icon, { className: 'h-4 w-4' })),
          text,
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn--danger shrink-0 text-sm',
            'data-retry': '',
            onClick: () => getHandlers().onRetry(),
          },
          'Retry',
        ),
      );
    }
    node.querySelector('[data-weather-message]').textContent = state.weatherError;
    node.querySelector('[data-retry]').disabled = Boolean(state.loading.resorts || state.loading.weather);
    nodes.push(node);
  }
  reconcile(container, nodes);
}

/** Restart the pulse animation: remove the class, force a reflow, add it back. */
function pulse(node) {
  node.classList.remove('notice-pulse');
  void node.offsetWidth;
  node.classList.add('notice-pulse');
}

/**
 * Notices that close by themselves, in the fixed toast region, keyed by notice id.
 * `handlers`: onDismiss(id), onPause(id, reason), onResume(id, reason).
 */
export function renderToasts(container, notices, handlers) {
  handlerRefs.set(container, handlers);
  const getHandlers = () => handlerRefs.get(container);
  const existing = existingById(container);
  const nodes = notices
    .filter((n) => noticePlacement(n) === 'toast')
    .map((n) => {
      let node = existing.get(n.id);
      if (!node) {
        node = noticeNode(n, getHandlers, {
          classesFor: (k) => `${TOAST} ${TOAST_KIND[k].edge}`,
          toneFor: (k) => TOAST_KIND[k].tone,
        });
        node.dataset.pulse = String(n.pulse);
        const id = n.id;
        node.addEventListener('mouseenter', () => getHandlers().onPause(id, 'hover'));
        node.addEventListener('mouseleave', () => getHandlers().onResume(id, 'hover'));
        node.addEventListener('focusin', () => getHandlers().onPause(id, 'focus'));
        node.addEventListener('focusout', (e) => {
          if (!node.contains(e.relatedTarget)) getHandlers().onResume(id, 'focus');
        });
        return node;
      }
      const hadPulse = node.classList.contains('notice-pulse');
      node.paint(n);
      if (hadPulse) node.classList.add('notice-pulse');
      if (node.dataset.pulse !== String(n.pulse)) {
        node.dataset.pulse = String(n.pulse);
        pulse(node);
      }
      return node;
    });
  reconcile(container, nodes);
}
