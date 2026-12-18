const mongoose = require('mongoose');

const shipmentSchema = new mongoose.Schema(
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
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    carrier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    carrierName: { type: String, default: '' },
    status: {
      type: String,
      enum: ['Pending', 'Dispatched', 'In Transit', 'Out for Delivery', 'Delivered', 'Failed'],
      default: 'Pending',
      index: true,
    },
    vehicleNumber: { type: String, default: '' },
    driverName: { type: String, default: '' },
    contactNumber: { type: String, default: '' },
    trackingReference: { type: String, default: '' },
    dispatchDate: { type: Date },
    expectedDelivery: { type: Date },
    deliveredAt: { type: Date },
    gpsTracking: [
      {
        latitude: Number,
        longitude: Number,
        location: String,
        accuracy: Number,
        speedMps: Number,
        heading: Number,
        source: {
          type: String,
          enum: ['device', 'manual', 'admin'],
          default: 'device',
        },
        distanceFromPreviousMeters: Number,
        suspicious: {
          type: Boolean,
          default: false,
        },
        flags: {
          type: [String],
          default: [],
        },
        recordedAt: Date,
        timestamp: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    tracking: {
      status: {
        type: String,
        enum: ['not-started', 'active', 'paused', 'stopped'],
        default: 'not-started',
        index: true,
      },
      consent: {
        type: Boolean,
        default: false,
      },
      consentAt: Date,
      consentBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      startedAt: Date,
      pausedAt: Date,
      resumedAt: Date,
      stoppedAt: Date,
      lastPingAt: Date,
      intervalSeconds: {
        type: Number,
        default: 15,
        min: 5,
        max: 3600,
      },
      note: {
        type: String,
        default:
          'Browser or device location is submitted by the assigned transporter. The server does not run continuous background tracking.',
      },
    },
    geofence: {
      enabled: {
        type: Boolean,
        default: false,
      },
      label: {
        type: String,
        default: '',
      },
      center: {
        latitude: Number,
        longitude: Number,
      },
      radiusMeters: {
        type: Number,
        min: 50,
        max: 50000,
      },
      inside: {
        type: Boolean,
        default: false,
      },
      enteredAt: Date,
      exitedAt: Date,
      lastEvaluatedAt: Date,
    },
    trackingAnalytics: {
      pingCount: {
        type: Number,
        default: 0,
      },
      distanceMeters: {
        type: Number,
        default: 0,
      },
      suspiciousPingCount: {
        type: Number,
        default: 0,
      },
      lastComputedAt: Date,
    },
    timeline: [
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
    evidence: [
      {
        fileName: String,
        fileType: String,
        fileData: String,
        url: String,
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Shipment', shipmentSchema);
