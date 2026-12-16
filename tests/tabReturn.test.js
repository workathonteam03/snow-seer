// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { watchTabReturn } from '../src/lib/tabReturn.js';

const setVisibility = (value) => Object.defineProperty(document, 'visibilityState', { value, configurable: true });

const visibilityChange = () => document.dispatchEvent(new Event('visibilitychange'));

function pageShow(persisted) {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: persisted });
  window.dispatchEvent(event);
}

describe('watchTabReturn', () => {
  let stop;
  const watch = (visibility) => {
    setVisibility(visibility);
    const onReturn = vi.fn();
    stop = watchTabReturn({ onReturn });
    return onReturn;
  };
  afterEach(() => stop());

  it('visibilitychange to visible calls onReturn', () => {
    const onReturn = watch('visible');
    visibilityChange();
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('visibilitychange to hidden does not', () => {
    const onReturn = watch('hidden');
    visibilityChange();
    expect(onReturn).not.toHaveBeenCalled();
  });

  it('window focus while visible calls onReturn', () => {
    const onReturn = watch('visible');
    window.dispatchEvent(new Event('focus'));
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('window focus while hidden does not', () => {
    const onReturn = watch('hidden');
    window.dispatchEvent(new Event('focus'));
    expect(onReturn).not.toHaveBeenCalled();
  });

  it('pageshow from the back-forward cache calls onReturn', () => {
    const onReturn = watch('visible');
    pageShow(true);
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('a plain pageshow does not', () => {
    const onReturn = watch('visible');
    pageShow(false);
    expect(onReturn).not.toHaveBeenCalled();
  });

  it('stop removes every listener', () => {
    const onReturn = watch('visible');
    stop();
    visibilityChange();
    window.dispatchEvent(new Event('focus'));
    pageShow(true);
    expect(onReturn).not.toHaveBeenCalled();
  });
});
