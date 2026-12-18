const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/sellerController');

router.post('/verification', protect, authorize('Seller'), controller.submitVerification);
router.get('/verification', protect, authorize('Seller'), controller.getMyVerification);

module.exports = router;
