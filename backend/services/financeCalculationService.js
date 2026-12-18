const PERIODS_PER_YEAR = {
  Monthly: 12,
  Quarterly: 4,
  Seasonal: 2,
  Harvest: 1,
};

const INTEREST_METHODS = ['Flat', 'ReducingBalance'];

const HEALTH_WEIGHTS = {
  revenueConsistency: 3000,
  profitability: 2500,
  repaymentReliability: 2000,
  deliveryPerformance: 1500,
  cropSaleHistory: 1000,
};

const HEALTH_FACTOR_LABELS = {
  revenueConsistency: 'Revenue consistency',
  profitability: 'Profitability',
  repaymentReliability: 'Repayment reliability',
  deliveryPerformance: 'Delivery performance',
  cropSaleHistory: 'Crop-sale history',
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const toInteger = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) && Number.isInteger(number) ? number : fallback;
};

const roundPaise = (value) => Math.round(Number(value) || 0);

const addMonths = (date, months) => {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const daysInMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();
  result.setUTCDate(Math.min(day, daysInMonth));
  return result;
};

const getPeriods = (durationMonths, repaymentFrequency) => {
  const months = toInteger(durationMonths);
  const periodsPerYear = PERIODS_PER_YEAR[repaymentFrequency];
  if (!periodsPerYear) {
    throw new Error('Invalid repayment frequency');
  }
  if (months < 1 || months > 120) {
    throw new Error('Duration must be between 1 and 120 months');
  }
  return {
    periods: Math.ceil((months * periodsPerYear) / 12),
    periodsPerYear,
  };
};

const quoteLoan = ({
  principalPaise,
  annualInterestRateBps,
  durationMonths,
  repaymentFrequency = 'Monthly',
  interestMethod = 'ReducingBalance',
}) => {
  const principal = toInteger(principalPaise);
  const rateBps = toInteger(annualInterestRateBps);
  const months = toInteger(durationMonths);

  if (principal <= 0) {
    throw new Error('Principal must be greater than zero');
  }
  if (rateBps < 0 || rateBps > 10000) {
    throw new Error('Interest rate must be between 0 and 10000 basis points');
  }
  if (!INTEREST_METHODS.includes(interestMethod)) {
    throw new Error('Invalid interest method');
  }

  const { periods, periodsPerYear } = getPeriods(months, repaymentFrequency);

  const totalInterestPaise =
    interestMethod === 'Flat'
      ? roundPaise(
          (principal * rateBps * periods) / (periodsPerYear * 10000)
        )
      : roundPaise(
          (principal * rateBps * (periods + 1)) /
            (2 * periodsPerYear * 10000)
        );

  const totalRepaymentPaise = principal + totalInterestPaise;
  const averageInstallmentPaise = Math.ceil(totalRepaymentPaise / periods);
  const periodicRateBps = Math.round(rateBps / periodsPerYear);

  return {
    principalPaise: principal,
    annualInterestRateBps: rateBps,
    durationMonths: months,
    repaymentFrequency,
    interestMethod,
    periods,
    periodsPerYear,
    periodicRateBps,
    totalInterestPaise,
    totalRepaymentPaise,
    averageInstallmentPaise,
  };
};

const buildSchedule = (quote, startDate = new Date()) => {
  const {
    principalPaise,
    totalInterestPaise,
    periods,
    periodsPerYear,
    annualInterestRateBps,
    interestMethod,
  } = quote;
  const monthsPerPeriod = 12 / periodsPerYear;
  const basePrincipal = Math.floor(principalPaise / periods);
  const baseInterest = Math.floor(totalInterestPaise / periods);

  let principalRemaining = principalPaise;
  let interestRemaining = totalInterestPaise;
  const schedule = [];

  for (let index = 0; index < periods; index += 1) {
    const isLast = index === periods - 1;
    const principalPaiseDue = isLast
      ? principalRemaining
      : Math.min(basePrincipal, principalRemaining);

    let interestPaiseDue;
    if (interestMethod === 'Flat') {
      interestPaiseDue = isLast
        ? interestRemaining
        : Math.min(baseInterest, interestRemaining);
    } else if (isLast) {
      interestPaiseDue = Math.max(0, interestRemaining);
    } else {
      interestPaiseDue = Math.min(
        interestRemaining,
        roundPaise(
          (principalRemaining * annualInterestRateBps) /
            (periodsPerYear * 10000)
        )
      );
    }

    principalRemaining -= principalPaiseDue;
    interestRemaining -= interestPaiseDue;

    schedule.push({
      installmentNumber: index + 1,
      dueDate: addMonths(startDate, monthsPerPeriod * (index + 1)),
      principalPaise: principalPaiseDue,
      interestPaise: interestPaiseDue,
      amountPaise: principalPaiseDue + interestPaiseDue,
      status: 'Upcoming',
    });
  }

  return schedule;
};

