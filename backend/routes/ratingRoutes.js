const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const controller = require('../controllers/ratingController');

router.post('/', protect, controller.createRating);
router.get('/product/:productId', controller.listProductRatings);
router.get('/seller/:sellerId', controller.listSellerRatings);

module.exports = router;
