const User = require('../models/User');
const Batch = require('../models/Batch');
const CropSale = require('../models/CropSale');
const FinanceExpense = require('../models/FinanceExpense');
const Loan = require('../models/Loan');
const LoanInstallment = require('../models/LoanInstallment');
const FinancialHealthScore = require('../models/FinancialHealthScore');
const { computeHealthScore, addMonths } = require('./financeCalculationService');

const MONTHS_WINDOW = 12;
const COMPLETED_BATCH_STATUSES = [
  'Delivered',
  'Final Delivery',
  'Completed',
  'Delivered to Retailer',
  'Accepted by Retailer',
  'Delivered to Processor',
];

const startOfUtcMonth = (date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

const monthKey = (date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;

const buildMonthBuckets = (endDate, count) => {
  const buckets = [];
  const end = startOfUtcMonth(endDate);
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = addMonths(end, -offset);
    buckets.push({ key: monthKey(date), start: date });
  }
  return buckets;
};

const safeAverage = (total, divisor) =>
  divisor > 0 ? Math.round(total / divisor) : 0;

const maskPhone = (value) => {
  const text = String(value || '');
  if (text.length <= 4) return text;
  return `${'*'.repeat(Math.max(0, text.length - 4))}${text.slice(-4)}`;
};

const maskEmail = (value) => {
  const text = String(value || '');
  const [name, domain] = text.split('@');
  if (!domain) return text;
  const visible = name.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
};

const calculateProfileCompletion = (farmer) => {
  const profile = farmer.farmerProfile || {};
  const fields = [
    profile.fullName,
    profile.mobileNumber,
    profile.licenseNumber,
    profile.issuingAuthority,
    profile.farmLocation,
    profile.landArea,
    profile.cropType,
  ];
  const filled = fields.filter(Boolean).length;
  const computed = Math.round((filled / fields.length) * 100);
  return Math.max(Number(profile.completionPercentage) || 0, computed);
};

const collectFarmerFinancialData = async (farmerId, { now = new Date() } = {}) => {
  const farmer = await User.findById(farmerId);
  if (!farmer || farmer.role !== 'Farmer') {
    const error = new Error('Farmer not found');
    error.statusCode = 404;
    throw error;
  }

  const currentEnd = startOfUtcMonth(now);
  const currentStart = addMonths(currentEnd, -(MONTHS_WINDOW - 1));
  const previousStart = addMonths(currentStart, -MONTHS_WINDOW);
  const previousEnd = currentStart;

  const [sales, expenses, batches, installments, activeLoans, defaultedLoans] =
    await Promise.all([
      CropSale.find({
        seller: farmer._id,
        status: 'Released',
        isMock: { $ne: true },
        'chain.historicalState': { $ne: 'HistoricalUnverified' },
        'chain.releaseTxHash': { $regex: /^0x[0-9a-fA-F]{64}$/ },
      })
        .sort({ 'payment.releasedAt': -1, createdAt: -1 })
        .lean(),
      FinanceExpense.find({ farmer: farmer._id }).sort({ expenseDate: -1 }).lean(),
      Batch.find({ farmer: farmer._id }).select('batchId productName status quantity quantitySold price unit createdAt').lean(),
      LoanInstallment.find({ farmer: farmer._id }).sort({ dueDate: 1 }).lean(),
      Loan.find({ farmer: farmer._id, status: { $in: ['Funded', 'Active'] } }).lean(),
      Loan.countDocuments({ farmer: farmer._id, status: 'Defaulted' }),
    ]);

  const buckets = buildMonthBuckets(currentEnd, MONTHS_WINDOW);
  const monthlyRevenuePaise = buckets.map((bucket) => ({
    month: bucket.key,
    revenuePaise: 0,
  }));
  const bucketIndex = new Map(monthlyRevenuePaise.map((row, index) => [row.month, index]));

  let currentRevenuePaise = 0;
  let previousRevenuePaise = 0;
  const salesForPeriod = [];

  sales.forEach((sale) => {
    const releasedAt = new Date(
      sale.payment?.releasedAt || sale.chain?.lastVerifiedAt || sale.updatedAt || sale.createdAt
    );
    const amount = Number(sale.grossAmountPaise) || 0;
    if (releasedAt >= currentStart && releasedAt < addMonths(currentEnd, 1)) {
      currentRevenuePaise += amount;
      const key = monthKey(releasedAt);
      const index = bucketIndex.get(key);
      if (index !== undefined) {
        monthlyRevenuePaise[index].revenuePaise += amount;
      }
      salesForPeriod.push(sale);
    } else if (releasedAt >= previousStart && releasedAt < previousEnd) {
      previousRevenuePaise += amount;
    }
  });

  const expensesForPeriod = expenses.filter((expense) => {
    const date = new Date(expense.expenseDate);
    return date >= currentStart && date < addMonths(currentEnd, 1);
  });

  const inputExpensePaise = expensesForPeriod
    .filter((expense) => expense.category === 'InputPurchase')
    .reduce((sum, expense) => sum + (Number(expense.amountPaise) || 0), 0);
  const operationalExpensePaise = expensesForPeriod
    .filter((expense) => expense.category !== 'InputPurchase')
    .reduce((sum, expense) => sum + (Number(expense.amountPaise) || 0), 0);
  const totalExpensePaise = inputExpensePaise + operationalExpensePaise;
  const netIncomePaise = currentRevenuePaise - totalExpensePaise;
  const expenseSource = expensesForPeriod.some(
    (expense) => expense.source !== 'Recorded' || expense.verified !== true
  )
    ? 'SelfReported'
    : 'Verified';

  const completedBatches = batches.filter((batch) =>
    COMPLETED_BATCH_STATUSES.includes(batch.status)
  ).length;
  const deliveryCompletionRate =
    batches.length > 0 ? (completedBatches / batches.length) * 100 : null;

  const relevantInstallments = installments.filter((installment) =>
    ['Paid', 'Partial', 'Overdue', 'Due'].includes(installment.status)
  );
  const paidInstallments = installments.filter(
    (installment) => installment.status === 'Paid'
  );
  const onTime = paidInstallments.filter(
    (installment) =>
      installment.paidAt &&
      new Date(installment.paidAt).getTime() <= new Date(installment.dueDate).getTime()
  ).length;
  const overdue = installments.filter(
    (installment) =>
      installment.status === 'Overdue' ||
      (installment.status !== 'Paid' &&
        new Date(installment.dueDate).getTime() < now.getTime())
  ).length;
  const upcomingDebtPaise = installments
    .filter(
      (installment) =>
        installment.status !== 'Paid' &&
        new Date(installment.dueDate).getTime() <= addMonths(now, 1).getTime()
    )
    .reduce(
      (sum, installment) =>
        sum +
        Math.max(
          0,
          (Number(installment.amountPaise) || 0) -
            (Number(installment.paidAmountPaise) || 0)
        ),
      0
    );
  const totalOutstandingPaise = activeLoans.reduce(
    (sum, loan) =>
      sum +
      (Number(loan.balance?.principalOutstandingPaise) || 0) +
      (Number(loan.balance?.interestOutstandingPaise) || 0),
    0
  );
  const repaymentsPaidInPeriod = installments
    .filter(
      (installment) =>
        installment.paidAt &&
        new Date(installment.paidAt) >= currentStart &&
        new Date(installment.paidAt) < addMonths(currentEnd, 1)
    )
    .reduce((sum, installment) => sum + (Number(installment.paidAmountPaise) || 0), 0);

  const monthlyIncomePaise = safeAverage(currentRevenuePaise, MONTHS_WINDOW);
  const monthlyExpensesPaise = safeAverage(totalExpensePaise, MONTHS_WINDOW);
  const monthlyDebtPaise = upcomingDebtPaise;
  const debtToIncomePct =
    monthlyIncomePaise > 0 ? (monthlyDebtPaise / monthlyIncomePaise) * 100 : null;
  const annualRevenueGrowthPct =
    previousRevenuePaise > 0
      ? ((currentRevenuePaise - previousRevenuePaise) / previousRevenuePaise) * 100
      : null;
  const netCashFlowPaise =
    currentRevenuePaise - totalExpensePaise - repaymentsPaidInPeriod;
  const monthsActive = (() => {
    if (!sales.length) return 0;
    const firstSale = sales.reduce((earliest, sale) => {
      const date = new Date(sale.createdAt);
      return !earliest || date < earliest ? date : earliest;
    }, null);
    return Math.max(
      1,
      Math.ceil((now.getTime() - firstSale.getTime()) / (30.44 * 24 * 60 * 60 * 1000))
    );
  })();

  const profileCompletion = calculateProfileCompletion(farmer);
  const identityVerified = farmer.farmerProfile?.licenseStatus === 'Verified';

  const repayment = {
    total: paidInstallments.length + overdue,
    onTime,
    overdue,
    defaults: defaultedLoans,
  };

  const healthInput = {
    verifiedRevenuePaise: currentRevenuePaise,
    totalExpensePaise,
    netIncomePaise,
    hasExpenseData: expensesForPeriod.length > 0,
    expenseSource,
    monthlyRevenuePaise,
    releasedSalesCount: salesForPeriod.length,
    monthsActive,
    deliveryCompletionRate,
    repayment,
    annualRevenueGrowthPct,
    profileCompletion,
    identityVerified,
  };
  const health = computeHealthScore(healthInput);

  return {
    farmer,
    sales: salesForPeriod,
    monthlyRevenuePaise,
    expenses: expensesForPeriod,
    expensesForPeriod,
    inputExpensePaise,
    operationalExpensePaise,
    totalExpensePaise,
    currentRevenuePaise,
    previousRevenuePaise,
    netIncomePaise,
    netCashFlowPaise,
    monthlyIncomePaise,
    monthlyExpensesPaise,
    monthlyDebtPaise,
    debtToIncomePct,
    annualRevenueGrowthPct,
    repayment,
    repaymentsPaidInPeriod,
    totalOutstandingPaise,
    upcomingDebtPaise,
    deliveryCompletionRate,
    completedBatches,
    totalBatches: batches.length,
    releasedSalesCount: salesForPeriod.length,
    monthsActive,
    profileCompletion,
    identityVerified,
    hasExpenseData: expensesForPeriod.length > 0,
    expenseSource,
    health,
    batches,
    installments,
    activeLoans,
    loanCount: activeLoans.length,
    period: {
      start: currentStart,
      end: addMonths(currentEnd, 1),
      months: MONTHS_WINDOW,
    },
  };
};

const recomputeHealthScore = async (farmerId, { computedBy, now = new Date() } = {}) => {
  const data = await collectFarmerFinancialData(farmerId, { now });
  await FinancialHealthScore.updateMany(
    { farmer: data.farmer._id, isCurrent: true },
    { $set: { isCurrent: false, supersededAt: now } }
  );
  const snapshot = await FinancialHealthScore.create({
    farmer: data.farmer._id,
    ...data.health,
    computedAt: now,
    computedBy,
    isCurrent: true,
  });
  return { snapshot, data };
};

const getCurrentHealthScore = async (farmerId) => {
  const current = await FinancialHealthScore.findOne({
    farmer: farmerId,
    isCurrent: true,
  }).sort({ computedAt: -1 });
  if (current) return current;
  const { snapshot } = await recomputeHealthScore(farmerId);
  return snapshot;
};

const getFarmerProfileForFinancier = async (farmerId, { now = new Date() } = {}) => {
  const data = await collectFarmerFinancialData(farmerId, { now });
  const farmer = data.farmer;
  const profile = farmer.farmerProfile || {};
  const monthlyRevenue = data.monthlyRevenuePaise.map((row) => ({
    month: row.month,
    revenuePaise: row.revenuePaise,
  }));

  return {
    id: farmer._id,
    name: farmer.name,
    displayName: farmer.name,
    walletAddress: farmer.walletAddress,
    memberSince: farmer.createdAt,
    contact: {
      phone: maskPhone(profile.mobileNumber || farmer.phoneNumber),
      email: maskEmail(farmer.email),
    },
    identity: {
      verificationStatus: profile.licenseStatus || 'Pending',
      identityVerified: data.identityVerified,
      profileCompletion: data.profileCompletion,
    },
    farm: {
      location: profile.farmLocation || '',
      landArea: profile.landArea || '',
      cropType: profile.cropType || '',
      licenseNumberMasked: profile.licenseNumber
        ? `${'*'.repeat(Math.max(0, String(profile.licenseNumber).length - 4))}${String(profile.licenseNumber).slice(-4)}`
        : '',
    },
    financials: {
      period: data.period,
      currency: 'INR_TEST_LEDGER',
      verifiedRevenuePaise: data.currentRevenuePaise,
      previousPeriodRevenuePaise: data.previousRevenuePaise,
      annualRevenueGrowthPct:
        data.annualRevenueGrowthPct === null
          ? null
          : Number(data.annualRevenueGrowthPct.toFixed(2)),
      inputExpensePaise: data.inputExpensePaise,
      operationalExpensePaise: data.operationalExpensePaise,
      totalExpensePaise: data.totalExpensePaise,
      netIncomePaise: data.netIncomePaise,
      profitMarginPct:
        data.currentRevenuePaise > 0
          ? Number(((data.netIncomePaise / data.currentRevenuePaise) * 100).toFixed(2))
          : null,
      netCashFlowPaise: data.netCashFlowPaise,
      monthlyIncomePaise: data.monthlyIncomePaise,
      monthlyExpensesPaise: data.monthlyExpensesPaise,
      monthlyDebtPaise: data.monthlyDebtPaise,
      debtToIncomePct:
        data.debtToIncomePct === null
          ? null
          : Number(data.debtToIncomePct.toFixed(2)),
      totalOutstandingPaise: data.totalOutstandingPaise,
      hasExpenseData: data.hasExpenseData,
      expenseSource: data.hasExpenseData ? data.expenseSource : 'Unavailable',
    },
    activity: {
      releasedSalesCount: data.releasedSalesCount,
      monthsActive: data.monthsActive,
      completedBatches: data.completedBatches,
      totalBatches: data.totalBatches,
      deliveryCompletionRate:
        data.deliveryCompletionRate === null
          ? null
          : Number(data.deliveryCompletionRate.toFixed(2)),
      repayment: data.repayment,
    },
    sales: data.sales.map((sale) => ({
      saleId: sale.saleId,
      batchId: sale.batchId,
      quantity: sale.quantity,
      unit: sale.unit,
      grossAmountPaise: sale.grossAmountPaise,
      releasedAt: sale.payment?.releasedAt || sale.updatedAt,
      releaseTxHash: sale.chain?.releaseTxHash || '',
      status: sale.status,
    })),
    monthlyRevenue,
    health: data.health,
    dataQuality: {
      hasVerifiedSales: data.currentRevenuePaise > 0,
      hasExpenses: data.hasExpenseData,
      hasRepaymentHistory: data.repayment.total > 0,
      hasDeliveryHistory: data.deliveryCompletionRate !== null,
      expenseSource: data.hasExpenseData ? data.expenseSource : 'Unavailable',
    },
  };
};

module.exports = {
  MONTHS_WINDOW,
  collectFarmerFinancialData,
  recomputeHealthScore,
  getCurrentHealthScore,
  getFarmerProfileForFinancier,
  calculateProfileCompletion,
  maskPhone,
  maskEmail,
  monthKey,
  buildMonthBuckets,
};
