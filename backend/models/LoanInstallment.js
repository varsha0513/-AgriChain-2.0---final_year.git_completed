const mongoose = require('mongoose');

const INSTALLMENT_STATUS = ['Upcoming', 'Due', 'Partial', 'Paid', 'Overdue'];

const loanInstallmentSchema = new mongoose.Schema(
  {
    loan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Loan',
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
    installmentNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    dueDate: {
      type: Date,
      required: true,
      index: true,
    },
    principalPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    interestPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    paidAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: INSTALLMENT_STATUS,
      default: 'Upcoming',
      index: true,
    },
    paidAt: {
      type: Date,
    },
    txHash: {
      type: String,
      default: '',
    },
    verificationState: {
      type: String,
      enum: ['Verified', 'HistoricalUnverified'],
      default: 'Verified',
      index: true,
    },
    historicalUnverifiedAt: { type: Date },
    historicalUnverifiedReason: { type: String, default: '' },
    lastPaymentSource: {
      type: String,
      enum: ['', 'Manual', 'Settlement'],
      default: '',
    },
    lastSettlementSaleId: {
      type: String,
      default: '',
    },
    overdueNotifiedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

loanInstallmentSchema.index({ loan: 1, installmentNumber: 1 }, { unique: true });
loanInstallmentSchema.index({ financier: 1, dueDate: 1, status: 1 });
loanInstallmentSchema.index({ farmer: 1, dueDate: 1, status: 1 });

module.exports = mongoose.model('LoanInstallment', loanInstallmentSchema);
module.exports.INSTALLMENT_STATUS = INSTALLMENT_STATUS;
