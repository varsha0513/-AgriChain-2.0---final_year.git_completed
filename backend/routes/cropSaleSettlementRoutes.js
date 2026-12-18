const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const cropSaleSettlementController = require('../controllers/cropSaleSettlementController');

router.use(protect);

router.get('/config', cropSaleSettlementController.getConfig);
router.get('/', cropSaleSettlementController.listSales);
router.get('/:saleId', cropSaleSettlementController.getSale);
router.post('/', authorize('Farmer', 'Distributor'), cropSaleSettlementController.createSale);
router.post('/:saleId/confirm-link-loan', authorize('Farmer'), cropSaleSettlementController.confirmLinkLoan);
router.post('/:saleId/confirm-lock', authorize('Distributor', 'Retailer'), cropSaleSettlementController.confirmLock);
router.post('/:saleId/confirm-release', authorize('Distributor', 'Retailer'), cropSaleSettlementController.confirmRelease);
router.post('/:saleId/confirm-cancel', authorize('Farmer', 'Distributor', 'Retailer'), cropSaleSettlementController.confirmCancel);
router.post('/:saleId/confirm-dispute', authorize('Farmer', 'Distributor', 'Retailer'), cropSaleSettlementController.confirmDispute);
router.post('/:saleId/confirm-resolve', authorize('Admin'), cropSaleSettlementController.confirmResolve);
router.post('/:saleId/confirm-refund', authorize('Admin'), cropSaleSettlementController.confirmRefund);

module.exports = router;
