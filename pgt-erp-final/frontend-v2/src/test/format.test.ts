import { describe, expect, it } from 'vitest';
import { compact, initials, money, statusTone } from '../lib/format';

describe('format helpers', () => {
  it('formats money in PKR with grouped digits', () => {
    expect(money(1250000)).toBe('PKR 1,250,000');
    expect(money(undefined)).toBe('PKR 0');
  });

  it('compacts large numbers', () => {
    expect(compact(1500)).toBe('1.5K');
    expect(compact(2500000)).toBe('2.50M');
  });

  it('derives initials and status tones', () => {
    expect(initials('Ali Ghulam')).toBe('AG');
    expect(statusTone('Delivered')).toBe('success');
    expect(statusTone('In Transit')).toBe('info');
    expect(statusTone('Cancelled')).toBe('danger');
  });
});