const calculateAffordability = ({
  monthlyIncomePaise = 0,
  monthlyExpensesPaise = 0,
  existingDebtPaise = 0,
  annualInterestRateBps = 1200,
  durationMonths = 12,
  repaymentFrequency = 'Monthly',
  interestMethod = 'ReducingBalance',
  maxDtiBps = 4000,
}) => {
  const income = Math.max(0, toInteger(monthlyIncomePaise));
  const expenses = Math.max(0, toInteger(monthlyExpensesPaise));
  const debt = Math.max(0, toInteger(existingDebtPaise));
  const rateBps = toInteger(annualInterestRateBps);
  const { periods, periodsPerYear } = getPeriods(durationMonths, repaymentFrequency);
  const dtiCapPaise = Math.max(0, roundPaise((income * maxDtiBps) / 10000) - debt);
  const disposablePaise = Math.max(0, income - expenses - debt);
  const periodicCapacityPaise = Math.floor(
    (Math.min(dtiCapPaise, disposablePaise) * 12) / periodsPerYear
  );

  let factor;
  if (interestMethod === 'Flat') {
    factor = 1 + (rateBps * periods) / (periodsPerYear * 10000);
  } else {
    factor =
      1 +
      (rateBps * (periods + 1)) / (2 * periodsPerYear * 10000);
  }

  const maxPrincipalPaise =
    periodicCapacityPaise > 0 && factor > 0
      ? Math.max(0, Math.floor((periodicCapacityPaise * periods) / factor))
      : 0;

  return {
    monthlyIncomePaise: income,
    monthlyExpensesPaise: expenses,
    existingDebtPaise: debt,
    monthlyDebtToIncomeBps: income > 0 ? Math.round((debt / income) * 10000) : null,
    maxDtiBps,
    monthlyRepaymentCapacityPaise: Math.min(dtiCapPaise, disposablePaise),
    maxAffordablePrincipalPaise: maxPrincipalPaise,
    periods,
    periodsPerYear,
  };
};

const coefficientOfVariation = (values) => {
  const usable = values.filter((value) => Number.isFinite(value) && value >= 0);
  if (usable.length === 0) return null;
  const mean = usable.reduce((sum, value) => sum + value, 0) / usable.length;
  if (mean <= 0) return null;
  const variance =
    usable.reduce((sum, value) => sum + (value - mean) ** 2, 0) / usable.length;
  return Math.sqrt(variance) / mean;
};

const makeFactor = (key, normalizedScore, status, explanation, rawValue) => ({
  key,
  label: HEALTH_FACTOR_LABELS[key],
  weightBps: HEALTH_WEIGHTS[key],
  effectiveWeightBps: 0,
  rawValue,
  normalizedScore,
  weightedPoints: 0,
  status,
  explanation,
});

