const mongoose = require('mongoose');

/**
 * Escrow payment record for a marketplace order (workflow steps 9 & 14).
 */
const paymentSchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      index: true,
    },
    orderId: {
      type: String,
      required: true,
      trim: true,
    },
    escrowOrderId: {
      type: String,
      default: '',
    },
    payer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    payee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    amountWei: {
      type: String,
      default: '',
    },
    currency: {
      type: String,
      default: 'INR',
    },
    method: {
      type: String,
      default: 'Escrow',
    },
    status: {
      type: String,
      enum: ['Initiated', 'Locked', 'Released', 'Refunded', 'Failed'],
      default: 'Initiated',
      index: true,
    },
    txHash: { type: String, default: '' },
    releaseTxHash: { type: String, default: '' },
    refundTxHash: { type: String, default: '' },
    resolution: {
      type: String,
      enum: ['', 'Released', 'Refunded'],
      default: '',
    },
    contractAddress: { type: String, default: '' },
    chainId: { type: String, default: '' },
    deploymentId: { type: String, default: '' },
    blockNumber: { type: Number },
    gasUsed: { type: String, default: '' },
    receipt: { type: mongoose.Schema.Types.Mixed },
    lockedAt: { type: Date },
    releasedAt: { type: Date },
    resolvedAt: { type: Date },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    failureReason: { type: String, default: '' },
    isMock: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Payment', paymentSchema);
