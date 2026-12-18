const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, requireVerifiedSeller } = require('../middleware/roles');
const controller = require('../controllers/productController');

// Public marketplace browsing
router.get('/', controller.getProducts);
router.post('/voice-parse', controller.voiceParse);

// Seller's own products
router.get('/mine', protect, authorize('Seller'), controller.getMyProducts);

// Product QR (public)
router.get('/:id/qr', controller.getProductQR);

// Single product (public)
router.get('/:id', controller.getProductById);

// Seller management (verified sellers only)
router.post('/', protect, requireVerifiedSeller, controller.createProduct);
router.put('/:id', protect, requireVerifiedSeller, controller.updateProduct);
router.patch('/:id/stock', protect, requireVerifiedSeller, controller.updateStock);
router.delete('/:id', protect, requireVerifiedSeller, controller.removeProduct);

module.exports = router;
