// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderNotices, renderToasts } from '../src/ui/notices.js';

const LOADING = { resorts: false, weather: false };
const notice = (over) => ({
  id: 'n1',
  key: 'k1',
  kind: 'info',
  message: 'm',
  scope: 'app',
  origin: 'system',
  seq: 1,
  pulse: 0,
  ...over,
});

describe('renderNotices (inline, persistent only)', () => {
  it('dismiss passes the notice id; weatherError keeps Retry', () => {
    const container = document.createElement('section');
    const handlers = { onDismiss: vi.fn(), onRetry: vi.fn() };
    renderNotices(
      container,
      {
        notices: [
          notice({ id: 'n7', kind: 'warning', message: 'No ski resorts found within 400 km.' }),
          notice({ id: 'n9', kind: 'error', message: 'Could not load.' }),
        ],
        weatherError: 'Weather down.',
        loading: LOADING,
      },
      handlers,
    );
    const status = container.querySelector('[role="status"]');
    expect(status.textContent).toContain('No ski resorts found within 400 km.');
    expect(status.querySelector('svg')).not.toBeNull();
    container.querySelectorAll('button[aria-label="Dismiss notice"]')[1].click();
    expect(handlers.onDismiss).toHaveBeenCalledWith('n9');
    const alerts = container.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(2);
    expect(alerts[1].textContent).toContain('Weather down.');
    [...alerts[1].querySelectorAll('button')].find((b) => b.textContent === 'Retry').click();
    expect(handlers.onRetry).toHaveBeenCalled();
  });

  it('an error notice renders with the red tone and role=alert', () => {
    const container = document.createElement('section');
    renderNotices(
      container,
      {
        notices: [notice({ kind: 'error', message: 'Could not load ski resorts.' })],
        weatherError: null,
        loading: LOADING,
      },
      { onDismiss() {}, onRetry() {} },
    );
    const alert = container.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('Could not load ski resorts.');
    expect(alert.classList.contains('notice')).toBe(true);
    expect(alert.classList.contains('notice--error')).toBe(true);
    // The octagon icon (path "M8 2h8…"), not the info icon.
    expect(alert.querySelector('svg').innerHTML).toContain('M8 2h8l6 6v8l-6 6H8l-6-6V8z');
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('a system warning renders inline; info, success and user warnings do not', () => {
    const container = document.createElement('section');
    renderNotices(
      container,
      {
        notices: [
          notice({ id: 'a', kind: 'info', message: 'info' }),
          notice({ id: 'b', kind: 'success', message: 'ok' }),
          notice({ id: 'c', kind: 'warning', origin: 'user', message: 'user warning' }),
          notice({ id: 'd', kind: 'warning', origin: 'system', message: 'system warning' }),
        ],
        weatherError: null,
        loading: LOADING,
      },
      { onDismiss() {}, onRetry() {} },
    );
    expect([...container.querySelectorAll('[data-notice-id]')].map((el) => el.dataset.noticeId)).toEqual(['d']);
  });

  it('re-rendering keeps the same nodes, so focus on the dismiss button survives', () => {
    const container = document.createElement('section');
    document.body.append(container);
    const state = { notices: [notice({ id: 'e', kind: 'error', message: 'x' })], weatherError: null, loading: LOADING };
    renderNotices(container, state, { onDismiss() {}, onRetry() {} });
    const node = container.querySelector('[data-notice-id="e"]');
    node.querySelector('button').focus();
    renderNotices(
      container,
      { ...state, notices: [notice({ id: 'e', kind: 'error', message: 'y' })] },
      { onDismiss() {}, onRetry() {} },
    );
    expect(container.querySelector('[data-notice-id="e"]')).toBe(node);
    expect(node.textContent).toContain('y');
    expect(document.activeElement).toBe(node.querySelector('button'));
    container.remove();
  });

  it('Retry is disabled while loading', () => {
    const container = document.createElement('section');
    renderNotices(
      container,
      { notices: [], weatherError: 'x', loading: { resorts: false, weather: true } },
      { onDismiss() {}, onRetry() {} },
    );
    expect([...container.querySelectorAll('button')].find((b) => b.textContent === 'Retry').disabled).toBe(true);
  });
});

describe('renderToasts', () => {
  const handlers = () => ({ onDismiss: vi.fn(), onPause: vi.fn(), onResume: vi.fn() });

  it('renders only toasts in list order (new ones are appended at the bottom; a re-add keeps its place), role=status', () => {
    const container = document.createElement('div');
    const h = handlers();
    // "a" was re-added (higher seq) but keeps its position in the list.
    renderToasts(
      container,
      [notice({ id: 'a', seq: 5, message: 'older, re-added' }), notice({ id: 'e', kind: 'error', message: 'err' })],
      h,
    );
    renderToasts(
      container,
      [
        notice({ id: 'a', seq: 5, message: 'older, re-added' }),
        notice({ id: 'e', kind: 'error', message: 'err' }),
        notice({ id: 'b', seq: 6, message: 'new' }),
      ],
      h,
    );
    const nodes = [...container.querySelectorAll('[data-notice-id]')];
    expect(nodes.map((el) => el.dataset.noticeId)).toEqual(['a', 'b']);
    expect(nodes.every((el) => el.getAttribute('role') === 'status')).toBe(true);
    expect(nodes.every((el) => el.classList.contains('pointer-events-auto'))).toBe(true);
  });

  it('a user warning toast has a dismiss button that calls onDismiss(id)', () => {
    const container = document.createElement('div');
    const h = handlers();
    renderToasts(
      container,
      [notice({ id: 'w', kind: 'warning', origin: 'user', message: 'Took too long, try again' })],
      h,
    );
    const button = container.querySelector('button[aria-label="Dismiss notice"]');
    button.click();
    expect(h.onDismiss).toHaveBeenCalledWith('w');
  });

  it('re-rendering with the same id reuses the node and keeps focus', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const h = handlers();
    renderToasts(container, [notice({ id: 'x', message: 'one' })], h);
    const node = container.querySelector('[data-notice-id="x"]');
    node.querySelector('button').focus();
    renderToasts(container, [notice({ id: 'x', message: 'two' })], h);
    expect(container.querySelector('[data-notice-id="x"]')).toBe(node);
    expect(node.textContent).toContain('two');
    expect(document.activeElement).toBe(node.querySelector('button'));
    container.remove();
  });

  it('a new notice has no pulse; a bumped pulse adds notice-pulse; an unchanged pulse does not re-add it', () => {
    const container = document.createElement('div');
    const h = handlers();
    renderToasts(container, [notice({ id: 'x', pulse: 0 })], h);
    const node = container.querySelector('[data-notice-id="x"]');
    expect(node.classList.contains('notice-pulse')).toBe(false);
    renderToasts(container, [notice({ id: 'x', pulse: 1 })], h);
    expect(node.classList.contains('notice-pulse')).toBe(true);
    node.classList.remove('notice-pulse');
    renderToasts(container, [notice({ id: 'x', pulse: 1 })], h);
    expect(node.classList.contains('notice-pulse')).toBe(false);
  });

  it('hover calls onPause/onResume with hover', () => {
    const container = document.createElement('div');
    const h = handlers();
    renderToasts(container, [notice({ id: 'x' })], h);
    const node = container.querySelector('[data-notice-id="x"]');
    node.dispatchEvent(new MouseEvent('mouseenter'));
    expect(h.onPause).toHaveBeenCalledWith('x', 'hover');
    node.dispatchEvent(new MouseEvent('mouseleave'));
    expect(h.onResume).toHaveBeenCalledWith('x', 'hover');
  });

  it('focusin pauses; focusout to outside resumes; focusout to a child does not', () => {
    const container = document.createElement('div');
    const h = handlers();
    renderToasts(container, [notice({ id: 'x' })], h);
    const node = container.querySelector('[data-notice-id="x"]');
    const button = node.querySelector('button');
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(h.onPause).toHaveBeenCalledWith('x', 'focus');
    node.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: button }));
    expect(h.onResume).not.toHaveBeenCalled();
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    expect(h.onResume).toHaveBeenCalledWith('x', 'focus');
  });

  it('a removed id removes its node', () => {
    const container = document.createElement('div');
    const h = handlers();
    renderToasts(container, [notice({ id: 'x' }), notice({ id: 'y', seq: 2 })], h);
    renderToasts(container, [notice({ id: 'y', seq: 2 })], h);
    expect([...container.querySelectorAll('[data-notice-id]')].map((el) => el.dataset.noticeId)).toEqual(['y']);
  });

  it('a success toast uses the go tone and its green edge', () => {
    const container = document.createElement('div');
    renderToasts(container, [notice({ id: 's', kind: 'success', message: 'Done' })], handlers());
    const node = container.querySelector('[data-notice-id="s"]');
    expect(node.classList.contains('toast')).toBe(true);
    expect(node.classList.contains('toast--success')).toBe(true);
    expect(node.innerHTML).toContain('text-go-ink');
  });
});
