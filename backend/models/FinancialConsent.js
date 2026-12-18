const mongoose = require('mongoose');

const CONSENT_SCOPES = [
  'FinancialProfile',
  'HealthScore',
  'Applications',
  'LoanServicing',
];

const financialConsentSchema = new mongoose.Schema(
  {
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
    scopes: [
      {
        type: String,
        enum: CONSENT_SCOPES,
      },
    ],
    status: {
      type: String,
      enum: ['Active', 'Revoked', 'Expired'],
      default: 'Active',
      index: true,
    },
    grantedAt: {
      type: Date,
      default: Date.now,
    },
    revokedAt: {
      type: Date,
    },
    expiresAt: {
      type: Date,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
  },
  { timestamps: true }
);

financialConsentSchema.index({ farmer: 1, financier: 1 }, { unique: true });
financialConsentSchema.index({ financier: 1, status: 1 });

module.exports = mongoose.model('FinancialConsent', financialConsentSchema);
module.exports.CONSENT_SCOPES = CONSENT_SCOPES;
