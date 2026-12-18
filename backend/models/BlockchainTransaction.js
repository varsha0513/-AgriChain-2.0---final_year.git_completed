const mongoose = require('mongoose');

/**
 * Central record of blockchain transaction references across entities.
 * Helps keep a verifiable audit trail separate from business documents.
 */
const blockchainTransactionSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: ['Product', 'Order', 'Payment', 'Shipment', 'Batch', 'CropSale', 'Loan'],
      required: true,
      index: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      index: true,
    },
    entityRef: { type: String, default: '' },
    action: { type: String, default: '' },
    txHash: { type: String, default: '' },
    contractAddress: { type: String, default: '' },
    chainId: { type: String, default: '' },
    deploymentId: { type: String, default: '' },
    blockNumber: { type: Number },
    status: {
      type: String,
      enum: ['Pending', 'Confirmed', 'Failed'],
      default: 'Pending',
      index: true,
    },
    isMock: { type: Boolean, default: false },
    verificationState: {
      type: String,
      enum: ['Verified', 'HistoricalUnverified'],
      default: 'Verified',
    },
    historicalUnverifiedAt: { type: Date },
    historicalUnverifiedReason: { type: String, default: '' },
    gasUsed: { type: String, default: '' },
    payload: { type: mongoose.Schema.Types.Mixed },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('BlockchainTransaction', blockchainTransactionSchema);
