export interface BudgetEvaluation {
  status: 'ok' | 'warning' | 'exceeded';
  pct: number;
}

export function evaluateBudget(spentUsd: number, budgetUsd: number): BudgetEvaluation {
  if (budgetUsd <= 0) {
    return { status: spentUsd > 0 ? 'exceeded' : 'ok', pct: spentUsd > 0 ? 100 : 0 };
  }
  const pct = Math.round((spentUsd / budgetUsd) * 100);
  if (spentUsd >= budgetUsd) {
    return { status: 'exceeded', pct };
  }
  if (pct >= 80) {
    return { status: 'warning', pct };
  }
  return { status: 'ok', pct };
}
