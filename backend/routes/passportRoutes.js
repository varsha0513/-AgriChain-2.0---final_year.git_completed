const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();

const { protect, optionalProtect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/passportController');
const evidenceController = require('../controllers/evidenceController');

const skipInTests = () => process.env.NODE_ENV === 'test';

const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many passport scans. Please try again shortly.' },
});

const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  message: { success: false, message: 'Too many feedback submissions. Please try again later.' },
});

// Administrator routes must be registered before the generic /:batchId route.
router.get('/admin/analytics', protect, authorize('Admin'), controller.getAnalytics);
router.get('/admin/recalls', protect, authorize('Admin'), controller.listRecalls);
router.get('/admin/feedback', protect, authorize('Admin'), controller.listFeedback);
router.put('/admin/feedback/:feedbackId', protect, authorize('Admin'), controller.moderateFeedback);

// Public consumer passport endpoints.
router.get('/:batchId/qr.png', controller.getPublicQr);
router.post('/:batchId/scan', scanLimiter, controller.recordScan);
router.get('/:batchId/feedback', controller.getFeedback);
router.post('/:batchId/feedback', feedbackLimiter, optionalProtect, controller.submitFeedback);
router.get('/:batchId', controller.getPassport);

// Protected label and evidence endpoints.
router.get(
  '/:batchId/label.png',
  protect,
  authorize('Farmer', 'Retailer', 'Admin'),
  controller.downloadLabelPng
);
router.get(
  '/:batchId/label',
  protect,
  authorize('Farmer', 'Retailer', 'Admin'),
  controller.getLabelInfo
);
router.post(
  '/:batchId/quality-documents',
  protect,
  authorize('Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'),
  controller.registerQualityDocument
);
router.post(
  '/:batchId/quality-documents/:documentId/anchor/prepare',
  protect,
  authorize('Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'),
  evidenceController.prepareQualityDocumentAnchor
);
router.post(
  '/:batchId/quality-documents/:documentId/anchor/confirm',
  protect,
  authorize('Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'),
  evidenceController.confirmQualityDocumentAnchor
);
router.get(
  '/:batchId/quality-documents/:documentId/anchor/verify',
  protect,
  authorize('Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'),
  evidenceController.verifyQualityDocumentAnchor
);

// Administrator recall actions for a specific batch.
router.post('/:batchId/recalls', protect, authorize('Admin'), controller.createRecall);
router.put('/:batchId/recalls/:recallId', protect, authorize('Admin'), controller.updateRecall);

module.exports = router;
