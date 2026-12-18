const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const batchController = require('../controllers/batchController');

// Create batch (Farmer only)
router.post(
  '/create',
  protect,
  authorize('Farmer'),
  batchController.createBatch
);

// Transfer batch (Distributor, Transport, Retailer)
router.post(
  '/transfer',
  protect,
  authorize('Distributor', 'Transport', 'Retailer'),
  batchController.transferBatch
);

// Assign batch to Transport Partner (Distributor only)
router.post(
  '/assign-transport',
  protect,
  authorize('Distributor'),
  batchController.assignTransport
);

// Get transport batches assigned to current user (Transport only)
router.get(
  '/transport/my',
  protect,
  authorize('Transport'),
  batchController.getMyTransportBatches
);

// Record quality (Authorized roles)
router.post(
  '/quality',
  protect,
  authorize('Farmer', 'Distributor', 'Transport', 'Retailer'),
  batchController.recordQuality
);

// Update quantity sold (Distributor only)
router.patch(
  '/sales',
  protect,
  authorize('Distributor'),
  batchController.updateQuantitySold
);

// Update transport status (Transport only)
router.post(
  '/transport/status',
  protect,
  authorize('Transport'),
  batchController.updateTransportStatus
);

// Update live transport GPS location (Transport or Admin)
router.post(
  '/transport/location',
  protect,
  authorize('Transport', 'Admin'),
  batchController.updateTransportLocation
);

// Start, pause, resume, or stop batch tracking (explicit consent required to start)
router.post(
  '/transport/tracking/start',
  protect,
  authorize('Transport', 'Admin'),
  batchController.startBatchTracking
);
router.post(
  '/transport/tracking/pause',
  protect,
  authorize('Transport', 'Admin'),
  batchController.pauseBatchTracking
);
router.post(
  '/transport/tracking/resume',
  protect,
  authorize('Transport', 'Admin'),
  batchController.resumeBatchTracking
);
router.post(
  '/transport/tracking/stop',
  protect,
  authorize('Transport', 'Admin'),
  batchController.stopBatchTracking
);

// Manager-only raw tracking analytics and geofence configuration
router.get(
  '/:id/tracking/analytics',
  protect,
  authorize('Transport', 'Admin'),
  batchController.getBatchTrackingAnalytics
);
router.patch(
  '/:id/geofence',
  protect,
  authorize('Transport', 'Admin'),
  batchController.setBatchGeofence
);

// Confirm delivery (Transport only)
router.post(
  '/transport/deliver',
  protect,
  authorize('Transport'),
  batchController.confirmDelivery
);

// Retailer batch decision (Retailer only)
router.post(
  '/retailer/decision',
  protect,
  authorize('Retailer'),
  batchController.retailerDecision
);

// Create payment order (Distributor and Retailer)
router.post(
  '/payment/order',
  protect,
  authorize('Distributor', 'Retailer'),
  batchController.createPaymentOrder
);

// Verify payment (Distributor and Retailer)
router.post(
  '/payment/verify',
  protect,
  authorize('Distributor', 'Retailer'),
  batchController.verifyPayment
);

// Payment history for current user
router.get('/payment/history', protect, batchController.getPaymentHistory);

// Marketplace listings (Public, read-only, additive)
router.get('/marketplace', batchController.getMarketplaceBatches);

// Get batch GPS tracking (Public)
router.get('/:id/tracking', batchController.getBatchTracking);

// Get user's batches (Private) - Must come before /:id
router.get('/my/batches', protect, batchController.getMyBatches);

// Get all batches (Private)
router.get('/all', protect, batchController.getAllBatches);

// Get batch by ID (Public)
router.get('/:id', batchController.getBatch);

module.exports = router;
