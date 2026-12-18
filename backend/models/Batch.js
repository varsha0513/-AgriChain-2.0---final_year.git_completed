const mongoose = require('mongoose');

const batchSchema = new mongoose.Schema(
  {
    batchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
    },
    price: {
      type: Number,
      default: 0,
      min: 0,
    },
    quantitySold: {
      type: Number,
      default: 0,
      min: 0,
    },
    unit: {
      type: String,
      required: true,
      enum: ['kg', 'tons', 'pieces', 'liters'],
    },
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    currentOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    currentOwnerRole: {
      type: String,
      enum: ['Farmer', 'Distributor', 'Transport', 'Retailer', 'Consumer'],
      default: 'Farmer',
    },
    ipfsHash: {
      type: String,
      required: true,
    },
    harvestDate: {
      type: Date,
    },
    origin: {
      type: String,
      trim: true,
      default: '',
    },
    qualityGrade: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    blockchain: {
      contractAddress: { type: String, default: '' },
      chainId: { type: String, default: '' },
      deploymentId: { type: String, default: '' },
      registrationTxHash: { type: String, default: '' },
      lastVerifiedAt: { type: Date },
      historicalState: {
        type: String,
        enum: ['', 'HistoricalUnverified'],
        default: '',
      },
      historicalUnverifiedAt: { type: Date },
      historicalUnverifiedReason: { type: String, default: '' },
    },
    chainEvents: [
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
    qrCode: {
      type: String, // Base64 or URL
    },
    qrCodeUrl: {
      type: String, // Public URL for scanning
    },
    blockchainTxHash: {
      type: String,
    },
    blockchainStatus: {
      type: String,
      enum: ['off-chain', 'pending', 'confirmed', 'legacy-demo'],
      default: 'off-chain',
    },
    status: {
      type: String,
      enum: [
        'Created',
        'Registered',
        'Available',
        'Assigned to Transport',
        'Picked Up', 
        'Picked from Farmer',
        'In Transit', 
        'Reached Destination',
        'Delivered to Processor',
        'Delivered to Retailer',
        'Accepted by Retailer',
        'Rejected by Retailer',
        'Delivered',
        'Final Delivery',
        'Completed'
      ],
      default: 'Created',
    },
    location: {
      type: String,
      default: '',
    },
    deliveryAddress: {
      type: String,
      default: '',
    },
    transportDetails: {
      vehicleNumber: {
        type: String,
        default: '',
      },
      driverName: {
        type: String,
        default: '',
      },
      transportCompany: {
        type: String,
        default: '',
      },
      contactNumber: {
        type: String,
        default: '',
      },
    },
    transportAssignment: {
      transporter: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      transporterAddress: {
        type: String,
        default: '',
      },
      transporterName: {
        type: String,
        default: '',
      },
      assignedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      assignedByRole: {
        type: String,
        default: 'Distributor',
      },
      location: {
        type: String,
        default: '',
      },
      notes: {
        type: String,
        default: '',
      },
      remarks: {
        type: String,
        default: '',
      },
      deliveryAddress: {
        type: String,
        default: '',
      },
      transactionHash: {
        type: String,
        default: '',
      },
      assignedAt: {
        type: Date,
      },
      exists: {
        type: Boolean,
        default: false,
      },
    },
    shipment: {
      transporter: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      transporterAddress: {
        type: String,
        default: '',
      },
      recipient: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      recipientAddress: {
        type: String,
        default: '',
      },
      status: {
        type: String,
        enum: ['', 'Assigned', 'Accepted', 'Picked Up', 'In Transit', 'Delivered', 'Received'],
        default: '',
      },
      vehicleNumber: { type: String, default: '' },
      driverName: { type: String, default: '' },
      transportCompany: { type: String, default: '' },
      contactNumber: { type: String, default: '' },
      pickupLocation: { type: String, default: '' },
      currentLocation: { type: String, default: '' },
      recipientName: { type: String, default: '' },
      receiptNotes: { type: String, default: '' },
      assignedAt: { type: Date },
      acceptedAt: { type: Date },
      pickedUpAt: { type: Date },
      deliveredAt: { type: Date },
      receivedAt: { type: Date },
      assignmentTxHash: { type: String, default: '' },
      acceptanceTxHash: { type: String, default: '' },
      pickupTxHash: { type: String, default: '' },
      deliveryTxHash: { type: String, default: '' },
      receiptTxHash: { type: String, default: '' },
    },
    payments: {
      farmer: {
        status: {
          type: String,
          enum: ['Pending', 'Order Created', 'Paid'],
          default: 'Pending',
        },
        amount: {
          type: Number,
          default: 0,
        },
        orderId: {
          type: String,
          default: '',
        },
        paymentId: {
          type: String,
          default: '',
        },
        signature: {
          type: String,
          default: '',
        },
        paidBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidTo: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidAt: {
          type: Date,
        },
        paymentMethod: {
          type: String,
          default: '',
        },
      },
      transport: {
        status: {
          type: String,
          enum: ['Pending', 'Order Created', 'Paid'],
          default: 'Pending',
        },
        amount: {
          type: Number,
          default: 0,
        },
        orderId: {
          type: String,
          default: '',
        },
        paymentId: {
          type: String,
          default: '',
        },
        signature: {
          type: String,
          default: '',
        },
        paidBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidTo: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidAt: {
          type: Date,
        },
        paymentMethod: {
          type: String,
          default: '',
        },
      },
      distributor: {
        status: {
          type: String,
          enum: ['Pending', 'Order Created', 'Paid'],
          default: 'Pending',
        },
        amount: {
          type: Number,
          default: 0,
        },
        orderId: {
          type: String,
          default: '',
        },
        paymentId: {
          type: String,
          default: '',
        },
        signature: {
          type: String,
          default: '',
        },
        paidBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidTo: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidAt: {
          type: Date,
        },
        paymentMethod: {
          type: String,
          default: '',
        },
      },
    },
    paymentHistory: [
      {
        stage: {
          type: String,
          enum: ['farmer', 'transport', 'distributor'],
        },
        amount: Number,
        orderId: String,
        paymentId: String,
        signature: String,
        paidBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidByRole: String,
        paidTo: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        paidToRole: String,
        paymentMethod: {
          type: String,
          default: '',
        },
        paidAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    dispatchTime: {
      type: Date,
    },
    expectedDelivery: {
      type: Date,
    },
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
    deliveredAt: {
      type: Date,
    },
    deliveryProof: {
      recipientName: String,
      signature: String,
      notes: String,
      proofIpfsHash: String,
      deliveredBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      deliveredAt: Date,
    },
    statusHistory: [
      {
        status: String,
        location: String,
        message: String,
        blockchainHash: String,
        updatedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        timestamp: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    qualityRecords: [
      {
        ipfsHash: String,
        recordedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        timestamp: {
          type: Date,
          default: Date.now,
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Batch', batchSchema);
