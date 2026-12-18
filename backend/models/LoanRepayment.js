const mongoose = require('mongoose');

const REPAYMENT_SOURCES = ['Manual', 'Settlement'];

const loanRepaymentSchema = new mongoose.Schema(
  {
    loan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Loan',
      required: true,
      index: true,
    },
    cropSale: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CropSale',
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
    loanId: { type: String, required: true, index: true },
    saleId: { type: String, default: '', index: true },
    source: {
      type: String,
      enum: REPAYMENT_SOURCES,
      required: true,
      index: true,
    },
    txHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    amountPaise: { type: Number, required: true, min: 0 },
    principalPortionPaise: { type: Number, required: true, min: 0 },
    interestPortionPaise: { type: Number, required: true, min: 0 },
    principalOutstandingPaise: { type: Number, required: true, min: 0 },
    interestOutstandingPaise: { type: Number, required: true, min: 0 },
    totalRepaidPaise: { type: Number, required: true, min: 0 },
    contractAddress: { type: String, default: '' },
    chainId: { type: String, default: '' },
    deploymentId: { type: String, default: '' },
    blockNumber: { type: Number },
    paidAt: { type: Date, required: true },
  },
  { timestamps: true }
);

loanRepaymentSchema.index({ loan: 1, paidAt: -1 });
loanRepaymentSchema.index({ financier: 1, paidAt: -1 });
loanRepaymentSchema.index({ farmer: 1, paidAt: -1 });

module.exports = mongoose.model('LoanRepayment', loanRepaymentSchema);
module.exports.REPAYMENT_SOURCES = REPAYMENT_SOURCES;
