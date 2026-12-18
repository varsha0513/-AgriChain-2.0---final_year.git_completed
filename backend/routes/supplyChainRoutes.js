const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const supplyChainController = require('../controllers/supplyChainController');

router.use(protect);

router.get('/summary', supplyChainController.getSummary);
router.get('/participants', supplyChainController.listParticipants);
router.get('/batches', supplyChainController.listBatches);
router.get('/batches/:batchId', supplyChainController.getBatch);

router.post('/batches', authorize('Farmer'), supplyChainController.createBatch);
router.post('/batches/:batchId/transfer', authorize('Farmer', 'Distributor'), supplyChainController.transferBatch);
router.post('/batches/:batchId/assign', authorize('Distributor'), supplyChainController.assignShipment);
router.post('/batches/:batchId/accept', authorize('Transport'), supplyChainController.acceptShipment);
router.post('/batches/:batchId/pickup', authorize('Transport'), supplyChainController.confirmPickup);
router.post('/batches/:batchId/status', authorize('Transport'), supplyChainController.updateShipmentStatus);
router.post('/batches/:batchId/deliver', authorize('Transport'), supplyChainController.confirmDelivery);
router.post('/batches/:batchId/receipt', authorize('Retailer'), supplyChainController.confirmReceipt);
router.post(
  '/batches/:batchId/quality',
  authorize('Farmer', 'Distributor', 'Transport', 'Retailer'),
  supplyChainController.recordQuality
);

module.exports = router;
