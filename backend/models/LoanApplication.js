const mongoose = require('mongoose');

const APPLICATION_STATUS = [
  'Submitted',
  'UnderReview',
  'OffersReceived',
  'Accepted',
  'Rejected',
  'Withdrawn',
  'Funded',
];

const LOAN_PURPOSES = [
  'SeedsAndInputs',
  'Equipment',
  'Irrigation',
  'Labour',
  'Storage',
  'Transport',
  'Other',
];

const REPAYMENT_FREQUENCIES = ['Monthly', 'Quarterly', 'Seasonal', 'Harvest'];

const loanApplicationSchema = new mongoose.Schema(
  {
    applicationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    requestedAmountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Requested amount must be an integer number of paise',
      },
    },
    purpose: {
      type: String,
      enum: LOAN_PURPOSES,
      required: true,
    },
    purposeNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    cropSeason: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    expectedSaleDate: {
      type: Date,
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
      default: 'Monthly',
    },
    status: {
      type: String,
      enum: APPLICATION_STATUS,
      default: 'Submitted',
      index: true,
    },
    healthScore: {
      snapshot: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'FinancialHealthScore',
      },
      score: { type: Number, min: 0, max: 100 },
      band: { type: String, default: 'InsufficientData' },
      computedAt: { type: Date },
    },
    consent: {
      financier: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      consentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'FinancialConsent',
      },
      grantedAt: { type: Date },
    },
    latestOffer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LoanOffer',
    },
    acceptedOffer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LoanOffer',
    },
    decision: {
      status: { type: String, enum: ['', 'Accepted', 'Rejected', 'Withdrawn'], default: '' },
      reason: { type: String, trim: true, maxlength: 1000, default: '' },
      actedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      actedAt: { type: Date },
    },
    timeline: [
      {
        action: { type: String, required: true },
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        actorRole: { type: String, default: '' },
        notes: { type: String, default: '' },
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

loanApplicationSchema.index({ farmer: 1, status: 1, createdAt: -1 });
loanApplicationSchema.index({ 'consent.financier': 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('LoanApplication', loanApplicationSchema);
module.exports.APPLICATION_STATUS = APPLICATION_STATUS;
module.exports.LOAN_PURPOSES = LOAN_PURPOSES;
module.exports.REPAYMENT_FREQUENCIES = REPAYMENT_FREQUENCIES;
