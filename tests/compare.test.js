import { describe, it, expect } from 'vitest';
import { toggleCompareSelection, pruneSelection } from '../src/lib/compare.js';

describe('toggleCompareSelection', () => {
  it('adds up to 2 ids', () => {
    expect(toggleCompareSelection([], 'a')).toEqual(['a']);
    expect(toggleCompareSelection(['a'], 'b')).toEqual(['a', 'b']);
  });

  it('refuses a third add and leaves the contents unchanged', () => {
    expect(toggleCompareSelection(['a', 'b'], 'c')).toEqual(['a', 'b']);
  });

  it('toggles an id off', () => {
    expect(toggleCompareSelection(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('never mutates the input and always returns a new array', () => {
    const input = ['a', 'b'];
    const out = toggleCompareSelection(input, 'c');
    expect(out).not.toBe(input);
    toggleCompareSelection(input, 'a');
    expect(input).toEqual(['a', 'b']);
  });
});

describe('pruneSelection', () => {
  it('drops ids that are no longer in the resort list', () => {
    expect(pruneSelection(['a', 'x'], [{ id: 'a' }, { id: 'b' }])).toEqual(['a']);
    expect(pruneSelection(['a'], [])).toEqual([]);
  });
});
