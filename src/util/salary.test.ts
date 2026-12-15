import { describe, it, expect } from 'vitest';
import { detectSalaryPeriod, parseMoneyRange } from './salary';

describe('parseMoneyRange', () => {
  describe('regression cases (the confirmed bug)', () => {
    it('ignores a leading year and keeps the currency-anchored range', () => {
      // Bug: harvested 2024 as min. Year is not currency-anchored, so it is dropped.
      expect(parseMoneyRange('Posted 2024 $80k-$100k')).toEqual({
        min: 80_000,
        max: 100_000,
        currency: 'USD',
      });
    });

    it('ignores a #-tagged id and collapses a single figure to min === max', () => {
      // Bug: harvested 4521 as max. "#4521" is an id, not pay.
      expect(parseMoneyRange('Up to $120k (req #4521)')).toEqual({
        min: 120_000,
        max: 120_000,
        currency: 'USD',
      });
    });

    it('ignores a 401k mention that is not adjacent to a currency', () => {
      // Bug: harvested 401k (=> 401000) as max. It is neither anchored nor range-linked.
      expect(parseMoneyRange('$90k base, 401k match')).toEqual({
        min: 90_000,
        max: 90_000,
        currency: 'USD',
      });
    });

    it('orders a reversed range low→high', () => {
      // Bug: emitted min 100000 / max 80000.
      expect(parseMoneyRange('$100k - $80k')).toEqual({
        min: 80_000,
        max: 100_000,
        currency: 'USD',
      });
    });
  });

  describe('happy paths', () => {
    it('parses "$80k - $100k"', () => {
      expect(parseMoneyRange('$80k - $100k')).toEqual({
        min: 80_000,
        max: 100_000,
        currency: 'USD',
      });
    });

    it('parses the Ashby summary "€76K – €185K • Offers Equity"', () => {
      expect(parseMoneyRange('€76K – €185K • Offers Equity')).toEqual({
        min: 76_000,
        max: 185_000,
        currency: 'EUR',
      });
    });

    it('parses a written-out ISO code with thousands separators "USD 90,000 - 120,000"', () => {
      // Second figure carries no currency of its own but is range-linked to the first.
      expect(parseMoneyRange('USD 90,000 - 120,000')).toEqual({
        min: 90_000,
        max: 120_000,
        currency: 'USD',
      });
    });

    it('parses a single-symbol comma range "$80,000-100,000"', () => {
      expect(parseMoneyRange('$80,000-100,000')).toEqual({
        min: 80_000,
        max: 100_000,
        currency: 'USD',
      });
    });

    it('parses a single value as min === max', () => {
      expect(parseMoneyRange('$95k')).toEqual({
        min: 95_000,
        max: 95_000,
        currency: 'USD',
      });
    });
  });

  describe('conservative "no currency ⇒ no numbers" contract', () => {
    it('returns all-null when no currency is present, even with numbers', () => {
      expect(parseMoneyRange('80k - 100k')).toEqual({
        min: null,
        max: null,
        currency: null,
      });
    });

    it('returns all-null for non-numeric free text', () => {
      expect(parseMoneyRange('Competitive salary, DOE')).toEqual({
        min: null,
        max: null,
        currency: null,
      });
    });
  });

  describe('empty / nullish input', () => {
    it.each([
      ['empty string', ''],
      ['whitespace only', '   '],
      ['null', null],
      ['undefined', undefined],
    ])('returns all-null for %s', (_label, input) => {
      expect(parseMoneyRange(input)).toEqual({ min: null, max: null, currency: null });
    });
  });

  describe('noise exclusions', () => {
    it('excludes a bare year, keeping the anchored figure', () => {
      expect(parseMoneyRange('2024 compensation: $85k')).toEqual({
        min: 85_000,
        max: 85_000,
        currency: 'USD',
      });
    });

    it('excludes a percentage figure', () => {
      expect(parseMoneyRange('$100k base + 15% bonus')).toEqual({
        min: 100_000,
        max: 100_000,
        currency: 'USD',
      });
    });

    it('excludes an "id"/"ref" tagged number', () => {
      expect(parseMoneyRange('£70k (ref 9912)')).toEqual({
        min: 70_000,
        max: 70_000,
        currency: 'GBP',
      });
    });

    it('drops out-of-bounds magnitudes instead of persisting garbage', () => {
      // "$5" (=> 5) is below the annual floor; only the in-bounds figure survives.
      expect(parseMoneyRange('$5 coffee, salary $90k')).toEqual({
        min: 90_000,
        max: 90_000,
        currency: 'USD',
      });
    });

    it('returns all-null when the only figure is out of bounds', () => {
      expect(parseMoneyRange('$5 tip')).toEqual({ min: null, max: null, currency: null });
    });
  });
});

describe('detectSalaryPeriod', () => {
  it.each([
    ['$25/hr', 'hour'],
    ['$25/hour', 'hour'],
    ['$25 per hour', 'hour'],
    ['hourly rate', 'hour'],
    ['$800/day', 'day'],
    ['paid daily', 'day'],
    ['$2k/week', 'week'],
    ['paid weekly', 'week'],
    ['$4,000/mo', 'month'],
    ['$4,000/month', 'month'],
    ['$4,000 per month', 'month'],
    ['paid monthly', 'month'],
    ['$120k/yr', 'year'],
    ['$120k/year', 'year'],
    ['$120k per year', 'year'],
    ['$120k per annum', 'year'],
    ['$120k annually', 'year'],
    ['$120k annual salary', 'year'],
    ['$120k p.a.', 'year'],
  ])('reads %j as %s', (input, expected) => {
    expect(detectSalaryPeriod(input)).toBe(expected);
  });

  it.each([
    ['no period word', '$80k - $100k'],
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
  ])('returns null for %s', (_label, input) => {
    expect(detectSalaryPeriod(input)).toBeNull();
  });
});
