/**
 * Additive, idempotent sample data for every local demo login.
 *
 * Creates:
 *   - extra batches for farmers, distributors, transport partners and retailers
 *   - two Seller accounts with products (one verified, one pending)
 *   - marketplace orders, shipments, escrow payments and ratings for every login
 *
 * Safety:
 *   - Never deletes or drops existing records.
 *   - Only creates records with the DEMO-ACCOUNT / DEMO-PROD / DEMO-ORDER prefixes.
 *   - Refuses remote/Atlas databases unless ALLOW_ATLAS=1.
 *   - Writes no blockchain transactions; all hashes are clearly marked demo values.
 *
 * Usage (local only):
 *   $env:MONGODB_URI='mongodb://127.0.0.1:27017/supply-chain'
 *   node backend/scripts/seedAccountSamples.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const User = require('../models/User');
const Batch = require('../models/Batch');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Shipment = require('../models/Shipment');
const Payment = require('../models/Payment');
const Rating = require('../models/Rating');
const SellerVerification = require('../models/SellerVerification');
const qrService = require('../services/qrService');

const DEMO_PASSWORD = 'Demo@12345';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@12345';
const CONTRACT = process.env.CONTRACT_ADDRESS || 'mock-contract';
const ESCROW_CONTRACT = process.env.ESCROW_CONTRACT_ADDRESS || 'mock-escrow-contract';
const CHAIN_ID = '31337';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

const at = (iso) => new Date(iso);
const walletFor = (seed) => '0x' + ethers.keccak256(ethers.toUtf8Bytes(seed)).slice(-40);
const mockTx = (seed) => `demo-mock-tx-${seed}`;

const USER_EMAILS = {
  admin: 'admin@agrichain.local',
  john: 'john@example.com',
  diana: 'diana@example.com',
  tom: 'tom@example.com',
  rita: 'rita@example.com',
  ramesh: 'ramesh.patil@demo.agrichain.local',
  lakshmi: 'lakshmi.reddy@demo.agrichain.local',
  arjun: 'arjun.mehta@demo.agrichain.local',
  kavita: 'kavita.nair@demo.agrichain.local',
  ganesh: 'ganesh.yadav@demo.agrichain.local',
  suresh: 'suresh.kumar@demo.agrichain.local',
  priya: 'priya.sharma@demo.agrichain.local',
  mohammed: 'mohammed.imran@demo.agrichain.local',
  ananya: 'ananya.iyer@demo.agrichain.local',
  rahul: 'rahul.verma@demo.agrichain.local',
};

const SELLERS = [
  {
    key: 'greenAgro',
    email: 'green.agro@demo.agrichain.local',
    name: 'Green Agro Supplies',
    organization: 'Green Agro Supplies',
    phoneNumber: '+919900112233',
    sellerProfile: {
      businessName: 'Green Agro Supplies',
      businessType: 'Input Supplier',
      gstNumber: '27ABCDE1234F1Z5',
      panNumber: 'ABCDE1234F',
      licenseNumber: 'MH-AGRI-INPUT-2024-001',
      address: 'Shop 14, APMC Yard, Nashik',
      city: 'Nashik',
      state: 'Maharashtra',
      pincode: '422003',
      contactNumber: '+919900112233',
      verificationStatus: 'Verified',
      profileCompleted: true,
      completionPercentage: 100,
    },
  },
  {
    key: 'kisanSeeds',
    email: 'kisan.seeds@demo.agrichain.local',
    name: 'Kisan Seed House',
    organization: 'Kisan Seed House',
    phoneNumber: '+919900445566',
    sellerProfile: {
      businessName: 'Kisan Seed House',
      businessType: 'Seed & Equipment Dealer',
      gstNumber: '29ABCDE5678F1Z2',
      panNumber: 'ABCDE5678F',
      licenseNumber: 'KA-SEED-2025-014',
      address: '42 Market Road, Bengaluru',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      contactNumber: '+919900445566',
      verificationStatus: 'Pending',
      profileCompleted: true,
      completionPercentage: 80,
    },
  },
];

const PRODUCTS = [
  {
    key: 'tomatoSeeds',
    productId: 'DEMO-PROD-001',
    seller: 'greenAgro',
    name: 'Hybrid Tomato Seeds',
    category: 'Seeds',
    description: 'High-yield hybrid tomato seeds suitable for greenhouse and open-field cultivation.',
    price: 450,
    unit: 'packet',
    stock: 120,
  },
  {
    key: 'organicFertilizer',
    productId: 'DEMO-PROD-002',
    seller: 'greenAgro',
    name: 'Organic NPK Fertilizer',
    category: 'Fertilizers',
    description: 'Balanced organic fertilizer for cereals, pulses and horticultural crops.',
    price: 1200,
    unit: 'bag',
    stock: 80,
  },
  {
    key: 'dripKit',
    productId: 'DEMO-PROD-003',
    seller: 'kisanSeeds',
    name: 'Drip Irrigation Kit',
    category: 'Equipment',
    description: 'One-acre drip irrigation kit with filters, pipes and emitters.',
    price: 8500,
    unit: 'pieces',
    stock: 15,
  },
  {
    key: 'neemSpray',
    productId: 'DEMO-PROD-004',
    seller: 'kisanSeeds',
    name: 'Neem Pesticide',
    category: 'Pesticides',
    description: 'Neem-based botanical pesticide for common crop pests.',
    price: 650,
    unit: 'liters',
    stock: 40,
  },
];

const BATCHES = [
  {
    batchId: 'DEMO-ACCOUNT-001',
    productName: 'Basmati Rice',
    quantity: 900,
    unit: 'kg',
    price: 42000,
    farmer: 'john',
    owner: 'john',
    ownerRole: 'Farmer',
    status: 'Created',
    location: 'Karnal, Haryana',
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'john', at: '2026-10-01T06:00:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-002',
    productName: 'Wheat (Sharbati)',
    quantity: 1500,
    unit: 'kg',
    price: 56000,
    farmer: 'john',
    owner: 'diana',
    ownerRole: 'Distributor',
    status: 'Assigned to Transport',
    location: 'Indore, Madhya Pradesh',
    deliveryAddress: 'Rita Retail Hub, Bhopal',
    transport: {
      transporter: 'tom',
      assignedBy: 'diana',
      assignedByRole: 'Distributor',
      location: 'Indore, Madhya Pradesh',
      notes: 'Keep dry and store in a ventilated truck.',
      deliveryAddress: 'Rita Retail Hub, Bhopal',
      assignedAt: '2026-10-03T08:30:00Z',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'john', at: '2026-10-02T06:00:00Z' },
      { status: 'Assigned to Transport', message: 'Assigned to Tom Transport', by: 'diana', at: '2026-10-03T08:30:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-003',
    productName: 'Soybean',
    quantity: 2,
    unit: 'tons',
    price: 64000,
    farmer: 'ramesh',
    owner: 'tom',
    ownerRole: 'Transport',
    status: 'In Transit',
    location: 'Nagpur, Maharashtra',
    deliveryAddress: 'Rita Retail Hub, Bhopal',
    transport: {
      transporter: 'tom',
      assignedBy: 'arjun',
      assignedByRole: 'Distributor',
      location: 'Nagpur, Maharashtra',
      notes: 'Moisture-sensitive consignment.',
      deliveryAddress: 'Rita Retail Hub, Bhopal',
      assignedAt: '2026-10-04T07:00:00Z',
    },
    gpsTracking: [
      { latitude: 21.1458, longitude: 79.0882, location: 'Nagpur, Maharashtra', timestamp: '2026-10-04T07:15:00Z' },
      { latitude: 21.7645, longitude: 78.5351, location: 'Betul, Madhya Pradesh', timestamp: '2026-10-05T11:30:00Z' },
    ],
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'ramesh', at: '2026-10-03T06:00:00Z' },
      { status: 'Assigned to Transport', message: 'Assigned to Tom Transport', by: 'arjun', at: '2026-10-04T07:00:00Z' },
      { status: 'In Transit', message: 'Vehicle departed Nagpur', by: 'tom', at: '2026-10-04T07:15:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-004',
    productName: 'Onion',
    quantity: 800,
    unit: 'kg',
    price: 36000,
    farmer: 'lakshmi',
    owner: 'rita',
    ownerRole: 'Retailer',
    status: 'Accepted by Retailer',
    location: 'Nashik, Maharashtra',
    deliveryAddress: 'Rita Retail Hub, Bhopal',
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'lakshmi', at: '2026-10-05T05:30:00Z' },
      { status: 'In Transit', message: 'Dispatched to retailer', by: 'ganesh', at: '2026-10-06T08:00:00Z' },
      { status: 'Accepted by Retailer', message: 'Received in good condition', by: 'rita', at: '2026-10-07T14:20:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-005',
    productName: 'Groundnut',
    quantity: 1200,
    unit: 'kg',
    price: 48000,
    farmer: 'john',
    owner: 'kavita',
    ownerRole: 'Distributor',
    status: 'Assigned to Transport',
    location: 'Junagadh, Gujarat',
    deliveryAddress: 'Priya Fresh Mart, Jaipur',
    transport: {
      transporter: 'suresh',
      assignedBy: 'kavita',
      assignedByRole: 'Distributor',
      location: 'Junagadh, Gujarat',
      notes: 'Load after quality inspection.',
      deliveryAddress: 'Priya Fresh Mart, Jaipur',
      assignedAt: '2026-10-08T09:00:00Z',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'john', at: '2026-10-07T06:00:00Z' },
      { status: 'Assigned to Transport', message: 'Assigned to Kumar Freight Carriers', by: 'kavita', at: '2026-10-08T09:00:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-006',
    productName: 'Chilli (Red)',
    quantity: 600,
    unit: 'kg',
    price: 52000,
    farmer: 'ramesh',
    owner: 'mohammed',
    ownerRole: 'Retailer',
    status: 'Delivered',
    location: 'Guntur, Andhra Pradesh',
    deliveryAddress: 'Imran Grocers, Hyderabad',
    deliveredAt: '2026-10-10T17:45:00Z',
    deliveryProof: {
      recipientName: 'Mohammed Imran',
      signature: 'M. Imran (demo)',
      notes: 'Delivered in dry storage truck.',
      deliveredBy: 'suresh',
      deliveredAt: '2026-10-10T17:45:00Z',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'ramesh', at: '2026-10-08T06:00:00Z' },
      { status: 'In Transit', message: 'Dispatched from Guntur', by: 'suresh', at: '2026-10-09T07:00:00Z' },
      { status: 'Delivered', message: 'Delivered to Imran Grocers', by: 'suresh', at: '2026-10-10T17:45:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-007',
    productName: 'Coffee Beans',
    quantity: 1,
    unit: 'tons',
    price: 68000,
    farmer: 'lakshmi',
    owner: 'ganesh',
    ownerRole: 'Transport',
    status: 'In Transit',
    location: 'Chikmagalur, Karnataka',
    deliveryAddress: 'Sharma Fresh Mart, Jaipur',
    transport: {
      transporter: 'ganesh',
      assignedBy: 'arjun',
      assignedByRole: 'Distributor',
      location: 'Chikmagalur, Karnataka',
      notes: 'Maintain dry conditions.',
      deliveryAddress: 'Sharma Fresh Mart, Jaipur',
      assignedAt: '2026-10-09T07:30:00Z',
    },
    gpsTracking: [
      { latitude: 13.3161, longitude: 75.772, location: 'Chikmagalur, Karnataka', timestamp: '2026-10-09T07:45:00Z' },
      { latitude: 14.2251, longitude: 76.3985, location: 'Chitradurga, Karnataka', timestamp: '2026-10-10T12:00:00Z' },
    ],
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'lakshmi', at: '2026-10-08T05:30:00Z' },
      { status: 'Assigned to Transport', message: 'Assigned to Yadav Logistics', by: 'arjun', at: '2026-10-09T07:30:00Z' },
      { status: 'In Transit', message: 'Vehicle departed Chikmagalur', by: 'ganesh', at: '2026-10-09T07:45:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-008',
    productName: 'Pomegranate',
    quantity: 700,
    unit: 'kg',
    price: 75000,
    farmer: 'john',
    owner: 'priya',
    ownerRole: 'Retailer',
    status: 'Completed',
    location: 'Solapur, Maharashtra',
    deliveryAddress: 'Sharma Fresh Mart, Jaipur',
    paid: true,
    paymentHistory: [
      { stage: 'farmer', amount: 75000, by: 'kavita', byRole: 'Distributor', to: 'john', toRole: 'Farmer', at: '2026-10-12T10:00:00Z' },
      { stage: 'transport', amount: 11250, by: 'kavita', byRole: 'Distributor', to: 'ganesh', toRole: 'Transport', at: '2026-10-12T10:15:00Z' },
      { stage: 'distributor', amount: 75000, by: 'priya', byRole: 'Retailer', to: 'kavita', toRole: 'Distributor', at: '2026-10-13T11:00:00Z' },
    ],
    qualityRecord: { by: 'arjun', at: '2026-10-12T09:30:00Z' },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'john', at: '2026-10-10T05:00:00Z' },
      { status: 'In Transit', message: 'Dispatched to distributor', by: 'ganesh', at: '2026-10-11T07:00:00Z' },
      { status: 'Accepted by Retailer', message: 'Received by retailer', by: 'priya', at: '2026-10-12T09:00:00Z' },
      { status: 'Completed', message: 'Payment completed from Retailer to Distributor', by: 'priya', at: '2026-10-13T11:00:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-009',
    productName: 'Maize',
    quantity: 3,
    unit: 'tons',
    price: 54000,
    farmer: 'lakshmi',
    owner: 'arjun',
    ownerRole: 'Distributor',
    status: 'Assigned to Transport',
    location: 'Davangere, Karnataka',
    deliveryAddress: 'Imran Grocers, Hyderabad',
    transport: {
      transporter: 'suresh',
      assignedBy: 'arjun',
      assignedByRole: 'Distributor',
      location: 'Davangere, Karnataka',
      notes: 'Stack bags on pallets.',
      deliveryAddress: 'Imran Grocers, Hyderabad',
      assignedAt: '2026-10-11T08:00:00Z',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'lakshmi', at: '2026-10-10T06:00:00Z' },
      { status: 'Assigned to Transport', message: 'Assigned to Kumar Freight Carriers', by: 'arjun', at: '2026-10-11T08:00:00Z' },
    ],
  },
  {
    batchId: 'DEMO-ACCOUNT-010',
    productName: 'Grapes',
    quantity: 500,
    unit: 'kg',
    price: 85000,
    farmer: 'ramesh',
    owner: 'diana',
    ownerRole: 'Distributor',
    status: 'Assigned to Transport',
    location: 'Nashik, Maharashtra',
    deliveryAddress: 'Imran Grocers, Hyderabad',
    transport: {
      transporter: 'tom',
      assignedBy: 'diana',
      assignedByRole: 'Distributor',
      location: 'Nashik, Maharashtra',
      notes: 'Pre-cooled vehicle required.',
      deliveryAddress: 'Imran Grocers, Hyderabad',
      assignedAt: '2026-10-12T08:30:00Z',
    },
    history: [
      { status: 'Created', message: 'Batch created by farmer', by: 'ramesh', at: '2026-10-11T06:00:00Z' },
      { status: 'Assigned to Transport', message: 'Assigned to Tom Transport', by: 'diana', at: '2026-10-12T08:30:00Z' },
    ],
  },
];

const ORDERS = [
  {
    orderId: 'DEMO-ORDER-001', buyer: 'ananya', seller: 'greenAgro', product: 'tomatoSeeds',
    quantity: 2, status: 'Completed', shipmentStatus: 'Delivered', carrier: 'tom',
    paymentStatus: 'Released', rating: { score: 5, comment: 'Excellent germination rate.' },
  },
  {
    orderId: 'DEMO-ORDER-002', buyer: 'rahul', seller: 'greenAgro', product: 'organicFertilizer',
    quantity: 1, status: 'Delivered', shipmentStatus: 'Delivered', carrier: 'ganesh',
    paymentStatus: 'Locked', rating: { score: 4, comment: 'Good quality fertilizer.' },
  },
  {
    orderId: 'DEMO-ORDER-003', buyer: 'rita', seller: 'kisanSeeds', product: 'dripKit',
    quantity: 1, status: 'Disputed', shipmentStatus: 'In Transit', carrier: 'suresh',
    paymentStatus: 'Locked', disputeReason: 'Two emitters were damaged on arrival.',
  },
  {
    orderId: 'DEMO-ORDER-004', buyer: 'diana', seller: 'kisanSeeds', product: 'neemSpray',
    quantity: 5, status: 'Completed', shipmentStatus: 'Delivered', carrier: 'tom',
    paymentStatus: 'Released', rating: { score: 5, comment: 'Effective and well packed.' },
  },
  {
    orderId: 'DEMO-ORDER-005', buyer: 'john', seller: 'greenAgro', product: 'organicFertilizer',
    quantity: 2, status: 'Pending', paymentStatus: 'Initiated',
  },
  {
    orderId: 'DEMO-ORDER-006', buyer: 'mohammed', seller: 'greenAgro', product: 'tomatoSeeds',
    quantity: 10, status: 'Confirmed', shipmentStatus: 'Pending', carrier: 'suresh',
    paymentStatus: 'Locked',
  },
  {
    orderId: 'DEMO-ORDER-007', buyer: 'priya', seller: 'kisanSeeds', product: 'neemSpray',
    quantity: 3, status: 'Shipped', shipmentStatus: 'Dispatched', carrier: 'ganesh',
    paymentStatus: 'Locked',
  },
  {
    orderId: 'DEMO-ORDER-008', buyer: 'kavita', seller: 'greenAgro', product: 'organicFertilizer',
    quantity: 5, status: 'Delivery Confirmed', shipmentStatus: 'Delivered', carrier: 'tom',
    paymentStatus: 'Released', rating: { score: 4, comment: 'Delivery was on time.' },
  },
  {
    orderId: 'DEMO-ORDER-009', buyer: 'arjun', seller: 'greenAgro', product: 'tomatoSeeds',
    quantity: 4, status: 'Cancelled', paymentStatus: 'Refunded',
  },
  {
    orderId: 'DEMO-ORDER-010', buyer: 'suresh', seller: 'kisanSeeds', product: 'neemSpray',
    quantity: 2, status: 'In Transit', shipmentStatus: 'In Transit', carrier: 'suresh',
    paymentStatus: 'Locked',
  },
  {
    orderId: 'DEMO-ORDER-011', buyer: 'ganesh', seller: 'greenAgro', product: 'organicFertilizer',
    quantity: 1, status: 'Pending', paymentStatus: 'Initiated',
  },
  {
    orderId: 'DEMO-ORDER-012', buyer: 'tom', seller: 'kisanSeeds', product: 'dripKit',
    quantity: 1, status: 'Payment Locked', paymentStatus: 'Locked',
  },
  {
    orderId: 'DEMO-ORDER-013', buyer: 'ramesh', seller: 'greenAgro', product: 'tomatoSeeds',
    quantity: 3, status: 'Completed', shipmentStatus: 'Delivered', carrier: 'suresh',
    paymentStatus: 'Released', rating: { score: 5, comment: 'Strong seedlings.' },
  },
  {
    orderId: 'DEMO-ORDER-014', buyer: 'lakshmi', seller: 'kisanSeeds', product: 'neemSpray',
    quantity: 4, status: 'Completed', shipmentStatus: 'Delivered', carrier: 'ganesh',
    paymentStatus: 'Released', rating: { score: 4, comment: 'Worked well on aphids.' },
  },
  {
    orderId: 'DEMO-ORDER-015', buyer: 'admin', seller: 'kisanSeeds', product: 'dripKit',
    quantity: 1, status: 'Completed', shipmentStatus: 'Delivered', carrier: 'tom',
    paymentStatus: 'Released', rating: { score: 5, comment: 'Admin sample order.' },
  },
];

function buildPayments(price, paid) {
  const base = () => ({
    farmer: { status: 'Pending', amount: price },
    transport: { status: 'Pending', amount: Math.round(price * 0.15) },
    distributor: { status: 'Pending', amount: price },
  });
  if (!paid) return base();
  return {
    farmer: { status: 'Paid', amount: price },
    transport: { status: 'Paid', amount: Math.round(price * 0.15) },
    distributor: { status: 'Paid', amount: price },
  };
}

async function ensureAdmin() {
  const email = USER_EMAILS.admin;
  let admin = await User.findOne({ email });
  if (!admin) {
    admin = await User.create({
      name: 'Platform Admin',
      email,
      password: ADMIN_PASSWORD,
      walletAddress: '0x0000000000000000000000000000000000000001',
      role: 'Admin',
      isActive: true,
    });
  } else if (admin.role !== 'Admin') {
    admin.role = 'Admin';
    await admin.save();
  }
  return admin;
}

async function ensureSeller(def, admin) {
  let seller = await User.findOne({ email: def.email });
  if (!seller) {
    seller = await User.create({
      name: def.name,
      email: def.email,
      password: DEMO_PASSWORD,
      walletAddress: walletFor(`seller|${def.email}`),
      role: 'Seller',
      phoneNumber: def.phoneNumber,
      organization: def.organization,
      sellerProfile: {
        ...def.sellerProfile,
        verifiedBy: def.sellerProfile.verificationStatus === 'Verified' ? admin._id : undefined,
        verifiedAt: def.sellerProfile.verificationStatus === 'Verified' ? at('2026-10-01T09:00:00Z') : undefined,
      },
    });
  }

  const existing = await SellerVerification.findOne({ seller: seller._id });
  if (!existing) {
    await SellerVerification.create({
      seller: seller._id,
      businessName: def.sellerProfile.businessName,
      gstNumber: def.sellerProfile.gstNumber,
      licenseNumber: def.sellerProfile.licenseNumber,
      documents: [],
      status: def.sellerProfile.verificationStatus === 'Verified' ? 'Verified' : 'Pending',
      reviewedBy: def.sellerProfile.verificationStatus === 'Verified' ? admin._id : undefined,
      reviewedByRole: def.sellerProfile.verificationStatus === 'Verified' ? 'Admin' : '',
      reviewedAt: def.sellerProfile.verificationStatus === 'Verified' ? at('2026-10-01T09:00:00Z') : undefined,
      notes: def.sellerProfile.verificationStatus === 'Verified' ? 'Approved during demo seeding.' : '',
    });
  }

  return seller;
}

async function ensureBatch(def, users) {
  const existing = await Batch.findOne({ batchId: def.batchId });
  if (existing) return existing;

  const tx = mockTx(def.batchId);
  const qrCode = await qrService.generateBatchQR(def.batchId, CONTRACT);
  const doc = {
    batchId: def.batchId,
    productName: def.productName,
    quantity: def.quantity,
    unit: def.unit,
    price: def.price,
    quantitySold: def.status === 'Completed' ? def.quantity : 0,
    farmer: users[def.farmer]._id,
    currentOwner: users[def.owner]._id,
    currentOwnerRole: def.ownerRole,
    ipfsHash: `QmACCOUNT${def.batchId.replace(/-/g, '')}`,
    qrCode,
    qrCodeUrl: `${FRONTEND_URL}/batch/${def.batchId}`,
    blockchainTxHash: tx,
    status: def.status,
    location: def.location,
    deliveryAddress: def.deliveryAddress || '',
    deliveredAt: def.deliveredAt ? at(def.deliveredAt) : undefined,
    gpsTracking: (def.gpsTracking || []).map((p) => ({
      latitude: p.latitude,
      longitude: p.longitude,
      location: p.location,
      timestamp: at(p.timestamp),
    })),
    statusHistory: def.history.map((h) => ({
      status: h.status,
      message: h.message,
      blockchainHash: tx,
      updatedBy: users[h.by]._id,
      timestamp: at(h.at),
    })),
    payments: buildPayments(def.price, Boolean(def.paid)),
  };

  if (def.transport) {
    doc.transportAssignment = {
      transporter: users[def.transport.transporter]._id,
      transporterAddress: users[def.transport.transporter].walletAddress,
      transporterName: users[def.transport.transporter].name,
      assignedBy: users[def.transport.assignedBy]._id,
      assignedByRole: def.transport.assignedByRole,
      location: def.transport.location,
      notes: def.transport.notes,
      deliveryAddress: def.transport.deliveryAddress,
      transactionHash: tx,
      assignedAt: at(def.transport.assignedAt),
      exists: true,
    };
  }

  if (def.deliveryProof) {
    doc.deliveryProof = {
      recipientName: def.deliveryProof.recipientName,
      signature: def.deliveryProof.signature,
      notes: def.deliveryProof.notes,
      deliveredBy: users[def.deliveryProof.deliveredBy]._id,
      deliveredAt: at(def.deliveryProof.deliveredAt),
    };
  }

  if (def.paid) {
    const order = (stage) => `demo_order_${stage}_${def.batchId}`;
    doc.payments.farmer = {
      ...doc.payments.farmer, status: 'Paid', orderId: order('farmer'),
      paymentId: `demo_pay_farmer_${def.batchId}`, signature: 'demo_signature',
      paidBy: users.kavita._id, paidTo: users.john._id, paidAt: at('2026-10-12T10:00:00Z'),
      paymentMethod: 'Mock Payment',
    };
    doc.payments.transport = {
      ...doc.payments.transport, status: 'Paid', orderId: order('transport'),
      paymentId: `demo_pay_transport_${def.batchId}`, signature: 'demo_signature',
      paidBy: users.kavita._id, paidTo: users.ganesh._id, paidAt: at('2026-10-12T10:15:00Z'),
      paymentMethod: 'Mock Payment',
    };
    doc.payments.distributor = {
      ...doc.payments.distributor, status: 'Paid', orderId: order('distributor'),
      paymentId: `demo_pay_distributor_${def.batchId}`, signature: 'demo_signature',
      paidBy: users.priya._id, paidTo: users.kavita._id, paidAt: at('2026-10-13T11:00:00Z'),
      paymentMethod: 'Mock Payment',
    };
    doc.paymentHistory = def.paymentHistory.map((p) => ({
      stage: p.stage,
      amount: p.amount,
      orderId: order(p.stage),
      paymentId: `demo_pay_${p.stage}_${def.batchId}`,
      signature: 'demo_signature',
      paidBy: users[p.by]._id,
      paidByRole: p.byRole,
      paidTo: users[p.to]._id,
      paidToRole: p.toRole,
      paymentMethod: 'Mock Payment',
      paidAt: at(p.at),
    }));
  }

  if (def.qualityRecord) {
    doc.qualityRecords = [
      {
        ipfsHash: `QmACCOUNTQUALITY${def.batchId.replace(/-/g, '')}`,
        recordedBy: users[def.qualityRecord.by]._id,
        timestamp: at(def.qualityRecord.at),
      },
    ];
  }

  return Batch.create(doc);
}

async function ensureProduct(def, sellers) {
  const existing = await Product.findOne({ productId: def.productId });
  if (existing) return existing;

  const seller = sellers[def.seller];
  return Product.create({
    productId: def.productId,
    seller: seller._id,
    sellerWallet: seller.walletAddress,
    name: def.name,
    category: def.category,
    description: def.description,
    price: def.price,
    unit: def.unit,
    stock: def.stock,
    images: [],
    isActive: true,
    isApproved: true,
    averageRating: 0,
    ratingCount: 0,
    totalSold: 0,
    blockchain: {
      txHash: mockTx(def.productId),
      contractAddress: ESCROW_CONTRACT,
      chainId: CHAIN_ID,
      storedAt: at('2026-10-01T10:00:00Z'),
      isMock: true,
    },
  });
}

function orderHistory(def, buyer, seller) {
  const now = new Date().toISOString();
  const history = [{ status: 'Pending', message: 'Order placed', by: def.buyer, role: buyer.role, at: '2026-10-14T09:00:00Z' }];
  if (def.status !== 'Pending') {
    history.push({
      status: def.status,
      message: `Order marked ${def.status}`,
      by: def.status === 'Cancelled' || def.status === 'Disputed' ? def.buyer : def.seller,
      role: def.status === 'Cancelled' || def.status === 'Disputed' ? buyer.role : seller.role,
      at: now,
    });
  }
  return history;
}

async function ensureOrder(def, ctx) {
  const existing = await Order.findOne({ orderId: def.orderId });
  if (existing) return existing;

  const { users, sellers, products } = ctx;
  const buyer = users[def.buyer];
  const seller = sellers[def.seller];
  const product = products[def.product];
  const totalAmount = product.price * def.quantity;
  const placedAt = at('2026-10-14T09:00:00Z');
  const history = orderHistory(def, buyer, seller).map((h) => {
    const actor = users[h.by] || sellers[h.by];
    return {
      status: h.status,
      message: h.message,
      updatedBy: actor._id,
      updatedByRole: h.role,
      timestamp: at(h.at),
    };
  });

  const escrowTx = def.paymentStatus === 'Released' || def.paymentStatus === 'Refunded'
    ? mockTx(`escrow-${def.orderId}`)
    : '';
  const order = await Order.create({
    orderId: def.orderId,
    buyer: buyer._id,
    seller: seller._id,
    product: product._id,
    productName: product.name,
    quantity: def.quantity,
    unit: product.unit,
    unitPrice: product.price,
    totalAmount,
    currency: 'INR',
    shippingAddress: {
      name: buyer.name,
      phone: buyer.phoneNumber || '+919900000000',
      line1: buyer.organization || 'Demo address',
      line2: 'Near APMC Market',
      city: buyer.organization?.includes('Jaipur') ? 'Jaipur' : 'Nashik',
      state: buyer.organization?.includes('Jaipur') ? 'Rajasthan' : 'Maharashtra',
      pincode: '422001',
      country: 'India',
    },
    status: def.status,
    statusHistory: history,
    escrow: {
      escrowOrderId: `demo-escrow-${def.orderId}`,
      txHash: escrowTx,
      releaseTxHash: def.paymentStatus === 'Released' ? mockTx(`release-${def.orderId}`) : '',
      refundTxHash: def.paymentStatus === 'Refunded' ? mockTx(`refund-${def.orderId}`) : '',
      contractAddress: ESCROW_CONTRACT,
      chainId: CHAIN_ID,
      lockedAt: ['Locked', 'Released', 'Refunded'].includes(def.paymentStatus) ? placedAt : undefined,
      releasedAt: def.paymentStatus === 'Released' ? at('2026-10-15T10:00:00Z') : undefined,
      isMock: true,
    },
    delivery: ['Delivered', 'Delivery Confirmed', 'Payment Released', 'Completed'].includes(def.status)
      ? {
          confirmedAt: at('2026-10-15T09:00:00Z'),
          confirmedBy: buyer._id,
          receivedOk: def.status !== 'Disputed',
          evidence: 'demo-delivery-proof',
          notes: 'Demo delivery confirmation',
        }
      : undefined,
    dispute: def.status === 'Disputed'
      ? {
          isOpen: true,
          reason: def.disputeReason,
          evidence: 'demo-dispute-evidence',
          raisedBy: buyer._id,
          raisedAt: at('2026-10-15T11:00:00Z'),
        }
      : undefined,
  });

  if (def.shipmentStatus) {
    const carrier = def.carrier ? users[def.carrier] : undefined;
    const delivered = def.shipmentStatus === 'Delivered';
    const shipment = await Shipment.create({
      order: order._id,
      orderId: order.orderId,
      seller: seller._id,
      carrier: carrier ? carrier._id : undefined,
      carrierName: carrier?.name || '',
      status: def.shipmentStatus,
      vehicleNumber: carrier ? `MH-${String(1000 + def.orderId.length)}-${def.orderId.slice(-3)}` : '',
      driverName: carrier?.name || '',
      contactNumber: carrier?.phoneNumber || '',
      trackingReference: `DEMO-TRK-${def.orderId.slice(-3)}`,
      dispatchDate: at('2026-10-14T12:00:00Z'),
      expectedDelivery: at('2026-10-16T18:00:00Z'),
      deliveredAt: delivered ? at('2026-10-15T09:00:00Z') : undefined,
      gpsTracking: [
        { latitude: 19.9975, longitude: 73.7898, location: 'Nashik, Maharashtra', timestamp: at('2026-10-14T12:30:00Z') },
        ...(delivered ? [{ latitude: 18.5204, longitude: 73.8567, location: 'Pune, Maharashtra', timestamp: at('2026-10-15T08:30:00Z') }] : []),
      ],
      timeline: [
        {
          status: 'Dispatched',
          message: 'Seller dispatched the order',
          updatedBy: seller._id,
          updatedByRole: seller.role,
          timestamp: at('2026-10-14T12:00:00Z'),
        },
        ...(def.shipmentStatus !== 'Dispatched' && def.shipmentStatus !== 'Pending'
          ? [{
              status: def.shipmentStatus,
              message: `Shipment ${def.shipmentStatus}`,
              updatedBy: carrier?._id || seller._id,
              updatedByRole: carrier?.role || seller.role,
              timestamp: at('2026-10-15T08:30:00Z'),
            }]
          : []),
      ],
    });
    order.shipment = shipment._id;
    await order.save();
  }

  await Payment.create({
    order: order._id,
    orderId: order.orderId,
    escrowOrderId: `demo-escrow-${def.orderId}`,
    payer: buyer._id,
    payee: seller._id,
    amount: totalAmount,
    amountWei: String(totalAmount * 1000000000000000),
    currency: 'INR',
    method: 'Escrow',
    status: def.paymentStatus,
    txHash: def.paymentStatus === 'Locked' || def.paymentStatus === 'Released' ? mockTx(`lock-${def.orderId}`) : '',
    releaseTxHash: def.paymentStatus === 'Released' ? mockTx(`release-${def.orderId}`) : '',
    refundTxHash: def.paymentStatus === 'Refunded' ? mockTx(`refund-${def.orderId}`) : '',
    resolution: def.paymentStatus === 'Released' ? 'Released' : def.paymentStatus === 'Refunded' ? 'Refunded' : '',
    contractAddress: ESCROW_CONTRACT,
    chainId: CHAIN_ID,
    blockNumber: def.paymentStatus === 'Released' ? 100 + Number(def.orderId.slice(-2)) : undefined,
    gasUsed: def.paymentStatus === 'Released' ? '21000' : '',
    receipt: { demo: true },
    lockedAt: ['Locked', 'Released', 'Refunded'].includes(def.paymentStatus) ? placedAt : undefined,
    releasedAt: def.paymentStatus === 'Released' ? at('2026-10-15T10:00:00Z') : undefined,
    resolvedAt: ['Released', 'Refunded'].includes(def.paymentStatus) ? at('2026-10-15T10:00:00Z') : undefined,
    resolvedBy: def.paymentStatus === 'Released' ? buyer._id : undefined,
    isMock: true,
  });

  if (def.rating) {
    await Rating.create({
      order: order._id,
      product: product._id,
      rater: buyer._id,
      ratee: seller._id,
      raterRole: 'buyer',
      score: def.rating.score,
      comment: def.rating.comment,
    });
  }

  return order;
}

async function refreshProductRatings() {
  for (const def of PRODUCTS) {
    const product = await Product.findOne({ productId: def.productId });
    if (!product) continue;
    const ratings = await Rating.find({ product: product._id });
    const count = ratings.length;
    const average = count ? ratings.reduce((sum, r) => sum + r.score, 0) / count : 0;
    product.ratingCount = count;
    product.averageRating = Number(average.toFixed(2));
    product.totalSold = await Order.aggregate([
      { $match: { product: product._id, status: 'Completed' } },
      { $group: { _id: null, total: { $sum: '$quantity' } } },
    ]).then((rows) => rows[0]?.total || 0);
    await product.save();
  }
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

  const admin = await ensureAdmin();
  const users = { admin };
  for (const [key, email] of Object.entries(USER_EMAILS)) {
    if (key === 'admin') continue;
    const user = await User.findOne({ email });
    if (!user) {
      console.warn(`Skipping missing user: ${email}`);
      continue;
    }
    users[key] = user;
  }

  const sellers = {};
  for (const def of SELLERS) {
    sellers[def.key] = await ensureSeller(def, admin);
  }

  const products = {};
  let productsCreated = 0;
  for (const def of PRODUCTS) {
    const before = await Product.exists({ productId: def.productId });
    products[def.key] = await ensureProduct(def, sellers);
    if (!before) productsCreated += 1;
  }

  let batchesCreated = 0;
  for (const def of BATCHES) {
    const before = await Batch.exists({ batchId: def.batchId });
    await ensureBatch(def, users);
    if (!before) batchesCreated += 1;
  }

  const ctx = { users, sellers, products };
  let ordersCreated = 0;
  for (const def of ORDERS) {
    const before = await Order.exists({ orderId: def.orderId });
    await ensureOrder(def, ctx);
    if (!before) ordersCreated += 1;
  }

  await refreshProductRatings();

  const [userCount, batchCount, productCount, orderCount, shipmentCount, paymentCount, ratingCount] = await Promise.all([
    User.countDocuments(),
    Batch.countDocuments(),
    Product.countDocuments(),
    Order.countDocuments(),
    Shipment.countDocuments(),
    Payment.countDocuments(),
    Rating.countDocuments(),
  ]);

  console.log('');
  console.log(`Created this run -> batches: ${batchesCreated}, products: ${productsCreated}, orders: ${ordersCreated}`);
  console.log(`Totals -> users: ${userCount}, batches: ${batchCount}, products: ${productCount}, orders: ${orderCount}, shipments: ${shipmentCount}, payments: ${paymentCount}, ratings: ${ratingCount}`);
  console.log(`Seller logins -> ${SELLERS.map((s) => s.email).join(', ')} (password: ${DEMO_PASSWORD})`);
  console.log('');
  console.log('NOTE: All blockchain hashes in this sample data are demo-mock-tx-* values. Nothing was written on-chain.');

  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error('Seed failed:', error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