const computeHealthScore = (input = {}) => {
  const monthlySeries = Array.isArray(input.monthlyRevenuePaise)
    ? input.monthlyRevenuePaise
    : [];
  const monthlyValues = monthlySeries.map((row) => Number(row.revenuePaise) || 0);
  const verifiedRevenuePaise = Math.max(0, toInteger(input.verifiedRevenuePaise));
  const totalExpensePaise = Math.max(0, toInteger(input.totalExpensePaise));
  const netIncomePaise = toInteger(
    input.netIncomePaise,
    verifiedRevenuePaise - totalExpensePaise
  );
  const releasedSalesCount = Math.max(0, toInteger(input.releasedSalesCount));
  const monthsActive = Math.max(0, toInteger(input.monthsActive));
  const deliveryRate = Number.isFinite(Number(input.deliveryCompletionRate))
    ? clamp(Number(input.deliveryCompletionRate), 0, 100)
    : null;
  const repayment = input.repayment || {};
  const repaymentTotal = Math.max(0, toInteger(repayment.total));
  const onTimeRepayments = Math.max(0, toInteger(repayment.onTime));
  const overdueCount = Math.max(0, toInteger(repayment.overdue));
  const defaultCount = Math.max(0, toInteger(repayment.defaults));
  const operatingMarginPct =
    verifiedRevenuePaise > 0 ? (netIncomePaise / verifiedRevenuePaise) * 100 : null;

  const factors = [];
  const missingInputs = [];

  const cv = monthlyValues.length >= 2 ? coefficientOfVariation(monthlyValues) : null;
  if (monthlyValues.length >= 2 && cv !== null) {
    const score = clamp(100 - cv * 100, 0, 100);
    factors.push(
      makeFactor(
        'revenueConsistency',
        Math.round(score),
        'Available',
        `Monthly revenue variation is ${(cv * 100).toFixed(1)}%. Lower variation produces a higher consistency score.`,
        { coefficientOfVariation: Number(cv.toFixed(4)), months: monthlyValues.length }
      )
    );
  } else if (monthlyValues.length === 1) {
    factors.push(
      makeFactor(
        'revenueConsistency',
        50,
        'Partial',
        'Only one month of verified crop-sale revenue is available, so consistency is provisional.',
        { months: 1 }
      )
    );
  } else {
    factors.push(
      makeFactor(
        'revenueConsistency',
        null,
        'Insufficient',
        'No verified monthly crop-sale revenue is available.',
        { months: 0 }
      )
    );
    missingInputs.push('Verified monthly crop-sale revenue');
  }

  if (verifiedRevenuePaise > 0 && input.hasExpenseData) {
    const score = clamp(50 + operatingMarginPct * 2.5, 0, 100);
    const selfReportedOnly =
      input.expenseSource && input.expenseSource !== 'Verified';
    factors.push(
      makeFactor(
        'profitability',
        Math.round(score),
        selfReportedOnly ? 'Partial' : 'Available',
        `Net income is ${netIncomePaise >= 0 ? 'positive' : 'negative'} with a ${operatingMarginPct.toFixed(1)}% operating margin. ${selfReportedOnly ? 'Some expenses are farmer-reported.' : 'Expenses are recorded in the platform.'}`,
        {
          verifiedRevenuePaise,
          totalExpensePaise,
          netIncomePaise,
          operatingMarginPct: Number(operatingMarginPct.toFixed(2)),
        }
      )
    );
  } else {
    factors.push(
      makeFactor(
        'profitability',
        null,
        'Insufficient',
        'Expense records are missing, so profitability cannot be calculated safely.',
        { verifiedRevenuePaise, totalExpensePaise }
      )
    );
    missingInputs.push('Verified or recorded expense data');
  }

  if (repaymentTotal > 0) {
    const onTimeRatio = onTimeRepayments / repaymentTotal;
    const score = clamp(
      onTimeRatio * 100 - overdueCount * 15 - defaultCount * 25,
      0,
      100
    );
    factors.push(
      makeFactor(
        'repaymentReliability',
        Math.round(score),
        'Available',
        `${onTimeRepayments} of ${repaymentTotal} recorded installments were paid on time; ${overdueCount} are overdue.`,
        { repaymentTotal, onTimeRepayments, overdueCount, defaultCount }
      )
    );
  } else {
    factors.push(
      makeFactor(
        'repaymentReliability',
        60,
        'NoHistory',
        'No platform loan-repayment history exists. A neutral provisional value is used and is not treated as a zero score.',
        { repaymentTotal: 0 }
      )
    );
  }

  if (deliveryRate !== null) {
    factors.push(
      makeFactor(
        'deliveryPerformance',
        Math.round(deliveryRate),
        'Available',
        `${deliveryRate.toFixed(1)}% of the farmer's recorded batches reached a completed delivery state.`,
        { deliveryCompletionRate: Number(deliveryRate.toFixed(2)) }
      )
    );
  } else {
    factors.push(
      makeFactor(
        'deliveryPerformance',
        null,
        'Insufficient',
        'No completed or in-progress batch deliveries are available.',
        { deliveryCompletionRate: null }
      )
    );
    missingInputs.push('Batch delivery history');
  }

  if (releasedSalesCount > 0) {
    const score = clamp(
      (Math.min(releasedSalesCount, 10) / 10) * 60 +
        (Math.min(monthsActive, 24) / 24) * 40,
      0,
      100
    );
    factors.push(
      makeFactor(
        'cropSaleHistory',
        Math.round(score),
        'Available',
        `${releasedSalesCount} released crop sale(s) across ${monthsActive} month(s) of recorded activity.`,
        { releasedSalesCount, monthsActive }
      )
    );
  } else {
    factors.push(
      makeFactor(
        'cropSaleHistory',
        0,
        'Insufficient',
        'No blockchain-verified released crop sale is available.',
        { releasedSalesCount: 0 }
      )
    );
    missingInputs.push('At least one verified released crop sale');
  }

  const availableWeight = factors
    .filter((factor) => factor.normalizedScore !== null)
    .reduce((sum, factor) => sum + factor.weightBps, 0);

  const weighted = factors.map((factor) => {
    if (factor.normalizedScore === null || availableWeight === 0) {
      return factor;
    }
    const effectiveWeightBps = Math.round(
      (factor.weightBps / availableWeight) * 10000
    );
    return {
      ...factor,
      effectiveWeightBps,
      weightedPoints: Number(
        ((factor.normalizedScore * effectiveWeightBps) / 10000).toFixed(2)
      ),
    };
  });

  const availableFactors = weighted.filter(
    (factor) => factor.normalizedScore !== null
  ).length;
  const score =
    releasedSalesCount > 0 && verifiedRevenuePaise > 0 && availableWeight > 0
      ? Math.round(
          weighted.reduce((sum, factor) => sum + factor.weightedPoints, 0)
        )
      : null;

  const band =
    score === null
      ? 'InsufficientData'
      : score >= 80
        ? 'Excellent'
        : score >= 65
          ? 'Good'
          : score >= 50
            ? 'Fair'
            : 'NeedsReview';

  const profileCompletion = clamp(
    Number.isFinite(Number(input.profileCompletion))
      ? Number(input.profileCompletion)
      : 0,
    0,
    100
  );
  const identityVerified = Boolean(input.identityVerified);
  const confidence =
    score === null
      ? 'Insufficient'
      : availableFactors >= 4 && identityVerified && profileCompletion >= 70
        ? 'High'
        : availableFactors >= 3
          ? 'Medium'
          : 'Low';

  const multipliers = { Excellent: 6, Good: 4, Fair: 2, NeedsReview: 0 };
  const activeMonths = Math.max(1, monthsActive);
  const averageMonthlyNetIncomePaise = Math.max(
    0,
    Math.round(netIncomePaise / activeMonths)
  );
  const recommendedMaxPrincipalPaise = Math.min(
    50000000,
    Math.round(
      averageMonthlyNetIncomePaise * (score === null ? 0 : multipliers[band] || 0)
    )
  );

  const reasons = [];
  if (score === null) {
    reasons.push('Verified sales and revenue are required before a numeric score is shown.');
  } else {
    reasons.push('The score is advisory and does not approve or reject a loan automatically.');
  }
  if (!identityVerified) {
    reasons.push('Farmer identity or licence verification is incomplete.');
  }
  if (!input.hasExpenseData) {
    reasons.push('Expense records are incomplete, so profitability is excluded from the score.');
  }
  if (repaymentTotal === 0) {
    reasons.push('No loan history is available; repayment reliability uses a neutral provisional value.');
  }

  const riskIndicators = [];
  if (netIncomePaise < 0) {
    riskIndicators.push({
      key: 'negativeNetIncome',
      severity: 'High',
      message: 'Recorded expenses exceed verified crop-sale revenue.',
    });
  }
  if (
    verifiedRevenuePaise > 0 &&
    Number.isFinite(Number(input.annualRevenueGrowthPct)) &&
    Number(input.annualRevenueGrowthPct) < -10
  ) {
    riskIndicators.push({
      key: 'decliningRevenue',
      severity: 'Medium',
      message: `Verified revenue declined by ${Math.abs(Number(input.annualRevenueGrowthPct)).toFixed(1)}% versus the previous period.`,
    });
  }
  if (overdueCount > 0) {
    riskIndicators.push({
      key: 'overdueInstallments',
      severity: 'High',
      message: `${overdueCount} loan installment(s) are overdue.`,
    });
  }
  if (deliveryRate !== null && deliveryRate < 70) {
    riskIndicators.push({
      key: 'deliveryPerformance',
      severity: 'Medium',
      message: `Delivery completion is ${deliveryRate.toFixed(1)}%, below the 70% review threshold.`,
    });
  }
  if (missingInputs.length > 0) {
    riskIndicators.push({
      key: 'incompleteData',
      severity: 'Low',
      message: `Data is incomplete for: ${missingInputs.join(', ')}.`,
    });
  }
  if (!identityVerified) {
    riskIndicators.push({
      key: 'identityVerification',
      severity: 'Medium',
      message: 'Farmer identity or licence verification is not complete.',
    });
  }

  const usableFactors = weighted.filter((factor) => factor.normalizedScore !== null);
  const strengths = usableFactors
    .filter((factor) => factor.normalizedScore >= 70)
    .sort((a, b) => b.normalizedScore - a.normalizedScore)
    .slice(0, 3)
    .map((factor) => `${factor.label}: ${factor.normalizedScore}/100. ${factor.explanation}`);
  const weaknesses = usableFactors
    .filter((factor) => factor.normalizedScore < 50)
    .sort((a, b) => a.normalizedScore - b.normalizedScore)
    .slice(0, 3)
    .map((factor) => `${factor.label}: ${factor.normalizedScore}/100. ${factor.explanation}`);

  return {
    score,
    band,
    confidence,
    factors: weighted,
    dataCoverage: {
      availableFactors,
      totalFactors: factors.length,
      missingInputs,
    },
    riskIndicators,
    strengths,
    weaknesses,
    eligibility: {
      status:
        score === null
          ? 'InsufficientData'
          : score >= 50 && availableFactors >= 3
            ? 'Eligible'
            : 'ManualReview',
      recommendedMaxPrincipalPaise,
      reasons,
    },
    inputs: {
      verifiedRevenuePaise,
      totalExpensePaise,
      netIncomePaise,
      operatingMarginPct:
        operatingMarginPct === null ? null : Number(operatingMarginPct.toFixed(2)),
      releasedSalesCount,
      monthsActive,
      deliveryCompletionRate: deliveryRate,
      repayment,
      profileCompletion,
      identityVerified,
      annualRevenueGrowthPct: Number.isFinite(Number(input.annualRevenueGrowthPct))
        ? Number(input.annualRevenueGrowthPct)
        : null,
      monthlyRevenuePaise: monthlySeries,
    },
  };
};

