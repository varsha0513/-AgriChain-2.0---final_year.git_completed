const mongoose = require('mongoose');

const SALE_STATUS = [
  'Created',
  'Locked',
  'Disputed',
  'Released',
  'Refunded',
  'Cancelled',
];

const cropSaleSchema = new mongoose.Schema(
  {
    saleId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    batchId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: true,
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    buyer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sellerWallet: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    buyerWallet: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
    },
    unit: {
      type: String,
      required: true,
      enum: ['kg', 'tons', 'pieces', 'liters'],
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    grossAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    amountWei: {
      type: String,
      required: true,
      trim: true,
    },
    amountEth: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: SALE_STATUS,
      default: 'Created',
      index: true,
    },
    chain: {
      contractAddress: { type: String, default: '' },
      chainId: { type: String, default: '' },
      deploymentId: { type: String, default: '' },
      createTxHash: { type: String, default: '' },
      linkTxHash: { type: String, default: '' },
      lockTxHash: { type: String, default: '' },
      releaseTxHash: { type: String, default: '' },
      refundTxHash: { type: String, default: '' },
      cancelTxHash: { type: String, default: '' },
      disputeTxHash: { type: String, default: '' },
      resolveTxHash: { type: String, default: '' },
      blockNumber: { type: Number },
      lastVerifiedAt: { type: Date },
      historicalState: {
        type: String,
        enum: ['', 'HistoricalUnverified'],
        default: '',
      },
      historicalUnverifiedAt: { type: Date },
      historicalUnverifiedReason: { type: String, default: '' },
    },
    events: [
      {
        action: { type: String, required: true },
        eventName: { type: String, required: true },
        txHash: { type: String, required: true },
        blockNumber: { type: Number },
        actor: { type: String, default: '' },
        actorRole: { type: String, default: '' },
        timestamp: { type: Date },
        details: { type: mongoose.Schema.Types.Mixed },
      },
    ],
    payment: {
      payer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      payee: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      lockedAt: { type: Date },
      releasedAt: { type: Date },
      refundedAt: { type: Date },
    },
    dispute: {
      reason: { type: String, default: '' },
      raisedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      raisedAt: { type: Date },
      resolution: {
        type: String,
        enum: ['', 'ReleaseToSeller', 'RefundToBuyer'],
        default: '',
      },
      notes: { type: String, default: '' },
      resolvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      resolvedAt: { type: Date },
    },
    repayment: {
      status: {
        type: String,
        enum: ['NotApplicable', 'Pending', 'Applied', 'Skipped', 'Failed'],
        default: 'NotApplicable',
      },
      loanId: { type: String, default: '' },
      loan: { type: mongoose.Schema.Types.ObjectId, ref: 'Loan' },
      autoRepaymentBps: { type: Number, default: 0, min: 0, max: 10000 },
      amountWei: { type: String, default: '0' },
      farmerRemainderWei: { type: String, default: '0' },
      remainingOutstandingWei: { type: String, default: '0' },
      settlementId: { type: String, default: '' },
      microloanTxHash: { type: String, default: '' },
      appliedAt: { type: Date },
      syncWarning: { type: String, default: '' },
    },
    isMock: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

cropSaleSchema.index({ createdAt: -1 });
cropSaleSchema.index({ status: 1, createdAt: -1 });
cropSaleSchema.index({ batchId: 1, status: 1 });

module.exports = mongoose.model('CropSale', cropSaleSchema);
module.exports.SALE_STATUS = SALE_STATUS;
