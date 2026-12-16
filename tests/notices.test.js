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
      { notices: [{ kind: 'warning', message: 'Using sample resorts.' }, { kind: 'info', message: 'Location access unavailable.' }], weatherError: 'Weather down.', loading: LOADING },
      handlers,
    );
    const statuses = container.querySelectorAll('[role="status"]');
    expect(statuses).toHaveLength(2);
    expect(statuses[0].textContent).toContain('Using sample resorts.');
    expect(statuses[0].querySelector('svg')).not.toBeNull();
    container.querySelectorAll('button[aria-label="Dismiss notice"]')[1].click();
    expect(handlers.onDismiss).toHaveBeenCalledWith(1);
    const alert = container.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('Weather down.');
    const retry = [...alert.querySelectorAll('button')].find((b) => b.textContent === 'Retry');
    retry.click();
    expect(handlers.onRetry).toHaveBeenCalled();
  });

  it('Retry is disabled while loading', () => {
    const container = document.createElement('section');
    renderNotices(container, { notices: [], weatherError: 'x', loading: { resorts: false, weather: true } }, { onDismiss() {}, onRetry() {} });
    expect([...container.querySelectorAll('button')].find((b) => b.textContent === 'Retry').disabled).toBe(true);
  });
});
