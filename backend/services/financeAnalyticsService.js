const Loan = require('../models/Loan');
const LoanInstallment = require('../models/LoanInstallment');
const LoanApplication = require('../models/LoanApplication');
const FinancialConsent = require('../models/FinancialConsent');
const FinancialHealthScore = require('../models/FinancialHealthScore');
const FinanceNotification = require('../models/FinanceNotification');
const { addMonths } = require('./financeCalculationService');

const MONTHS = 12;
const REPAYABLE_LOAN_STATUSES = ['Funded', 'Active', 'Completed'];

const monthKey = (date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;

const buildMonthSeries = (endDate, count = MONTHS) => {
  const end = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1));
  const rows = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = addMonths(end, -offset);
    rows.push({ month: monthKey(date), value: 0 });
  }
  return rows;
};

const addToSeries = (series, date, value) => {
  if (!date) return;
  const key = monthKey(new Date(date));
  const row = series.find((item) => item.month === key);
  if (row) row.value += Number(value) || 0;
};

const getActiveConsentFarmerIds = async (financierId) => {
  const consents = await FinancialConsent.find({
    financier: financierId,
    status: 'Active',
  })
    .select('farmer')
    .lean();
  return consents.map((consent) => consent.farmer);
};

const getFinancierDashboard = async (financierId) => {
  const [loans, farmerIds] = await Promise.all([
    Loan.find({ financier: financierId })
      .populate('farmer', 'name walletAddress')
      .lean(),
    getActiveConsentFarmerIds(financierId),
  ]);

  const loanIds = loans.map((loan) => loan._id);
  const [installments, openApplications, notifications] = await Promise.all([
    LoanInstallment.find({ loan: { $in: loanIds } }).lean(),
    LoanApplication.find({
      farmer: { $in: farmerIds },
      status: { $in: ['Submitted', 'UnderReview', 'OffersReceived'] },
    })
      .populate('farmer', 'name farmerProfile.city farmerProfile.state')
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
    FinanceNotification.find({ recipient: financierId, isRead: false })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
  ]);

  const now = new Date();
  const totalDisbursedPaise = loans
    .filter((loan) => REPAYABLE_LOAN_STATUSES.includes(loan.status))
    .reduce((sum, loan) => sum + (Number(loan.principalPaise) || 0), 0);
  const outstandingPrincipalPaise = loans.reduce(
    (sum, loan) => sum + (Number(loan.balance?.principalOutstandingPaise) || 0),
    0
  );
  const outstandingInterestPaise = loans.reduce(
    (sum, loan) => sum + (Number(loan.balance?.interestOutstandingPaise) || 0),
    0
  );
  const interestEarnedPaise = loans.reduce(
    (sum, loan) => sum + (Number(loan.balance?.interestPaidPaise) || 0),
    0
  );
  const totalRepaidPaise = loans.reduce(
    (sum, loan) => sum + (Number(loan.balance?.totalRepaidPaise) || 0),
    0
  );
  const activeLoans = loans.filter((loan) => loan.status === 'Active' || loan.status === 'Funded');
  const completedLoans = loans.filter((loan) => loan.status === 'Completed');
  const overdueInstallments = installments.filter(
    (installment) =>
      installment.status === 'Overdue' ||
      (installment.status !== 'Paid' && new Date(installment.dueDate) < now)
  );

  const disbursementSeries = buildMonthSeries(now);
  const repaymentSeries = buildMonthSeries(now);
  const interestSeries = buildMonthSeries(now);
  loans.forEach((loan) => {
    addToSeries(disbursementSeries, loan.chain?.disburseBlockNumber ? loan.updatedAt : loan.createdAt, loan.principalPaise);
  });
  installments
    .filter((installment) => installment.paidAt)
    .forEach((installment) => {
      addToSeries(repaymentSeries, installment.paidAt, installment.paidAmountPaise);
      addToSeries(interestSeries, installment.paidAt, installment.interestPaise);
    });

  const repaidInstallments = installments.filter((installment) => installment.status === 'Paid');
  const onTimeInstallments = repaidInstallments.filter(
    (installment) =>
      installment.paidAt &&
      new Date(installment.paidAt).getTime() <= new Date(installment.dueDate).getTime()
  );

  return {
    kpis: {
      totalDisbursedPaise,
      outstandingPrincipalPaise,
      outstandingInterestPaise,
      interestEarnedPaise,
      totalRepaidPaise,
      activeLoans: activeLoans.length,
      completedLoans: completedLoans.length,
      pendingRequests: openApplications.length,
      overdueInstallments: overdueInstallments.length,
      totalLoans: loans.length,
      repaymentRatePct:
        repaidInstallments.length > 0
          ? Number(((onTimeInstallments.length / repaidInstallments.length) * 100).toFixed(2))
          : null,
    },
    portfolio: {
      disbursementSeries,
      repaymentSeries,
      interestSeries,
      statusDistribution: ['AwaitingOnChain', 'OfferedOnChain', 'AcceptedOnChain', 'Funded', 'Active', 'Completed', 'Cancelled', 'Defaulted']
        .map((status) => ({
          status,
          count: loans.filter((loan) => loan.status === status).length,
        }))
        .filter((row) => row.count > 0),
    },
    recentRequests: openApplications,
    recentLoans: loans.slice(0, 8),
    recentRepayments: installments
      .filter((installment) => installment.status === 'Paid')
      .sort((a, b) => new Date(b.paidAt || b.updatedAt) - new Date(a.paidAt || a.updatedAt))
      .slice(0, 8),
    notifications,
  };
};

