const mongoose = require('mongoose');

const OFFER_STATUS = ['Pending', 'Accepted', 'Rejected', 'Withdrawn', 'Expired'];

const INTEREST_METHODS = ['Flat', 'ReducingBalance'];
const REPAYMENT_FREQUENCIES = ['Monthly', 'Quarterly', 'Seasonal', 'Harvest'];

const loanOfferSchema = new mongoose.Schema(
  {
    offerId: {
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
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Offer amount must be an integer number of paise',
      },
    },
    annualInterestRateBps: {
      type: Number,
      required: true,
      min: 0,
      max: 10000,
      validate: {
        validator: Number.isInteger,
        message: 'Interest rate must be an integer number of basis points',
      },
    },
    durationMonths: {
      type: Number,
      required: true,
      min: 1,
      max: 120,
      validate: {
        validator: Number.isInteger,
        message: 'Duration must be a whole number of months',
      },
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
    autoRepaymentBps: {
      type: Number,
      default: 0,
      min: 0,
      max: 10000,
      validate: {
        validator: Number.isInteger,
        message: 'Automatic repayment percentage must be an integer number of basis points',
      },
    },
    processingFeePaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Processing fee must be an integer number of paise',
      },
    },
    conditions: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    validUntil: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: OFFER_STATUS,
      default: 'Pending',
      index: true,
    },
    quote: {
      periods: { type: Number, required: true },
      periodsPerYear: { type: Number, required: true },
      periodicRateBps: { type: Number, required: true },
      totalInterestPaise: { type: Number, required: true },
      totalRepaymentPaise: { type: Number, required: true },
      averageInstallmentPaise: { type: Number, required: true },
    },
    healthScore: {
      snapshot: { type: mongoose.Schema.Types.ObjectId, ref: 'FinancialHealthScore' },
      score: { type: Number, min: 0, max: 100 },
      band: { type: String, default: 'InsufficientData' },
    },
    decision: {
      status: { type: String, enum: ['', 'Accepted', 'Rejected', 'Withdrawn', 'Expired'], default: '' },
      reason: { type: String, trim: true, maxlength: 1000, default: '' },
      actedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      actedAt: { type: Date },
    },
  },
  { timestamps: true }
);

loanOfferSchema.index({ application: 1, status: 1 });
loanOfferSchema.index({ financier: 1, status: 1, createdAt: -1 });
loanOfferSchema.index({ farmer: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('LoanOffer', loanOfferSchema);
module.exports.OFFER_STATUS = OFFER_STATUS;
module.exports.INTEREST_METHODS = INTEREST_METHODS;
module.exports.REPAYMENT_FREQUENCIES = REPAYMENT_FREQUENCIES;
