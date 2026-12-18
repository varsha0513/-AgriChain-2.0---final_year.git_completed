const mongoose = require('mongoose');

const LOAN_STATUS = [
  'AwaitingOnChain',
  'OfferedOnChain',
  'AcceptedOnChain',
  'Funded',
  'Active',
  'Completed',
  'Cancelled',
  'Defaulted',
];

const INTEREST_METHODS = ['Flat', 'ReducingBalance'];
const REPAYMENT_FREQUENCIES = ['Monthly', 'Quarterly', 'Seasonal', 'Harvest'];

const loanSchema = new mongoose.Schema(
  {
    loanId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LoanApplication',
      required: true,
      index: true,
    },
    offer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LoanOffer',
      required: true,
    },
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    financier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    principalPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Principal must be an integer number of paise',
      },
    },
    annualInterestRateBps: {
      type: Number,
      required: true,
      min: 0,
      max: 10000,
    },
    durationMonths: {
      type: Number,
      required: true,
      min: 1,
      max: 120,
    },
    repaymentFrequency: {
      type: String,
      enum: REPAYMENT_FREQUENCIES,
      required: true,
    },
    interestMethod: {
      type: String,
      enum: INTEREST_METHODS,
      required: true,
    },
    periods: {
      type: Number,
      required: true,
      min: 1,
    },
    totalInterestPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    totalRepaymentPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: LOAN_STATUS,
      default: 'AwaitingOnChain',
      index: true,
    },
    terms: {
      acceptedAt: { type: Date, required: true },
      termsVersion: { type: String, default: '1.0' },
      termsHash: { type: String, required: true },
      snapshot: {
        principalPaise: Number,
        annualInterestRateBps: Number,
        durationMonths: Number,
        repaymentFrequency: String,
        interestMethod: String,
        periods: Number,
        totalInterestPaise: Number,
        totalRepaymentPaise: Number,
        autoRepaymentBps: Number,
      },
    },
    autoRepayment: {
      bps: { type: Number, default: 0, min: 0, max: 10000 },
      required: { type: Boolean, default: false },
      authorized: { type: Boolean, default: false },
      authorizedAt: { type: Date },
      authorizedTxHash: { type: String, default: '' },
      authorizedBlockNumber: { type: Number },
    },
    balance: {
      principalOutstandingPaise: { type: Number, default: 0 },
      interestOutstandingPaise: { type: Number, default: 0 },
      totalRepaidPaise: { type: Number, default: 0 },
      principalRepaidPaise: { type: Number, default: 0 },
      interestPaidPaise: { type: Number, default: 0 },
      nextDueDate: { type: Date },
      overdueSince: { type: Date },
      lastPaymentAt: { type: Date },
    },
    chain: {
      contractAddress: { type: String, default: '' },
      chainId: { type: String, default: '' },
      deploymentId: { type: String, default: '' },
      onChainLoanId: { type: String, default: '' },
      createTxHash: { type: String, default: '' },
      acceptTxHash: { type: String, default: '' },
      fundTxHash: { type: String, default: '' },
      disburseTxHash: { type: String, default: '' },
      lastRepayTxHash: { type: String, default: '' },
      lastSettlementRepayTxHash: { type: String, default: '' },
      cancelTxHash: { type: String, default: '' },
      createBlockNumber: Number,
      acceptBlockNumber: Number,
      fundBlockNumber: Number,
      disburseBlockNumber: Number,
      lastRepayBlockNumber: Number,
      lastSettlementRepayBlockNumber: Number,
      cancelBlockNumber: Number,
      isMock: { type: Boolean, default: false },
      lastVerifiedAt: { type: Date },
      historicalState: {
        type: String,
        enum: ['', 'HistoricalUnverified'],
        default: '',
      },
      historicalUnverifiedAt: { type: Date },
      historicalUnverifiedReason: { type: String, default: '' },
    },
    timeline: [
      {
        action: { type: String, required: true },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        actorRole: { type: String, default: '' },
        notes: { type: String, default: '' },
        txHash: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
    isMock: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

loanSchema.index({ farmer: 1, status: 1, createdAt: -1 });
loanSchema.index({ financier: 1, status: 1, createdAt: -1 });
loanSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Loan', loanSchema);
module.exports.LOAN_STATUS = LOAN_STATUS;
module.exports.INTEREST_METHODS = INTEREST_METHODS;
module.exports.REPAYMENT_FREQUENCIES = REPAYMENT_FREQUENCIES;
