const mongoose = require('mongoose');

const financeNotificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    recipientRole: {
      type: String,
      enum: ['Farmer', 'Financier', 'Admin'],
      required: true,
    },
    type: {
      type: String,
      enum: [
        'ApplicationSubmitted',
        'ApplicationReview',
        'OfferReceived',
        'OfferAccepted',
        'OfferRejected',
        'LoanOnChain',
        'LoanAccepted',
        'LoanFunded',
        'LoanDisbursed',
        'LoanRepayment',
        'RepaymentReceived',
        'LoanCompleted',
        'InstallmentDue',
        'InstallmentOverdue',
        'FinancierVerification',
        'ConsentUpdated',
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    link: {
      type: String,
      default: '',
    },
    relatedEntity: {
      type: { type: String, default: '' },
      id: { type: mongoose.Schema.Types.ObjectId },
    },
    readAt: {
      type: Date,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true }
);

financeNotificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('FinanceNotification', financeNotificationSchema);
