const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, requireVerifiedFinancier } = require('../middleware/roles');
const controller = require('../controllers/financeController');

router.post('/auth/register', controller.registerFinancier);
router.post('/auth/login', controller.loginFinancier);
router.post('/calculator', controller.calculator);

router.get('/profile', protect, authorize('Financier'), controller.getMyProfile);
router.put('/profile', protect, authorize('Financier'), controller.updateMyProfile);

router.get('/admin/financiers', protect, authorize('Admin'), controller.listFinanciersForAdmin);
router.patch('/admin/financiers/:financierId/verify', protect, authorize('Admin'), controller.reviewFinancier);

router.get('/verified-financiers', protect, authorize('Farmer'), controller.listVerifiedFinanciers);
router.get('/consents', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listConsents);
router.post('/consents', protect, authorize('Farmer'), controller.grantConsent);
router.delete('/consents/:financierId', protect, authorize('Farmer'), controller.revokeConsent);

router.get('/expenses', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listExpenses);
router.post('/expenses', protect, authorize('Farmer'), controller.createExpense);
router.delete('/expenses/:expenseId', protect, authorize('Farmer'), controller.deleteExpense);

router.get('/me/financial-profile', protect, authorize('Farmer'), controller.getMyFinancialProfile);
router.get('/farmers', protect, authorize('Financier'), requireVerifiedFinancier, controller.listFarmers);
router.get('/farmers/:farmerId/profile', protect, authorize('Financier', 'Admin'), controller.getFarmerProfile);
router.get('/farmers/:farmerId/health-score', protect, authorize('Financier', 'Farmer', 'Admin'), controller.getHealthScore);
router.post('/farmers/:farmerId/recompute-score', protect, authorize('Farmer', 'Admin'), controller.recomputeHealthScore);
router.post('/health-score/recompute', protect, authorize('Farmer', 'Admin'), controller.recomputeHealthScore);
router.get('/health-score', protect, authorize('Farmer'), controller.getHealthScore);

router.get('/applications', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listApplications);
router.post('/applications', protect, authorize('Farmer'), controller.createApplication);
router.get('/applications/:applicationId', protect, authorize('Farmer', 'Financier', 'Admin'), controller.getApplication);
router.post('/applications/:applicationId/share', protect, authorize('Farmer'), controller.shareApplication);
router.post('/applications/:applicationId/review', protect, authorize('Financier'), requireVerifiedFinancier, controller.reviewApplication);
router.post('/applications/:applicationId/withdraw', protect, authorize('Farmer'), controller.withdrawApplication);
router.post('/applications/:applicationId/offers', protect, authorize('Financier'), requireVerifiedFinancier, controller.createOffer);

router.get('/offers', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listOffers);
router.post('/offers/:offerId/accept', protect, authorize('Farmer'), controller.acceptOffer);
router.post('/offers/:offerId/reject', protect, authorize('Farmer'), controller.rejectOffer);
router.post('/offers/:offerId/withdraw', protect, authorize('Financier'), requireVerifiedFinancier, controller.withdrawOffer);

router.get('/dashboard', protect, authorize('Financier', 'Admin'), controller.getDashboard);
router.get('/farmer-dashboard', protect, authorize('Farmer'), controller.getFarmerDashboard);
router.get('/analytics', protect, authorize('Financier', 'Admin'), controller.getAnalytics);
router.get('/loans', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listLoans);
router.get('/loans/:loanId', protect, authorize('Farmer', 'Financier', 'Admin'), controller.getLoan);
router.get('/loans/:loanId/chain/status', protect, authorize('Farmer', 'Financier', 'Admin'), controller.getLoanChainStatus);
router.post('/loans/:loanId/chain/create', protect, authorize('Financier', 'Admin'), controller.createLoanChain);
router.post('/loans/:loanId/chain/accept', protect, authorize('Farmer'), controller.acceptLoanChain);
router.post('/loans/:loanId/chain/fund', protect, authorize('Financier'), controller.fundLoanChain);
router.post('/loans/:loanId/chain/disburse', protect, authorize('Financier', 'Admin'), controller.disburseLoanChain);
router.post('/loans/:loanId/chain/repay', protect, authorize('Farmer'), controller.repayLoanChain);
router.post('/loans/:loanId/cancel', protect, authorize('Farmer', 'Financier', 'Admin'), controller.cancelLoan);
router.get('/repayments', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listRepayments);
router.get('/calendar', protect, authorize('Farmer', 'Financier', 'Admin'), controller.getCalendar);
router.get('/transactions', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listTransactions);
router.get('/notifications', protect, authorize('Farmer', 'Financier', 'Admin'), controller.listNotifications);
router.patch('/notifications/:notificationId/read', protect, authorize('Farmer', 'Financier', 'Admin'), controller.markNotificationRead);
router.post('/notifications/read-all', protect, authorize('Farmer', 'Financier', 'Admin'), controller.markAllNotificationsRead);
router.get('/reports/:type', protect, authorize('Farmer', 'Financier', 'Admin'), controller.downloadReport);

module.exports = router;
