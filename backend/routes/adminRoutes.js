const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/adminController');

router.get('/sellers', protect, authorize('Admin'), controller.listSellers);
router.patch('/sellers/:sellerId/verify', protect, authorize('Admin'), controller.reviewSeller);
router.get('/disputes', protect, authorize('Admin'), controller.listDisputes);
router.get('/orders', protect, authorize('Admin'), controller.listAllOrders);
router.get('/stats', protect, authorize('Admin'), controller.getStats);

module.exports = router;
