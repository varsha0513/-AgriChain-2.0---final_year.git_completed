const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const controller = require('../controllers/paymentController');

router.get('/escrow/config', protect, controller.getEscrowConfig);
router.post('/order/:orderId/initiate', protect, controller.initiatePayment);
router.post('/order/:orderId/lock', protect, controller.lockPayment);
router.post('/order/:orderId/release', protect, controller.releasePayment);
router.get('/order/:orderId', protect, controller.getPaymentByOrder);

module.exports = router;
