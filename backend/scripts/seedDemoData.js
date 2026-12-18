/**
 * AgriChain demo data seeder (additive + idempotent).
 *
 * Safety guarantees:
 *   - Never deletes, drops, or resets anything.
 *   - Only inserts records under the demo namespace:
 *       users:  *@demo.agrichain.local
 *       batches: DEMO-BATCH-*
 *   - Refuses to run against MongoDB Atlas unless ALLOW_ATLAS=1 is set.
 *   - Re-running is a no-op for records that already exist (matched by email/batchId).
 *
 * This seeder only writes to MongoDB. It does NOT send any blockchain transaction
 * and does NOT use private keys. Batch blockchain hashes are clearly-marked mock
 * values (`demo-mock-tx-*`) and are NOT on-chain.
 *
 * Usage (local database only):
 *   $env:MONGODB_URI='mongodb://127.0.0.1:27017/agrichain-demo'
 *   node backend/scripts/seedDemoData.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const User = require('../models/User');
const Batch = require('../models/Batch');
const qrService = require('../services/qrService');

const DEMO_DOMAIN = 'demo.agrichain.local';
const DEMO_PASSWORD = 'Demo@12345';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';
const DEMO_CONTRACT = process.env.CONTRACT_ADDRESS || 'mock-contract';

const email = (handle) => `${handle}@${DEMO_DOMAIN}`;

// Deterministic wallet per email so reruns reuse the exact same addresses.
const demoWallet = (handle) => {
  const hash = ethers.keccak256(ethers.toUtf8Bytes(`agrichain-demo|${email(handle)}`));
  return '0x' + hash.slice(2).slice(-40);
};

const past = (iso) => new Date(iso);

const DEMO_USERS = [
  {
    handle: 'ramesh.patil',
    name: 'Ramesh Patil',
    role: 'Farmer',
    phoneNumber: '+919822011001',
    organization: 'Patil Farms',
    farmerProfile: {
      fullName: 'Ramesh Patil',
      mobileNumber: '+919822011001',
      aadhaarNumber: '234512789012',
      licenseNumber: 'MH-AGRI-2019-0011',
      issuingAuthority: 'Maharashtra Agriculture Dept.',
      issueDate: past('2019-06-01'),
      expiryDate: past('2029-06-01'),
      farmLocation: 'Nashik, Maharashtra',
      landArea: '12 acres',
      cropType: 'Wheat, Cotton, Mango',
      licenseStatus: 'Verified',
    },
  },
  {
    handle: 'lakshmi.reddy',
    name: 'Lakshmi Reddy',
    role: 'Farmer',
    phoneNumber: '+919848022002',
    organization: 'Reddy Agro Farms',
    farmerProfile: {
      fullName: 'Lakshmi Reddy',
      mobileNumber: '+919848022002',
      aadhaarNumber: '345623890123',
      licenseNumber: 'TS-AGRI-2020-0042',
      issuingAuthority: 'Telangana Agriculture Dept.',
      issueDate: past('2020-02-15'),
      expiryDate: past('2030-02-15'),
      farmLocation: 'Warangal, Telangana',
      landArea: '20 acres',
      cropType: 'Rice, Tomato, Turmeric',
      licenseStatus: 'Verified',
    },
  },
  {
    handle: 'arjun.mehta',
    name: 'Arjun Mehta',
    role: 'Distributor',
    phoneNumber: '+919823033003',
    organization: 'Mehta AgriDistribution Pvt Ltd',
    distributorProfile: {
      organizationName: 'Mehta AgriDistribution Pvt Ltd',
      licenseNumber: 'MH-DIST-2018-0077',
      issuingAuthority: 'FSSAI / Maharashtra',
      role: 'Distributor',
    },
  },
  {
    handle: 'kavita.nair',
    name: 'Kavita Nair',
    role: 'Distributor',
    phoneNumber: '+919846044004',
    organization: 'Nair Traders',
    distributorProfile: {
      organizationName: 'Nair Traders',
      licenseNumber: 'KL-DIST-2021-0033',
      issuingAuthority: 'FSSAI / Kerala',
      role: 'Distributor',
    },
  },
  {
    handle: 'ganesh.yadav',
    name: 'Ganesh Yadav',
    role: 'Transport',
    phoneNumber: '+919826055005',
    organization: 'Yadav Logistics',
  },
  {
    handle: 'suresh.kumar',
    name: 'Suresh Kumar',
    role: 'Transport',
    phoneNumber: '+919817066006',
    organization: 'Kumar Freight Carriers',
  },
  {
    handle: 'priya.sharma',
    name: 'Priya Sharma',
    role: 'Retailer',
    phoneNumber: '+919829077007',
    organization: 'Sharma Fresh Mart',
  },
  {
    handle: 'mohammed.imran',
    name: 'Mohammed Imran',
    role: 'Retailer',
    phoneNumber: '+919840088008',
    organization: 'Imran Grocers',
  },
  {
    handle: 'ananya.iyer',
    name: 'Ananya Iyer',
    role: 'Consumer',
    phoneNumber: '+919845099009',
    organization: 'Individual Consumer',
  },
  {
    handle: 'rahul.verma',
    name: 'Rahul Verma',
    role: 'Consumer',
    phoneNumber: '+919810011010',
    organization: 'Individual Consumer',
  },
];

const buildPayments = (price, paid) => {
  const baseline = () => ({
    farmer: { status: 'Pending', amount: price },
    transport: { status: 'Pending', amount: Math.round(price * 0.15) },
    distributor: { status: 'Pending', amount: price },
  });
  if (!paid) return baseline();
  return {
    farmer: { status: 'Paid', amount: price },
    transport: { status: 'Paid', amount: Math.round(price * 0.15) },
    distributor: { status: 'Paid', amount: price },
  };
};

const DEMO_BATCHES = [
  {
    batchId: 'DEMO-BATCH-001',
    productName: 'Rice (Paddy)',
    quantity: 1200,
    unit: 'kg',
    price: 28000,
    farmer: 'lakshmi.reddy',
    owner: 'lakshmi.reddy',
    ownerRole: 'Farmer',
    status: 'Created',
    location: 'Warangal, Telangana',
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'lakshmi.reddy', at: '2026-09-01T06:00:00Z' },
    ],
  },
  {
    batchId: 'DEMO-BATCH-002',
    productName: 'Wheat',
    quantity: 2,
    unit: 'tons',
    price: 45000,
    farmer: 'ramesh.patil',
    owner: 'ganesh.yadav',
    ownerRole: 'Transport',
    status: 'Assigned to Transport',
    location: 'Nashik, Maharashtra',
    deliveryAddress: 'Pune APMC Market, Maharashtra',
    transportAssignment: {
      transporter: 'ganesh.yadav',
      assignedBy: 'arjun.mehta',
      assignedByRole: 'Distributor',
      location: 'Nashik, Maharashtra',
      notes: 'Handle with care - dry storage',
      deliveryAddress: 'Pune APMC Market, Maharashtra',
      assignedAt: '2026-09-03T08:30:00Z',
    },
    transportDetails: {
      vehicleNumber: 'MH-15-GH-4521',
      driverName: 'Ganesh Yadav',
      transportCompany: 'Yadav Logistics',
      contactNumber: '+919826055005',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'ramesh.patil', at: '2026-09-02T06:00:00Z' },
      { status: 'Assigned to Transport', message: 'Batch assigned to transporter Ganesh Yadav', by: 'arjun.mehta', at: '2026-09-03T08:30:00Z' },
    ],
  },
  {
    batchId: 'DEMO-BATCH-003',
    productName: 'Cotton',
    quantity: 800,
    unit: 'kg',
    price: 62000,
    farmer: 'ramesh.patil',
    owner: 'ganesh.yadav',
    ownerRole: 'Transport',
    status: 'In Transit',
    location: 'Pune, Maharashtra',
    dispatchTime: '2026-09-04T09:00:00Z',
    expectedDelivery: '2026-09-06T18:00:00Z',
    gpsTracking: [
      { latitude: 19.9975, longitude: 73.7898, location: 'Nashik, Maharashtra', timestamp: '2026-09-04T09:00:00Z' },
      { latitude: 19.2183, longitude: 72.9781, location: 'Thane, Maharashtra', timestamp: '2026-09-05T12:30:00Z' },
      { latitude: 18.5204, longitude: 73.8567, location: 'Pune, Maharashtra', timestamp: '2026-09-06T10:15:00Z' },
    ],
    transportDetails: {
      vehicleNumber: 'MH-04-KL-8890',
      driverName: 'Suresh Kumar',
      transportCompany: 'Kumar Freight Carriers',
      contactNumber: '+919817066006',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'ramesh.patil', at: '2026-09-02T07:00:00Z' },
      { status: 'In Transit', message: 'Picked up and dispatched', by: 'ganesh.yadav', at: '2026-09-04T09:00:00Z' },
    ],
  },
  {
    batchId: 'DEMO-BATCH-004',
    productName: 'Tomato',
    quantity: 500,
    unit: 'kg',
    price: 15000,
    farmer: 'lakshmi.reddy',
    owner: 'priya.sharma',
    ownerRole: 'Retailer',
    status: 'Accepted by Retailer',
    location: 'Jaipur, Rajasthan',
    deliveryAddress: 'Sharma Fresh Mart, Jaipur',
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'lakshmi.reddy', at: '2026-09-03T05:30:00Z' },
      { status: 'In Transit', message: 'Dispatched to retailer', by: 'suresh.kumar', at: '2026-09-04T07:45:00Z' },
      { status: 'Accepted by Retailer', message: 'Received in good condition', by: 'priya.sharma', at: '2026-09-05T14:20:00Z' },
    ],
  },
  {
    batchId: 'DEMO-BATCH-005',
    productName: 'Mango (Alphonso)',
    quantity: 3,
    unit: 'tons',
    price: 90000,
    farmer: 'ramesh.patil',
    owner: 'ganesh.yadav',
    ownerRole: 'Transport',
    status: 'Delivered',
    location: 'Mumbai, Maharashtra',
    deliveryAddress: 'Vashi APMC, Navi Mumbai',
    dispatchTime: '2026-09-05T06:00:00Z',
    deliveredAt: '2026-09-06T17:40:00Z',
    deliveryProof: {
      recipientName: 'Mohammed Imran',
      signature: 'M. Imran (demo)',
      notes: 'Delivered in temperature-controlled truck',
      deliveredBy: 'ganesh.yadav',
      deliveredAt: '2026-09-06T17:40:00Z',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'ramesh.patil', at: '2026-09-04T05:00:00Z' },
      { status: 'In Transit', message: 'Dispatched from Nashik', by: 'ganesh.yadav', at: '2026-09-05T06:00:00Z' },
      { status: 'Delivered', message: 'Delivered to Mohammed Imran', by: 'ganesh.yadav', at: '2026-09-06T17:40:00Z' },
    ],
  },
  {
    batchId: 'DEMO-BATCH-006',
    productName: 'Turmeric',
    quantity: 4,
    unit: 'tons',
    price: 120000,
    farmer: 'lakshmi.reddy',
    owner: 'priya.sharma',
    ownerRole: 'Retailer',
    status: 'Completed',
    location: 'Jaipur, Rajasthan',
    deliveryAddress: 'Sharma Fresh Mart, Jaipur',
    paid: true,
    paymentHistory: [
      { stage: 'farmer', amount: 120000, by: 'arjun.mehta', byRole: 'Distributor', to: 'lakshmi.reddy', toRole: 'Farmer', at: '2026-09-10T10:00:00Z' },
      { stage: 'transport', amount: 18000, by: 'arjun.mehta', byRole: 'Distributor', to: 'ganesh.yadav', toRole: 'Transport', at: '2026-09-11T10:00:00Z' },
      { stage: 'distributor', amount: 120000, by: 'priya.sharma', byRole: 'Retailer', to: 'arjun.mehta', toRole: 'Distributor', at: '2026-09-12T10:00:00Z' },
    ],
    qualityRecord: { by: 'arjun.mehta', at: '2026-09-10T09:30:00Z' },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'lakshmi.reddy', at: '2026-09-07T05:00:00Z' },
      { status: 'In Transit', message: 'Dispatched to distributor', by: 'ganesh.yadav', at: '2026-09-08T07:00:00Z' },
      { status: 'Accepted by Retailer', message: 'Received by retailer', by: 'priya.sharma', at: '2026-09-09T15:00:00Z' },
      { status: 'Completed', message: 'Payment completed from Retailer to Distributor', by: 'priya.sharma', at: '2026-09-12T10:00:00Z' },
    ],
  },
];

async function ensureUser(def) {
  const userEmail = email(def.handle);
  const existing = await User.findOne({ email: userEmail });
  if (existing) {
    return { doc: existing, created: false, conflict: null };
  }

  const walletAddress = demoWallet(def.handle);
  const walletTaken = await User.findOne({ walletAddress });
  if (walletTaken) {
    return { doc: null, created: false, conflict: `wallet ${walletAddress.slice(0, 10)}... already used by a non-demo user` };
  }

  const doc = await User.create({
    name: def.name,
    email: userEmail,
    password: DEMO_PASSWORD,
    walletAddress,
    role: def.role,
    phoneNumber: def.phoneNumber,
    organization: def.organization,
    farmerProfile: def.farmerProfile,
    distributorProfile: def.distributorProfile,
  });

  return { doc, created: true, conflict: null };
}

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not set. Refusing to run.');
    process.exit(1);
  }

  const looksRemote = /mongodb\+srv/i.test(uri) || /mongodb\.net/i.test(uri);
  if (looksRemote && process.env.ALLOW_ATLAS !== '1') {
    console.error('Refusing to seed a remote/Atlas database. Set ALLOW_ATLAS=1 to override explicitly.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log(`Connected to database host: ${mongoose.connection.host}`);

  const usersByHandle = {};
  let usersCreated = 0;
  const conflicts = [];

  for (const def of DEMO_USERS) {
    const result = await ensureUser(def);
    if (result.conflict) {
      conflicts.push(`${email(def.handle)}: ${result.conflict}`);
      continue;
    }
    usersByHandle[def.handle] = result.doc._id;
    if (result.created) usersCreated += 1;
  }

  const idOf = (handle) => {
    const id = usersByHandle[handle];
    if (!id) throw new Error(`Demo user not available: ${handle}`);
    return id;
  };

  let batchesCreated = 0;
  for (const def of DEMO_BATCHES) {
    const existing = await Batch.findOne({ batchId: def.batchId });
    if (existing) continue;

    const qrCode = await qrService.generateBatchQR(def.batchId, DEMO_CONTRACT);
    const tx = `demo-mock-tx-${def.batchId}`;

    const batchDoc = {
      batchId: def.batchId,
      productName: def.productName,
      quantity: def.quantity,
      unit: def.unit,
      price: def.price,
      quantitySold: def.status === 'Completed' ? def.quantity : 0,
      farmer: idOf(def.farmer),
      currentOwner: idOf(def.owner),
      currentOwnerRole: def.ownerRole,
      ipfsHash: `QmDEMO${def.batchId.replace(/-/g, '')}`,
      qrCode,
      qrCodeUrl: `${FRONTEND_URL}/batch/${def.batchId}`,
      blockchainTxHash: tx,
      status: def.status,
      location: def.location,
      deliveryAddress: def.deliveryAddress || '',
      dispatchTime: def.dispatchTime ? new Date(def.dispatchTime) : undefined,
      expectedDelivery: def.expectedDelivery ? new Date(def.expectedDelivery) : undefined,
      deliveredAt: def.deliveredAt ? new Date(def.deliveredAt) : undefined,
      gpsTracking: (def.gpsTracking || []).map((p) => ({
        latitude: p.latitude,
        longitude: p.longitude,
        location: p.location,
        timestamp: new Date(p.timestamp),
      })),
      transportDetails: def.transportDetails || undefined,
      statusHistory: def.history.map((h) => ({
        status: h.status,
        message: h.message,
        blockchainHash: tx,
        updatedBy: idOf(h.by),
        timestamp: new Date(h.at),
      })),
      payments: buildPayments(def.price, Boolean(def.paid)),
    };

    if (def.transportAssignment) {
      batchDoc.transportAssignment = {
        transporter: idOf(def.transportAssignment.transporter),
        transporterAddress: demoWallet(def.transportAssignment.transporter),
        transporterName: DEMO_USERS.find((u) => u.handle === def.transportAssignment.transporter).name,
        assignedBy: idOf(def.transportAssignment.assignedBy),
        assignedByRole: def.transportAssignment.assignedByRole,
        location: def.transportAssignment.location,
        notes: def.transportAssignment.notes,
        deliveryAddress: def.transportAssignment.deliveryAddress,
        transactionHash: tx,
        assignedAt: new Date(def.transportAssignment.assignedAt),
        exists: true,
      };
    }

    if (def.deliveryProof) {
      batchDoc.deliveryProof = {
        recipientName: def.deliveryProof.recipientName,
        signature: def.deliveryProof.signature,
        notes: def.deliveryProof.notes,
        deliveredBy: idOf(def.deliveryProof.deliveredBy),
        deliveredAt: new Date(def.deliveryProof.deliveredAt),
      };
    }

    if (def.paid) {
      const order = (stage) => `demo_order_${stage}_${def.batchId}`;
      batchDoc.payments.farmer = { ...batchDoc.payments.farmer, status: 'Paid', orderId: order('farmer'), paymentId: `demo_pay_farmer_${def.batchId}`, signature: 'demo_signature', paidBy: idOf('arjun.mehta'), paidTo: idOf('lakshmi.reddy'), paidAt: new Date('2026-09-10T10:00:00Z'), paymentMethod: 'Mock Payment' };
      batchDoc.payments.transport = { ...batchDoc.payments.transport, status: 'Paid', orderId: order('transport'), paymentId: `demo_pay_transport_${def.batchId}`, signature: 'demo_signature', paidBy: idOf('arjun.mehta'), paidTo: idOf('ganesh.yadav'), paidAt: new Date('2026-09-11T10:00:00Z'), paymentMethod: 'Mock Payment' };
      batchDoc.payments.distributor = { ...batchDoc.payments.distributor, status: 'Paid', orderId: order('distributor'), paymentId: `demo_pay_distributor_${def.batchId}`, signature: 'demo_signature', paidBy: idOf('priya.sharma'), paidTo: idOf('arjun.mehta'), paidAt: new Date('2026-09-12T10:00:00Z'), paymentMethod: 'Mock Payment' };
      batchDoc.paymentHistory = def.paymentHistory.map((p) => ({
        stage: p.stage,
        amount: p.amount,
        orderId: order(p.stage),
        paymentId: `demo_pay_${p.stage}_${def.batchId}`,
        signature: 'demo_signature',
        paidBy: idOf(p.by),
        paidByRole: p.byRole,
        paidTo: idOf(p.to),
        paidToRole: p.toRole,
        paymentMethod: 'Mock Payment',
        paidAt: new Date(p.at),
      }));
    }

    if (def.qualityRecord) {
      batchDoc.qualityRecords = [
        {
          ipfsHash: `QmDEMOQUALITY${def.batchId.replace(/-/g, '')}`,
          recordedBy: idOf(def.qualityRecord.by),
          timestamp: new Date(def.qualityRecord.at),
        },
      ];
    }

    await Batch.create(batchDoc);
    batchesCreated += 1;
  }

  // Verification
  const roleCounts = await User.aggregate([
    { $match: { email: { $regex: `@${DEMO_DOMAIN.replace('.', '\\.')}$` } } },
    { $group: { _id: '$role', n: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  const demoBatchCount = await Batch.countDocuments({ batchId: { $regex: '^DEMO-BATCH-' } });
  const totalUsers = await User.countDocuments();
  const totalBatches = await Batch.countDocuments();

  console.log('');
  console.log(`Demo users created this run: ${usersCreated}`);
  console.log(`Demo batches created this run: ${batchesCreated}`);
  console.log(`Demo users in DB by role: ${roleCounts.map((r) => `${r._id}=${r.n}`).join(', ')}`);
  console.log(`Demo batches in DB: ${demoBatchCount}`);
  console.log(`Database totals -> users: ${totalUsers}, batches: ${totalBatches}`);
  if (conflicts.length) {
    console.log('Warnings:');
    conflicts.forEach((c) => console.log(`  - ${c}`));
  }
  console.log('');
  console.log('NOTE: Batch blockchain hashes are mock values (demo-mock-tx-*). Nothing was written on-chain.');

  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error('Seed failed:', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
