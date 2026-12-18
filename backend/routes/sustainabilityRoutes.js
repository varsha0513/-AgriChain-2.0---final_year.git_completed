const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/sustainabilityController');
const evidenceController = require('../controllers/evidenceController');

const MANAGER_ROLES = ['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'];

// Public methodology and eco-summary.
router.get('/methodology', controller.getMethodology);
router.get('/public/:batchId', controller.getPublicSummary);
router.get('/factors', protect, controller.listActiveFactors);

// Administrator emission-factor and analytics routes.
router.get('/admin/factors', protect, authorize('Admin'), controller.listEmissionFactors);
router.post('/admin/factors', protect, authorize('Admin'), controller.createEmissionFactor);
router.patch('/admin/factors/:factorId/retire', protect, authorize('Admin'), controller.retireEmissionFactor);
router.get('/admin/analytics', protect, authorize('Admin'), controller.getAnalytics);

// Batch-scoped sustainability records and assessments.
router.get('/:batchId/records', protect, authorize(...MANAGER_ROLES), controller.listRecords);
router.post('/:batchId/records', protect, authorize(...MANAGER_ROLES), controller.createRecord);
router.get('/:batchId/assessments', protect, authorize(...MANAGER_ROLES), controller.listAssessments);
router.get('/:batchId/assessments/latest', protect, authorize(...MANAGER_ROLES), controller.getLatestAssessment);
router.post('/:batchId/assessments', protect, authorize(...MANAGER_ROLES), controller.computeAssessment);
router.post(
  '/:batchId/assessments/:assessmentId/anchor/prepare',
  protect,
  authorize(...MANAGER_ROLES),
  evidenceController.prepareSustainabilityAnchor
);
router.post(
  '/:batchId/assessments/:assessmentId/anchor/confirm',
  protect,
  authorize(...MANAGER_ROLES),
  evidenceController.confirmSustainabilityAnchor
);
router.get(
  '/:batchId/assessments/:assessmentId/anchor/verify',
  protect,
  authorize(...MANAGER_ROLES),
  evidenceController.verifySustainabilityAnchor
);
router.get(
  '/:batchId/assessments/:assessmentId/report/:type',
  protect,
  authorize(...MANAGER_ROLES),
  controller.downloadReport
);

module.exports = router;
