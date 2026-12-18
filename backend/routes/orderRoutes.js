const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/orderController');

router.post('/', protect, controller.createOrder);
router.get('/mine', protect, controller.getMyOrders);
router.get('/:id', protect, controller.getOrderById);
router.patch('/:id/status', protect, authorize('Seller', 'Transport', 'Admin'), controller.updateOrderStatus);
router.post('/:id/confirm-delivery', protect, controller.confirmDelivery);
router.post('/:id/resolve-dispute', protect, authorize('Admin'), controller.resolveDispute);
router.post('/:id/cancel', protect, controller.cancelOrder);

module.exports = router;
