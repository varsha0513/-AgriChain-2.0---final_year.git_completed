const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/evidenceController');

const MANAGER_ROLES = ['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'];

router.get('/status', controller.getStatus);
router.get('/config', protect, controller.getConfig);
router.get('/issuers/:address', protect, authorize('Admin'), controller.getIssuer);
router.post('/reconcile', protect, authorize('Admin'), controller.reconcile);

router.post('/prepare', protect, authorize(...MANAGER_ROLES), controller.prepareEvidence);
router.post('/register', protect, authorize(...MANAGER_ROLES), controller.registerEvidence);
router.post('/revoke/prepare', protect, authorize(...MANAGER_ROLES), controller.prepareRevocation);
router.post('/revoke/confirm', protect, authorize(...MANAGER_ROLES), controller.confirmRevocation);

router.get('/', protect, authorize(...MANAGER_ROLES), controller.listEvidence);
router.get('/:evidenceId/verify', protect, authorize(...MANAGER_ROLES), controller.verifyEvidence);
router.get('/:evidenceId', protect, authorize(...MANAGER_ROLES), controller.getEvidence);

module.exports = router;
