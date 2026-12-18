const mongoose = require('mongoose');

const ORDER_STATUS = [
  'Pending',
  'Payment Locked',
  'Confirmed',
  'Shipped',
  'In Transit',
  'Delivered',
  'Delivery Confirmed',
  'Payment Released',
  'Completed',
  'Cancelled',
  'Disputed',
  'Refunded',
];

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    clientRequestId: {
      type: String,
      default: undefined,
    },
    buyer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: {
      type: String,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Quantity must be at least 1'],
    },
    unit: {
      type: String,
      default: 'kg',
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    shippingAddress: {
      name: { type: String, trim: true },
      phone: { type: String, trim: true },
      line1: { type: String, trim: true },
      line2: { type: String, trim: true },
      city: { type: String, trim: true },
      state: { type: String, trim: true },
      pincode: { type: String, trim: true },
      country: { type: String, default: 'India' },
    },
    status: {
      type: String,
      enum: ORDER_STATUS,
      default: 'Pending',
      index: true,
    },
    statusHistory: [
      {
        status: String,
        message: String,
        updatedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        updatedByRole: String,
        timestamp: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    escrow: {
      escrowOrderId: { type: String, default: '' },
      txHash: { type: String, default: '' },
      releaseTxHash: { type: String, default: '' },
      refundTxHash: { type: String, default: '' },
      contractAddress: { type: String, default: '' },
      chainId: { type: String, default: '' },
      deploymentId: { type: String, default: '' },
      lockedAt: { type: Date },
      releasedAt: { type: Date },
      isMock: { type: Boolean, default: false },
      historicalState: {
        type: String,
        enum: ['', 'HistoricalUnverified'],
        default: '',
      },
      historicalUnverifiedAt: { type: Date },
      historicalUnverifiedReason: { type: String, default: '' },
    },
    shipment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shipment',
    },
    delivery: {
      confirmedAt: { type: Date },
      confirmedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      receivedOk: { type: Boolean },
      evidence: { type: String, default: '' },
      notes: { type: String, default: '' },
      isDisputed: { type: Boolean, default: false },
      disputeReason: { type: String, default: '' },
    },
    dispute: {
      isOpen: { type: Boolean, default: false },
      reason: { type: String, default: '' },
      evidence: { type: String, default: '' },
      raisedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      raisedAt: { type: Date },
      disputeTxHash: { type: String, default: '' },
      resolution: {
        type: String,
        enum: ['', 'Refunded', 'ReleasedToSeller'],
        default: '',
      },
      resolutionTxHash: { type: String, default: '' },
      resolvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      resolvedAt: { type: Date },
      resolutionNotes: { type: String, default: '' },
    },
    blockchain: {
      txHash: { type: String, default: '' },
      contractAddress: { type: String, default: '' },
      chainId: { type: String, default: '' },
      isMock: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ createdAt: -1 });
orderSchema.index({ clientRequestId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Order', orderSchema);
module.exports.ORDER_STATUS = ORDER_STATUS;
