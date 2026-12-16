import { describe, it, expect } from 'vitest';
import {
  toISODate,
  todayISO,
  addDaysISO,
  formatDayLabel,
  dayChoice,
  heroTitle,
  rollToToday,
} from '../src/lib/dates.js';

describe('dates', () => {
  it('todayISO uses the local calendar date shortly after midnight (no UTC shift on UTC+ machines)', () => {
    expect(todayISO(new Date(2026, 11, 15, 0, 30))).toBe('2026-12-15');
  });

  it('todayISO uses the local calendar date late in the evening (no UTC shift on UTC- machines)', () => {
    expect(todayISO(new Date(2026, 11, 15, 23, 30))).toBe('2026-12-15');
  });

  it('toISODate pads month and day', () => {
    expect(toISODate(new Date(2027, 0, 5, 12))).toBe('2027-01-05');
  });

  it('addDaysISO crosses month and year boundaries', () => {
    expect(addDaysISO('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDaysISO('2026-12-29', 6)).toBe('2027-01-04');
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysISO('2026-12-15', 0)).toBe('2026-12-15');
  });

  it('formatDayLabel gives weekday, day and short month', () => {
    expect(formatDayLabel('2026-12-17')).toBe('Thu 17 Dec');
    expect(formatDayLabel('2027-01-04')).toBe('Mon 4 Jan');
  });
});

describe('dayChoice', () => {
  it('today / tomorrow / other', () => {
    expect(dayChoice('2026-12-15', '2026-12-15')).toBe('today');
    expect(dayChoice('2026-12-16', '2026-12-15')).toBe('tomorrow');
    expect(dayChoice('2026-12-17', '2026-12-15')).toBe('other');
    expect(dayChoice('2026-12-14', '2026-12-15')).toBe('other');
  });

  it('tomorrow across a month boundary', () => {
    expect(dayChoice('2027-01-01', '2026-12-31')).toBe('tomorrow');
  });
});

describe('heroTitle', () => {
  it('three cases (month boundary)', () => {
    expect(heroTitle('2026-12-31', '2026-12-31')).toBe('Is today a ski day?');
    expect(heroTitle('2027-01-01', '2026-12-31')).toBe('Is tomorrow a ski day?');
    expect(heroTitle('2027-01-04', '2026-12-31')).toBe('Is Mon 4 Jan a ski day?');
  });
});

describe('rollToToday', () => {
  it('a past date becomes today', () => {
    expect(rollToToday('2026-12-15', '2026-12-16')).toBe('2026-12-16');
  });

  it('today stays', () => {
    expect(rollToToday('2026-12-16', '2026-12-16')).toBe('2026-12-16');
  });

  it('tomorrow stays', () => {
    expect(rollToToday('2026-12-17', '2026-12-16')).toBe('2026-12-17');
  });

  it('null becomes today', () => {
    expect(rollToToday(null, '2026-12-16')).toBe('2026-12-16');
  });

  it('across a year boundary', () => {
    expect(rollToToday('2026-12-31', '2027-01-01')).toBe('2027-01-01');
  });
});
