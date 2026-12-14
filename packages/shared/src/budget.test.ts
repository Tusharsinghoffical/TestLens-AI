import { describe, expect, it } from 'vitest';
import { evaluateBudget } from './budget';

describe('evaluateBudget', () => {
  it('returns ok below 80%, warning at 80-99%, and exceeded at >=100%', () => {
    expect(evaluateBudget(5, 25)).toEqual({ status: 'ok', pct: 20 });
    expect(evaluateBudget(20, 25)).toEqual({ status: 'warning', pct: 80 });
    expect(evaluateBudget(24.5, 25)).toEqual({ status: 'warning', pct: 98 });
    expect(evaluateBudget(25, 25)).toEqual({ status: 'exceeded', pct: 100 });
    expect(evaluateBudget(30, 25)).toEqual({ status: 'exceeded', pct: 120 });
  });

  it('handles zero budget', () => {
    expect(evaluateBudget(0, 0)).toEqual({ status: 'ok', pct: 0 });
    expect(evaluateBudget(0.01, 0)).toEqual({ status: 'exceeded', pct: 100 });
  });
});