const getFarmerDashboard = async (farmerId) => {
  const [currentScore, applications, loans, notifications] = await Promise.all([
    FinancialHealthScore.findOne({ farmer: farmerId, isCurrent: true }).lean(),
    LoanApplication.find({ farmer: farmerId })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    Loan.find({ farmer: farmerId })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    FinanceNotification.find({ recipient: farmerId, isRead: false })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
  ]);
  const loanIds = loans.map((loan) => loan._id);
  const installments = await LoanInstallment.find({ loan: { $in: loanIds } })
    .sort({ dueDate: 1 })
    .lean();
  const activeLoan =
    loans.find((loan) => ['Funded', 'Active'].includes(loan.status)) || null;
  return {
    currentScore,
    applications,
    loans,
    activeLoan,
    upcomingInstallments: installments
      .filter((installment) => installment.status !== 'Paid')
      .slice(0, 12),
    recentInstallments: installments
      .filter((installment) => installment.status === 'Paid')
      .sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt))
      .slice(0, 12),
    notifications,
    summary: {
      activeLoan: activeLoan
        ? {
            loanId: activeLoan.loanId,
            status: activeLoan.status,
            principalOutstandingPaise: activeLoan.balance?.principalOutstandingPaise || 0,
            interestOutstandingPaise: activeLoan.balance?.interestOutstandingPaise || 0,
            nextDueDate: activeLoan.balance?.nextDueDate || null,
          }
        : null,
      pendingApplications: applications.filter((application) =>
        ['Submitted', 'UnderReview', 'OffersReceived'].includes(application.status)
      ).length,
      unreadNotifications: notifications.length,
    },
  };
};

const getAnalytics = async (financierId) => {
  const loans = await Loan.find({ financier: financierId })
    .populate('application', 'cropSeason purpose')
    .populate('farmer', 'name farmerProfile.cropType farmerProfile.state')
    .lean();
  const loanIds = loans.map((loan) => loan._id);
  const installments = await LoanInstallment.find({ loan: { $in: loanIds } }).lean();
  const now = new Date();
  const disburseSeries = buildMonthSeries(now);
  const repaymentSeries = buildMonthSeries(now);
  loans.forEach((loan) => {
    if (REPAYABLE_LOAN_STATUSES.includes(loan.status)) {
      addToSeries(disburseSeries, loan.createdAt, loan.principalPaise);
    }
  });
  installments
    .filter((installment) => installment.paidAt)
    .forEach((installment) => addToSeries(repaymentSeries, installment.paidAt, installment.paidAmountPaise));

  const active = loans.filter((loan) => ['Funded', 'Active'].includes(loan.status));
  const average = (values) =>
    values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

  const farmerMap = new Map();
  loans.forEach((loan) => {
    const farmerId = String(loan.farmer?._id || loan.farmer);
    const name = loan.farmer?.name || 'Farmer';
    const current = farmerMap.get(farmerId) || { farmerId, name, principalPaise: 0, loans: 0 };
    current.principalPaise += Number(loan.principalPaise) || 0;
    current.loans += 1;
    farmerMap.set(farmerId, current);
  });
  const concentration = [...farmerMap.values()]
    .sort((a, b) => b.principalPaise - a.principalPaise)
    .slice(0, 8);

  const overdue = installments.filter(
    (installment) =>
      installment.status === 'Overdue' ||
      (installment.status !== 'Paid' && new Date(installment.dueDate) < now)
  ).length;
  const paid = installments.filter((installment) => installment.status === 'Paid');
  const onTime = paid.filter(
    (installment) =>
      installment.paidAt &&
      new Date(installment.paidAt).getTime() <= new Date(installment.dueDate).getTime()
  );

  return {
    disbursementSeries: disburseSeries,
    repaymentSeries,
    portfolioConcentration: concentration,
    averages: {
      loanSizePaise: Math.round(average(loans.map((loan) => Number(loan.principalPaise) || 0))),
      interestRateBps: Math.round(
        average(loans.map((loan) => Number(loan.annualInterestRateBps) || 0))
      ),
      durationMonths: Math.round(
        average(loans.map((loan) => Number(loan.durationMonths) || 0))
      ),
    },
    rates: {
      completionRatePct:
        loans.length > 0
          ? Number(
              (
                (loans.filter((loan) => loan.status === 'Completed').length /
                  loans.length) *
                100
              ).toFixed(2)
            )
          : null,
      overdueInstallmentRatePct:
        installments.length > 0
          ? Number(((overdue / installments.length) * 100).toFixed(2))
          : null,
      onTimeRepaymentRatePct:
        paid.length > 0 ? Number(((onTime.length / paid.length) * 100).toFixed(2)) : null,
      activeRatePct:
        loans.length > 0 ? Number(((active.length / loans.length) * 100).toFixed(2)) : null,
    },
    distribution: {
      byCropSeason: Object.values(
        loans.reduce((acc, loan) => {
          const key = loan.application?.cropSeason || 'Unspecified';
          acc[key] = acc[key] || { label: key, count: 0, principalPaise: 0 };
          acc[key].count += 1;
          acc[key].principalPaise += Number(loan.principalPaise) || 0;
          return acc;
        }, {})
      ),
      byPurpose: Object.values(
        loans.reduce((acc, loan) => {
          const key = loan.application?.purpose || 'Unspecified';
          acc[key] = acc[key] || { label: key, count: 0, principalPaise: 0 };
          acc[key].count += 1;
          acc[key].principalPaise += Number(loan.principalPaise) || 0;
          return acc;
        }, {})
      ),
    },
  };
};

module.exports = {
  buildMonthSeries,
  addToSeries,
  getFinancierDashboard,
  getFarmerDashboard,
  getAnalytics,
};
