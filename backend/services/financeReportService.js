const Loan = require('../models/Loan');
const LoanInstallment = require('../models/LoanInstallment');
const LoanApplication = require('../models/LoanApplication');
const FinancialHealthScore = require('../models/FinancialHealthScore');

const formatPaise = (value) => (Number(value || 0) / 100).toFixed(2);

const csvEscape = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};

const toCsv = (rows, columns) => {
  const header = columns.map((column) => csvEscape(column.label)).join(',');
  const body = rows.map((row) =>
    columns.map((column) => csvEscape(column.value(row))).join(',')
  );
  return [header, ...body].join('\r\n');
};

const escapePdfText = (value) =>
  String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const wrapLine = (value, maxLength = 92) => {
  const text = String(value || '');
  if (text.length <= maxLength) return [text];
  const words = text.split(/\s+/);
  const lines = [];
  let current = '';
  words.forEach((word) => {
    if ((current + ' ' + word).trim().length > maxLength) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = `${current} ${word}`.trim();
    }
  });
  if (current) lines.push(current);
  return lines;
};

const toPdf = (title, lines) => {
  const wrapped = [];
  wrapped.push(title);
  wrapped.push(`Generated: ${new Date().toISOString()}`);
  wrapped.push('AgriChain Finance prototype report. Amounts are test-ledger values, not real income.');
  wrapped.push('');
  lines.forEach((line) => {
    wrapLine(line).forEach((part) => wrapped.push(part));
  });
  const visibleLines = wrapped.slice(0, 54);
  const contentLines = ['BT', '/F1 10 Tf', '40 800 Td', '14 TL'];
  visibleLines.forEach((line) => {
    contentLines.push(`(${escapePdfText(line)}) Tj`);
    contentLines.push('T*');
  });
  contentLines.push('ET');
  const stream = contentLines.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  objects.forEach((_, index) => {
    pdf += `${String(offsets[index + 1]).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
};

const loanRowsForUser = async (user) => {
  const query = {};
  if (user.role === 'Farmer') query.farmer = user._id;
  else if (user.role === 'Financier') query.financier = user._id;
  const loans = await Loan.find(query)
    .populate('farmer', 'name')
    .populate('financier', 'name organization')
    .sort({ createdAt: -1 })
    .lean();
  return { loans };
};

const repaymentRowsForUser = async (user) => {
  const query =
    user.role === 'Farmer'
      ? { farmer: user._id }
      : user.role === 'Financier'
        ? { financier: user._id }
        : {};
  return LoanInstallment.find(query)
    .populate('loan', 'loanId status')
    .populate('farmer', 'name')
    .sort({ dueDate: -1 })
    .lean();
};

const applicationRowsForUser = async (user) => {
  const query = user.role === 'Farmer' ? { farmer: user._id } : {};
  return LoanApplication.find(query)
    .populate('farmer', 'name')
    .sort({ createdAt: -1 })
    .lean();
};

const buildReport = async ({ user, type }) => {
  const titleMap = {
    portfolio: 'AgriChain Finance - Loan Portfolio',
    repayments: 'AgriChain Finance - Repayments',
    applications: 'AgriChain Finance - Loan Applications',
    health: 'AgriChain Finance - Financial Health',
  };
  if (!titleMap[type]) {
    const error = new Error('Unsupported report type');
    error.statusCode = 400;
    throw error;
  }

  let columns;
  let rows;
  if (type === 'health') {
    const query = user.role === 'Farmer' ? { farmer: user._id } : { isCurrent: true };
    const scores = await FinancialHealthScore.find(query)
      .populate('farmer', 'name')
      .sort({ computedAt: -1 })
      .lean();
    columns = [
      { key: 'farmer', label: 'Farmer', value: (row) => row.farmer?.name || '' },
      { key: 'score', label: 'Score', value: (row) => (row.score === null ? '' : row.score) },
      { key: 'band', label: 'Band', value: (row) => row.band },
      { key: 'confidence', label: 'Confidence', value: (row) => row.confidence },
      { key: 'eligible', label: 'Eligibility', value: (row) => row.eligibility?.status || '' },
      {
        key: 'recommended',
        label: 'Indicative max principal (test ledger)',
        value: (row) => formatPaise(row.eligibility?.recommendedMaxPrincipalPaise),
      },
      { key: 'computedAt', label: 'Computed at', value: (row) => row.computedAt?.toISOString() || '' },
    ];
    rows = scores;
  } else if (type === 'portfolio') {
    const result = await loanRowsForUser(user);
    columns = [
      { key: 'loanId', label: 'Loan ID', value: (row) => row.loanId },
      { key: 'farmer', label: 'Farmer', value: (row) => row.farmer?.name || '' },
      { key: 'status', label: 'Status', value: (row) => row.status },
      { key: 'principal', label: 'Principal (test ledger)', value: (row) => formatPaise(row.principalPaise) },
      { key: 'rate', label: 'Annual rate (%)', value: (row) => (Number(row.annualInterestRateBps) / 100).toFixed(2) },
      { key: 'method', label: 'Interest method', value: (row) => row.interestMethod },
      { key: 'term', label: 'Duration (months)', value: (row) => row.durationMonths },
      { key: 'outstandingPrincipal', label: 'Outstanding principal (test ledger)', value: (row) => formatPaise(row.balance?.principalOutstandingPaise) },
      { key: 'outstandingInterest', label: 'Outstanding interest (test ledger)', value: (row) => formatPaise(row.balance?.interestOutstandingPaise) },
      { key: 'repaid', label: 'Total repaid (test ledger)', value: (row) => formatPaise(row.balance?.totalRepaidPaise) },
    ];
    rows = result.loans;
  } else if (type === 'repayments') {
    rows = await repaymentRowsForUser(user);
    columns = [
      { key: 'loan', label: 'Loan ID', value: (row) => row.loan?.loanId || '' },
      { key: 'farmer', label: 'Farmer', value: (row) => row.farmer?.name || '' },
      { key: 'installment', label: 'Installment', value: (row) => row.installmentNumber },
      { key: 'dueDate', label: 'Due date', value: (row) => row.dueDate?.toISOString().slice(0, 10) || '' },
      { key: 'amount', label: 'Amount (test ledger)', value: (row) => formatPaise(row.amountPaise) },
      { key: 'paid', label: 'Paid (test ledger)', value: (row) => formatPaise(row.paidAmountPaise) },
      { key: 'principal', label: 'Principal portion (test ledger)', value: (row) => formatPaise(row.principalPaise) },
      { key: 'interest', label: 'Interest portion (test ledger)', value: (row) => formatPaise(row.interestPaise) },
      { key: 'status', label: 'Status', value: (row) => row.status },
      { key: 'paymentSource', label: 'Payment source', value: (row) => row.lastPaymentSource || 'Manual' },
      { key: 'settlementSale', label: 'Settlement sale', value: (row) => row.lastSettlementSaleId || '' },
      { key: 'txHash', label: 'Transaction hash', value: (row) => row.txHash },
    ];
  } else {
    rows = await applicationRowsForUser(user);
    columns = [
      { key: 'applicationId', label: 'Application ID', value: (row) => row.applicationId },
      { key: 'farmer', label: 'Farmer', value: (row) => row.farmer?.name || '' },
      { key: 'amount', label: 'Requested (test ledger)', value: (row) => formatPaise(row.requestedAmountPaise) },
      { key: 'purpose', label: 'Purpose', value: (row) => row.purpose },
      { key: 'duration', label: 'Duration (months)', value: (row) => row.durationMonths },
      { key: 'frequency', label: 'Repayment frequency', value: (row) => row.repaymentFrequency },
      { key: 'score', label: 'Health score', value: (row) => (row.healthScore?.score ?? '') },
      { key: 'band', label: 'Health band', value: (row) => row.healthScore?.band || '' },
      { key: 'status', label: 'Status', value: (row) => row.status },
      { key: 'createdAt', label: 'Submitted at', value: (row) => row.createdAt?.toISOString() || '' },
    ];
  }

  return { title: titleMap[type], columns, rows };
};

const generateReport = async ({ user, type, format = 'csv' }) => {
  const report = await buildReport({ user, type });
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'pdf') {
    const lines = report.rows.map((row, index) =>
      `${index + 1}. ${report.columns
        .map((column) => `${column.label}: ${column.value(row)}`)
        .join(' | ')}`
    );
    return {
      filename: `agrichain-finance-${type}-${stamp}.pdf`,
      contentType: 'application/pdf',
      buffer: toPdf(report.title, lines),
    };
  }
  const csv = toCsv(report.rows, report.columns);
  return {
    filename: `agrichain-finance-${type}-${stamp}.csv`,
    contentType: 'text/csv; charset=utf-8',
    buffer: Buffer.from(csv, 'utf8'),
  };
};

module.exports = { generateReport, buildReport, formatPaise, toCsv, toPdf };
