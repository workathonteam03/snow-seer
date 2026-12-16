// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderNotices } from '../src/ui/notices.js';

const LOADING = { resorts: false, weather: false };

describe('renderNotices', () => {
  it('keeps roles, texts, dismiss and retry with SVG icons', () => {
    const container = document.createElement('section');
    const handlers = { onDismiss: vi.fn(), onRetry: vi.fn() };
    renderNotices(
      container,
      { notices: [{ kind: 'warning', message: 'No ski resorts found within 400 km.' }, { kind: 'info', message: 'Location access unavailable.' }], weatherError: 'Weather down.', loading: LOADING },
      handlers,
    );
    const statuses = container.querySelectorAll('[role="status"]');
    expect(statuses).toHaveLength(2);
    expect(statuses[0].textContent).toContain('No ski resorts found within 400 km.');
    expect(statuses[0].querySelector('svg')).not.toBeNull();
    container.querySelectorAll('button[aria-label="Dismiss notice"]')[1].click();
    expect(handlers.onDismiss).toHaveBeenCalledWith(1);
    const alert = container.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('Weather down.');
    const retry = [...alert.querySelectorAll('button')].find((b) => b.textContent === 'Retry');
    retry.click();
    expect(handlers.onRetry).toHaveBeenCalled();
  });

  it('an error notice renders with the red tone and role=status', () => {
    const container = document.createElement('section');
    renderNotices(
      container,
      { notices: [{ kind: 'error', message: 'Could not load ski resorts.' }], weatherError: null, loading: LOADING },
      { onDismiss() {}, onRetry() {} },
    );
    const status = container.querySelector('[role="status"]');
    expect(status.textContent).toContain('Could not load ski resorts.');
    expect(status.className).toContain('bg-red-50');
    expect(status.className).toContain('text-red-900');
    // The octagon icon (path "M8 2h8…"), not the info icon.
    expect(status.querySelector('svg').innerHTML).toContain('M8 2h8l6 6v8l-6 6H8l-6-6V8z');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('Retry is disabled while loading', () => {
    const container = document.createElement('section');
    renderNotices(container, { notices: [], weatherError: 'x', loading: { resorts: false, weather: true } }, { onDismiss() {}, onRetry() {} });
    expect([...container.querySelectorAll('button')].find((b) => b.textContent === 'Retry').disabled).toBe(true);
  });
});