const allocateRepayment = ({ amountPaise, interestOutstandingPaise, principalOutstandingPaise }) => {
  const amount = Math.max(0, toInteger(amountPaise));
  const interestOutstanding = Math.max(0, toInteger(interestOutstandingPaise));
  const principalOutstanding = Math.max(0, toInteger(principalOutstandingPaise));
  const totalOutstanding = interestOutstanding + principalOutstanding;
  if (amount > totalOutstanding) {
    throw new Error('Repayment exceeds the outstanding loan balance');
  }
  const interestPaise = Math.min(amount, interestOutstanding);
  const principalPaise = amount - interestPaise;
  return {
    amountPaise: amount,
    interestPaise,
    principalPaise,
    totalOutstandingPaise: totalOutstanding,
    remainingInterestPaise: interestOutstanding - interestPaise,
    remainingPrincipalPaise: principalOutstanding - principalPaise,
  };
};

module.exports = {
  PERIODS_PER_YEAR,
  INTEREST_METHODS,
  HEALTH_WEIGHTS,
  HEALTH_FACTOR_LABELS,
  clamp,
  toInteger,
  roundPaise,
  addMonths,
  getPeriods,
  quoteLoan,
  buildSchedule,
  calculateAffordability,
  coefficientOfVariation,
  computeHealthScore,
  allocateRepayment,
};
