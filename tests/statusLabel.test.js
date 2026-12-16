import { describe, it, expect } from 'vitest';
import { statusLabel, STATUS_LABEL } from '../src/lib/statusLabel.js';

describe('statusLabel', () => {
  it('shows MAYBE for the CAUTION code', () => {
    expect(statusLabel('CAUTION')).toBe('MAYBE');
  });
  it('leaves other statuses unchanged', () => {
    expect(statusLabel('GO')).toBe('GO');
    expect(statusLabel('NO-GO')).toBe('NO-GO');
    expect(statusLabel('UNKNOWN')).toBe('UNKNOWN');
  });
  it('falls back to UNKNOWN for null/undefined', () => {
    expect(statusLabel(null)).toBe('UNKNOWN');
    expect(statusLabel(undefined)).toBe('UNKNOWN');
  });
  it('exports a frozen map', () => {
    expect(Object.isFrozen(STATUS_LABEL)).toBe(true);
    expect(STATUS_LABEL.CAUTION).toBe('MAYBE');
  });
});
