const {
  quoteLoan,
  buildSchedule,
  calculateAffordability,
  computeHealthScore,
  allocateRepayment,
  getPeriods,
} = require('../../services/financeCalculationService');

const baseInput = {
  verifiedRevenuePaise: 12000000,
  totalExpensePaise: 6000000,
  netIncomePaise: 6000000,
  hasExpenseData: true,
  expenseSource: 'Verified',
  monthlyRevenuePaise: [
    { month: '2026-01', revenuePaise: 1000000 },
    { month: '2026-02', revenuePaise: 1000000 },
    { month: '2026-03', revenuePaise: 1000000 },
    { month: '2026-04', revenuePaise: 1000000 },
    { month: '2026-05', revenuePaise: 1000000 },
    { month: '2026-06', revenuePaise: 1000000 },
    { month: '2026-07', revenuePaise: 1000000 },
    { month: '2026-08', revenuePaise: 1000000 },
    { month: '2026-09', revenuePaise: 1000000 },
    { month: '2026-10', revenuePaise: 1000000 },
    { month: '2026-11', revenuePaise: 1000000 },
    { month: '2026-12', revenuePaise: 1000000 },
  ],
  releasedSalesCount: 12,
  monthsActive: 12,
  deliveryCompletionRate: 90,
  repayment: { total: 0, onTime: 0, overdue: 0, defaults: 0 },
  annualRevenueGrowthPct: 10,
  profileCompletion: 90,
  identityVerified: true,
};

describe('finance loan calculations', () => {
  test('converts duration into repayment periods', () => {
    expect(getPeriods(12, 'Monthly').periods).toBe(12);
    expect(getPeriods(12, 'Quarterly').periods).toBe(4);
    expect(getPeriods(12, 'Seasonal').periods).toBe(2);
    expect(getPeriods(12, 'Harvest').periods).toBe(1);
    expect(getPeriods(10, 'Quarterly').periods).toBe(4);
  });

  test('computes disclosed flat and reducing-balance totals deterministically', () => {
    const flat = quoteLoan({
      principalPaise: 10000000,
      annualInterestRateBps: 1200,
      durationMonths: 12,
      repaymentFrequency: 'Monthly',
      interestMethod: 'Flat',
    });
    expect(flat.totalInterestPaise).toBe(1200000);
    expect(flat.totalRepaymentPaise).toBe(11200000);

    const reducing = quoteLoan({
      principalPaise: 10000000,
      annualInterestRateBps: 1200,
      durationMonths: 12,
      repaymentFrequency: 'Monthly',
      interestMethod: 'ReducingBalance',
    });
    expect(reducing.totalInterestPaise).toBe(650000);
    expect(reducing.totalRepaymentPaise).toBe(10650000);
  });

  test('builds a schedule whose principal and interest reconcile exactly', () => {
    const quote = quoteLoan({
      principalPaise: 10000001,
      annualInterestRateBps: 1850,
      durationMonths: 9,
      repaymentFrequency: 'Monthly',
      interestMethod: 'ReducingBalance',
    });
    const schedule = buildSchedule(quote, new Date('2026-01-15T00:00:00.000Z'));
    expect(schedule).toHaveLength(9);
    expect(schedule.reduce((sum, row) => sum + row.principalPaise, 0)).toBe(10000001);
    expect(schedule.reduce((sum, row) => sum + row.interestPaise, 0)).toBe(
      quote.totalInterestPaise
    );
    expect(schedule.every((row) => row.principalPaise >= 0 && row.interestPaise >= 0)).toBe(
      true
    );
    expect(schedule[schedule.length - 1].dueDate.getUTCMonth()).toBe(9);
  });

  test('calculates affordability from income, expenses, debt and DTI cap', () => {
    const result = calculateAffordability({
      monthlyIncomePaise: 5000000,
      monthlyExpensesPaise: 2000000,
      existingDebtPaise: 500000,
      annualInterestRateBps: 1200,
      durationMonths: 12,
      repaymentFrequency: 'Monthly',
      interestMethod: 'ReducingBalance',
    });
    expect(result.monthlyDebtToIncomeBps).toBe(1000);
    expect(result.monthlyRepaymentCapacityPaise).toBe(1500000);
    expect(result.maxAffordablePrincipalPaise).toBeGreaterThan(10000000);
    expect(result.maxAffordablePrincipalPaise).toBeLessThan(25000000);
  });
});

describe('financial health score', () => {
  test('produces an explainable score with all factor contributions', () => {
    const health = computeHealthScore(baseInput);
    expect(health.score).toBeGreaterThanOrEqual(80);
    expect(health.band).toBe('Excellent');
    expect(health.factors).toHaveLength(5);
    const effectiveWeight = health.factors.reduce(
      (sum, factor) => sum + factor.effectiveWeightBps,
      0
    );
    expect(effectiveWeight).toBe(10000);
    expect(health.factors.find((factor) => factor.key === 'revenueConsistency').weightBps).toBe(
      3000
    );
    expect(health.eligibility.status).toBe('Eligible');
  });

  test('does not penalize a new farmer solely for missing loan history', () => {
    const health = computeHealthScore({ ...baseInput, repayment: { total: 0 } });
    const repayment = health.factors.find(
      (factor) => factor.key === 'repaymentReliability'
    );
    expect(repayment.status).toBe('NoHistory');
    expect(repayment.normalizedScore).toBe(60);
    expect(health.score).not.toBeNull();
  });

  test('returns insufficient data instead of a misleading numeric score', () => {
    const health = computeHealthScore({
      ...baseInput,
      verifiedRevenuePaise: 0,
      monthlyRevenuePaise: [],
      releasedSalesCount: 0,
      netIncomePaise: 0,
    });
    expect(health.score).toBeNull();
    expect(health.band).toBe('InsufficientData');
    expect(health.eligibility.status).toBe('InsufficientData');
    expect(health.dataCoverage.missingInputs.length).toBeGreaterThan(0);
  });

  test('reweights available factors when expense data is unavailable', () => {
    const health = computeHealthScore({
      ...baseInput,
      hasExpenseData: false,
      totalExpensePaise: 0,
    });
    const profitability = health.factors.find(
      (factor) => factor.key === 'profitability'
    );
    expect(profitability.normalizedScore).toBeNull();
    const effectiveWeight = health.factors
      .filter((factor) => factor.normalizedScore !== null)
      .reduce((sum, factor) => sum + factor.effectiveWeightBps, 0);
    expect(effectiveWeight).toBe(10000);
    expect(health.dataCoverage.missingInputs).toContain('Verified or recorded expense data');
  });

  test('allocates repayment to interest first and enforces outstanding bounds', () => {
    const allocation = allocateRepayment({
      amountPaise: 100000,
      interestOutstandingPaise: 60000,
      principalOutstandingPaise: 500000,
    });
    expect(allocation.interestPaise).toBe(60000);
    expect(allocation.principalPaise).toBe(40000);
    expect(() =>
      allocateRepayment({
        amountPaise: 700000,
        interestOutstandingPaise: 60000,
        principalOutstandingPaise: 500000,
      })
    ).toThrow('exceeds');
  });
});
