const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/shipmentController');

router.post('/order/:orderId', protect, authorize('Seller', 'Admin'), controller.createShipment);
router.get('/order/:orderId', protect, controller.getByOrder);
router.patch('/:id/status', protect, authorize('Seller', 'Transport', 'Admin'), controller.updateStatus);
router.post('/:id/tracking', protect, authorize('Transport', 'Admin'), controller.addTracking);
router.post('/:id/tracking/start', protect, authorize('Transport', 'Admin'), controller.startTracking);
router.post('/:id/tracking/pause', protect, authorize('Transport', 'Admin'), controller.pauseTracking);
router.post('/:id/tracking/resume', protect, authorize('Transport', 'Admin'), controller.resumeTracking);
router.post('/:id/tracking/stop', protect, authorize('Transport', 'Admin'), controller.stopTracking);
router.get('/:id/tracking', protect, controller.getTracking);
router.get(
  '/:id/tracking/analytics',
  protect,
  authorize('Seller', 'Transport', 'Admin'),
  controller.getTrackingAnalytics
);
router.patch('/:id/geofence', protect, authorize('Seller', 'Admin'), controller.setGeofence);
router.post(
  '/:id/tracking/sustainability-record',
  protect,
  authorize('Seller', 'Transport', 'Admin'),
  controller.createTransportSustainabilityRecord
);
router.patch('/:id/carrier', protect, authorize('Seller', 'Admin'), controller.assignCarrier);

module.exports = router;
