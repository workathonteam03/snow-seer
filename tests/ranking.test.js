import { describe, it, expect } from 'vitest';
import { STATUS_ORDER, compareRows, rankRows, pickSelection } from '../src/lib/ranking.js';

const row = (id, status, score, distanceKm = 10, name = id, rawScore) => ({
  resort: { id, name, distanceKm },
  decision: { status },
  score,
  ...(rawScore === undefined ? {} : { rawScore }),
});
const ids = (rows) => rows.map((r) => r.resort.id);

describe('rankRows', () => {
  it('status order GO, CAUTION, NO-GO, UNKNOWN', () => {
    const rows = [
      row('u', 'UNKNOWN', null, 1),
      row('n', 'NO-GO', 39, 1),
      row('c', 'CAUTION', 40, 1),
      row('g', 'GO', 70, 99),
    ];
    expect(ids(rankRows(rows))).toEqual(['g', 'c', 'n', 'u']);
    expect(STATUS_ORDER).toEqual({ GO: 0, CAUTION: 1, 'NO-GO': 2, UNKNOWN: 3 });
  });

  it('an unknown status sorts like UNKNOWN', () => {
    expect(ids(rankRows([row('x', 'WEIRD', null, 1), row('n', 'NO-GO', 5, 50)]))).toEqual(['n', 'x']);
  });

  it('same status → higher score first', () => {
    expect(ids(rankRows([row('a', 'GO', 75, 1), row('b', 'GO', 90, 30)]))).toEqual(['b', 'a']);
  });

  it('same status → higher rawScore first even when displayed scores tie', () => {
    const rows = [row('low', 'CAUTION', 74, 1, 'low', 76), row('high', 'CAUTION', 74, 50, 'high', 90)];
    expect(ids(rankRows(rows))).toEqual(['high', 'low']);
  });

  it('rawScore missing → falls back to score', () => {
    expect(ids(rankRows([row('a', 'GO', 75, 1), row('b', 'GO', 90, 30)]))).toEqual(['b', 'a']);
    expect(ids(rankRows([row('a', 'GO', 75, 1, 'a', null), row('b', 'GO', 90, 30, 'b', null)]))).toEqual(['b', 'a']);
  });

  it('same status and score → nearer first, non-finite distance last', () => {
    const rows = [row('far', 'GO', 80, 20), row('none', 'GO', 80, NaN), row('near', 'GO', 80, 3)];
    expect(ids(rankRows(rows))).toEqual(['near', 'far', 'none']);
  });

  it('null score sorts after numbers', () => {
    expect(ids(rankRows([row('n', 'CAUTION', null, 1), row('s', 'CAUTION', 41, 40)]))).toEqual(['s', 'n']);
  });

  it('weather failure: all UNKNOWN rows sort by distance', () => {
    expect(ids(rankRows([row('b', 'UNKNOWN', null, 9), row('a', 'UNKNOWN', null, 2)]))).toEqual(['a', 'b']);
  });

  it('name tie-break is deterministic', () => {
    const a = row('1', 'GO', 80, 5, 'Zirbe');
    const b = row('2', 'GO', 80, 5, 'Axam');
    expect(ids(rankRows([a, b]))).toEqual(['2', '1']);
    expect(ids(rankRows([b, a]))).toEqual(['2', '1']);
    expect(compareRows(a, a)).toBe(0);
  });

  it('does not mutate input', () => {
    const rows = [row('c', 'CAUTION', 50), row('g', 'GO', 90)];
    const before = [...rows];
    const out = rankRows(rows);
    expect(rows).toEqual(before);
    expect(out).not.toBe(rows);
  });
});

describe('pickSelection', () => {
  const rows = [row('top', 'GO', 90), row('second', 'CAUTION', 50)];
  it('pickSelection keeps an existing id', () => {
    expect(pickSelection(rows, 'second')).toBe('second');
  });
  it('pickSelection falls back to first row', () => {
    expect(pickSelection(rows, null)).toBe('top');
    expect(pickSelection(rows, 'gone')).toBe('top');
  });
  it('pickSelection on empty rows → null', () => {
    expect(pickSelection([], null)).toBeNull();
    expect(pickSelection(undefined, 'x')).toBeNull();
  });
});
