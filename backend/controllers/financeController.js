const mongoose = require('mongoose');
const User = require('../models/User');
const FinanceExpense = require('../models/FinanceExpense');
const FinancialConsent = require('../models/FinancialConsent');
const LoanApplication = require('../models/LoanApplication');
const LoanOffer = require('../models/LoanOffer');
const Loan = require('../models/Loan');
const LoanInstallment = require('../models/LoanInstallment');
const FinancialHealthScore = require('../models/FinancialHealthScore');
const FinanceNotification = require('../models/FinanceNotification');
const BlockchainTransaction = require('../models/BlockchainTransaction');
const { generateToken } = require('../middleware/auth');
const financeLoanService = require('../services/financeLoanService');
const financeProfileService = require('../services/financeProfileService');
const financeAnalyticsService = require('../services/financeAnalyticsService');
const financeReportService = require('../services/financeReportService');
const microloanService = require('../services/microloanService');
const { createNotification, recordAudit } = require('../services/financeNotificationService');
const {
  quoteLoan,
  calculateAffordability,
} = require('../services/financeCalculationService');

const { FinanceError } = financeLoanService;

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch((error) => {
    console.error('Finance API error:', error.message);
    const status = error.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'Finance request failed',
    });
  });

const sanitizeString = (value, max = 500) =>
  value === undefined || value === null ? '' : String(value).trim().slice(0, max);

const sanitizeDocuments = (documents) => {
  if (!Array.isArray(documents)) return [];
  return documents.slice(0, 10).map((document) => ({
    docType: sanitizeString(document.docType, 100),
    fileName: sanitizeString(document.fileName, 200),
    fileType: sanitizeString(document.fileType, 100),
    fileData: typeof document.fileData === 'string' ? document.fileData : '',
    url: sanitizeString(document.url, 1000),
    uploadedAt: document.uploadedAt ? new Date(document.uploadedAt) : new Date(),
  }));
};

const calculateFinancierCompletion = (profile) => {
  const fields = [
    profile.organizationName,
    profile.registrationNumber,
    profile.licenseNumber,
    profile.contactNumber,
    profile.address,
    profile.city,
    profile.state,
    profile.pincode,
  ];
  return Math.round((fields.filter(Boolean).length / fields.length) * 100);
};

const financierPublic = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  walletAddress: user.walletAddress,
  organization: user.organization,
  role: user.role,
  financierProfile: user.financierProfile,
  createdAt: user.createdAt,
});

const requireObjectId = (value, label) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new FinanceError(`${label} is invalid`);
  }
};

const scopeConsentFilter = async ({ financierId, farmerId }) => {
  const consent = await financeLoanService.findActiveConsent(
    farmerId,
    financierId,
    'FinancialProfile'
  );
  if (!consent) {
    throw new FinanceError('The farmer has not granted financial-data consent', 403);
  }
  return consent;
};

const registerFinancier = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    password,
    walletAddress,
    organizationName,
    registrationNumber,
    licenseNumber,
    contactNumber,
    address,
    city,
    state,
    pincode,
    documents,
  } = req.body;

  if (!name || !email || !password || !walletAddress || !organizationName) {
    return res.status(400).json({
      success: false,
      message: 'Name, email, password, wallet address and organization name are required',
    });
  }
  if (String(password).length < 6) {
    return res.status(400).json({
      success: false,
      message: 'Password must be at least 6 characters',
    });
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(String(walletAddress).trim())) {
    return res.status(400).json({ success: false, message: 'A valid wallet address is required' });
  }

  const existing = await User.findOne({
    $or: [{ email: String(email).toLowerCase() }, { walletAddress: String(walletAddress).toLowerCase() }],
  });
  if (existing) {
    return res.status(400).json({
      success: false,
      message: 'A user with this email or wallet address already exists',
    });
  }

  const financierProfile = {
    organizationName: sanitizeString(organizationName, 200),
    registrationNumber: sanitizeString(registrationNumber, 120),
    licenseNumber: sanitizeString(licenseNumber, 120),
    contactNumber: sanitizeString(contactNumber, 40),
    address: sanitizeString(address, 500),
    city: sanitizeString(city, 100),
    state: sanitizeString(state, 100),
    pincode: sanitizeString(pincode, 20),
    documents: sanitizeDocuments(documents),
    verificationStatus: 'Pending',
  };
  financierProfile.completionPercentage = calculateFinancierCompletion(financierProfile);
  financierProfile.profileCompleted = financierProfile.completionPercentage >= 70;

  const user = await User.create({
    name: sanitizeString(name, 120),
    email: String(email).toLowerCase().trim(),
    password,
    walletAddress: String(walletAddress).toLowerCase().trim(),
    role: 'Financier',
    phoneNumber: financierProfile.contactNumber,
    organization: financierProfile.organizationName,
    financierProfile,
  });

  await createNotification({
    recipient: user._id,
    recipientRole: 'Financier',
    type: 'FinancierVerification',
    title: 'Financier registration received',
    message: 'Your organization profile is pending administrator verification.',
    link: '/finance/profile',
    relatedEntity: { type: 'User', id: user._id },
  });
  await recordAudit({
    actor: user._id,
    actorRole: 'Financier',
    action: 'FinancierRegistered',
    entityType: 'User',
    entityId: user._id,
    details: { organizationName: financierProfile.organizationName },
  });

  return res.status(201).json({
    success: true,
    message: 'Financier registered successfully and pending verification',
    data: {
      user: financierPublic(user),
      token: generateToken(user._id),
    },
  });
});

const loginFinancier = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required' });
  }
  const user = await User.findOne({ email: String(email).toLowerCase() }).select('+password');
  if (!user || !['Financier', 'Admin'].includes(user.role)) {
    return res.status(401).json({ success: false, message: 'Invalid finance portal credentials' });
  }
  if (!(await user.comparePassword(password))) {
    return res.status(401).json({ success: false, message: 'Invalid finance portal credentials' });
  }
  if (!user.isActive) {
    return res.status(403).json({ success: false, message: 'Account is deactivated' });
  }
  return res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      user: financierPublic(user),
      token: generateToken(user._id),
    },
  });
});

const getMyProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const loans = await Loan.countDocuments({ financier: user._id });
  return res.status(200).json({
    success: true,
    data: {
      user: financierPublic(user),
      stats: { loanCount: loans },
    },
  });
});

const updateMyProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user || user.role !== 'Financier') {
    throw new FinanceError('Financier profile not found', 404);
  }
  const body = req.body || {};
  const profile = user.financierProfile || {};
  const previousRegistration = profile.registrationNumber;
  const previousLicense = profile.licenseNumber;

  const editable = [
    'organizationName',
    'registrationNumber',
    'licenseNumber',
    'contactNumber',
    'address',
    'city',
    'state',
    'pincode',
  ];
  editable.forEach((field) => {
    if (body[field] !== undefined) {
      profile[field] = sanitizeString(body[field], field === 'address' ? 500 : 200);
    }
  });
  if (body.documents !== undefined) {
    profile.documents = sanitizeDocuments(body.documents);
  }
  const materialChange =
    (previousRegistration && previousRegistration !== profile.registrationNumber) ||
    (previousLicense && previousLicense !== profile.licenseNumber);
  if (body.submitForVerification || profile.verificationStatus === 'NotSubmitted' || materialChange) {
    profile.verificationStatus = 'Pending';
    profile.verificationNotes = '';
  }
  if (body.contactNumber !== undefined) {
    user.phoneNumber = profile.contactNumber;
  }
  if (body.organizationName !== undefined) {
    user.organization = profile.organizationName;
  }
  profile.completionPercentage = calculateFinancierCompletion(profile);
  profile.profileCompleted = profile.completionPercentage >= 70;
  user.financierProfile = profile;
  await user.save();

  if (body.submitForVerification) {
    const admins = await User.find({ role: 'Admin' }).select('_id').lean();
    await Promise.all(
      admins.map((admin) =>
        createNotification({
          recipient: admin._id,
          recipientRole: 'Admin',
          type: 'FinancierVerification',
          title: 'Financier verification requested',
          message: `${user.name} submitted the organization profile for verification.`,
          link: '/finance/admin/verifications',
          relatedEntity: { type: 'User', id: user._id },
        })
      )
    );
  }

  return res.status(200).json({ success: true, data: { user: financierPublic(user) } });
});

const listFinanciersForAdmin = asyncHandler(async (req, res) => {
  const { status = 'All' } = req.query;
  const query = { role: 'Financier' };
  if (status && status !== 'All') {
    query['financierProfile.verificationStatus'] = status;
  }
  const financiers = await User.find(query)
    .select('-password')
    .sort({ 'financierProfile.verificationStatus': 1, createdAt: -1 });
  return res.status(200).json({ success: true, count: financiers.length, data: financiers });
});

const reviewFinancier = asyncHandler(async (req, res) => {
  const { financierId } = req.params;
  const { status, notes = '' } = req.body;
  if (!['Verified', 'Rejected'].includes(status)) {
    throw new FinanceError('Status must be Verified or Rejected');
  }
  requireObjectId(financierId, 'Financier');
  const financier = await User.findById(financierId);
  if (!financier || financier.role !== 'Financier') {
    throw new FinanceError('Financier not found', 404);
  }
  financier.financierProfile = financier.financierProfile || {};
  financier.financierProfile.verificationStatus = status;
  financier.financierProfile.verificationNotes = sanitizeString(notes, 1000);
  financier.financierProfile.verifiedBy = req.user._id;
  financier.financierProfile.verifiedAt = new Date();
  await financier.save();

  await createNotification({
    recipient: financier._id,
    recipientRole: 'Financier',
    type: 'FinancierVerification',
    title: status === 'Verified' ? 'Financier account verified' : 'Financier verification rejected',
    message:
      status === 'Verified'
        ? 'Your organization is verified. You can now review applications and make offers.'
        : `Your verification was rejected. ${sanitizeString(notes, 500)}`,
    link: '/finance/profile',
    relatedEntity: { type: 'User', id: financier._id },
  });
  await recordAudit({
    actor: req.user._id,
    actorRole: req.user.role,
    action: status === 'Verified' ? 'FinancierVerified' : 'FinancierRejected',
    entityType: 'User',
    entityId: financier._id,
    details: { status, notes: sanitizeString(notes, 1000) },
  });

  return res.status(200).json({
    success: true,
    message: `Financier ${status === 'Verified' ? 'verified' : 'rejected'}`,
    data: {
      id: financier._id,
      verificationStatus: financier.financierProfile.verificationStatus,
    },
  });
});

const listVerifiedFinanciers = asyncHandler(async (req, res) => {
  const financiers = await financeLoanService.listVerifiedFinanciers();
  return res.status(200).json({ success: true, count: financiers.length, data: financiers });
});

const grantConsent = asyncHandler(async (req, res) => {
  const consent = await financeLoanService.grantConsent({
    farmer: req.user,
    financierId: req.body.financierId,
    scopes: req.body.scopes,
    expiresAt: req.body.expiresAt,
    notes: req.body.notes,
  });
  return res.status(201).json({ success: true, data: consent });
});

const revokeConsent = asyncHandler(async (req, res) => {
  const consent = await financeLoanService.revokeConsent({
    farmer: req.user,
    financierId: req.params.financierId,
  });
  return res.status(200).json({ success: true, data: consent });
});

const listConsents = asyncHandler(async (req, res) => {
  const query = {};
  if (req.user.role === 'Farmer') query.farmer = req.user._id;
  else if (req.user.role === 'Financier') query.financier = req.user._id;
  const consents = await FinancialConsent.find(query)
    .populate('farmer', 'name walletAddress farmerProfile.city farmerProfile.state')
    .populate('financier', 'name organization walletAddress financierProfile.organizationName')
    .sort({ updatedAt: -1 })
    .lean();
  return res.status(200).json({ success: true, count: consents.length, data: consents });
});

const createExpense = asyncHandler(async (req, res) => {
  const { category, description, amountPaise, expenseDate, source = 'SelfReported', notes } = req.body;
  const allowedCategories = FinanceExpense.EXPENSE_CATEGORIES;
  if (!allowedCategories.includes(category)) {
    throw new FinanceError('Expense category is invalid');
  }
  const amount = Number(amountPaise);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new FinanceError('Expense amount must be a positive integer number of paise');
  }
  if (amount > 50000000) {
    throw new FinanceError('Expense amount exceeds the prototype limit');
  }
  const date = new Date(expenseDate);
  if (Number.isNaN(date.getTime()) || date > new Date()) {
    throw new FinanceError('Expense date must be a valid date not in the future');
  }
  if (!['Recorded', 'SelfReported'].includes(source)) {
    throw new FinanceError('Expense source is invalid');
  }
  if (!sanitizeString(description, 500)) {
    throw new FinanceError('Expense description is required');
  }
  const expense = await FinanceExpense.create({
    farmer: req.user._id,
    category,
    description: sanitizeString(description, 500),
    amountPaise: amount,
    expenseDate: date,
    source,
    verified: false,
    notes: sanitizeString(notes, 1000),
    createdBy: req.user._id,
  });
  await recordAudit({
    actor: req.user._id,
    actorRole: req.user.role,
    action: 'FinanceExpenseCreated',
    entityType: 'FinanceExpense',
    entityId: expense._id,
    details: { category, amountPaise: amount, source },
  });
  return res.status(201).json({ success: true, data: expense });
});

const listExpenses = asyncHandler(async (req, res) => {
  const farmerId =
    req.user.role === 'Farmer'
      ? req.user._id
      : req.query.farmerId || req.params.farmerId;
  if (!farmerId) {
    throw new FinanceError('Farmer is required');
  }
  requireObjectId(farmerId, 'Farmer');
  if (req.user.role === 'Financier') {
    await scopeConsentFilter({ financierId: req.user._id, farmerId });
  } else if (req.user.role !== 'Admin' && String(req.user._id) !== String(farmerId)) {
    throw new FinanceError('You do not have access to these expenses', 403);
  }
  const expenses = await FinanceExpense.find({ farmer: farmerId })
    .sort({ expenseDate: -1 })
    .lean();
  return res.status(200).json({ success: true, count: expenses.length, data: expenses });
});

const deleteExpense = asyncHandler(async (req, res) => {
  requireObjectId(req.params.expenseId, 'Expense');
  const expense = await FinanceExpense.findOne({
    _id: req.params.expenseId,
    farmer: req.user._id,
  });
  if (!expense) {
    throw new FinanceError('Expense not found', 404);
  }
  await expense.deleteOne();
  return res.status(200).json({ success: true, message: 'Expense deleted' });
});

const getMyFinancialProfile = asyncHandler(async (req, res) => {
  const data = await financeProfileService.recomputeHealthScore(req.user._id, {
    computedBy: req.user._id,
  });
  const profile = await financeProfileService.getFarmerProfileForFinancier(req.user._id);
  return res.status(200).json({
    success: true,
    data: {
      ...profile,
      expenses: data.data.expensesForPeriod.map((expense) => ({
        id: expense._id,
        category: expense.category,
        description: expense.description,
        amountPaise: expense.amountPaise,
        expenseDate: expense.expenseDate,
        source: expense.source,
        verified: expense.verified,
      })),
      healthScoreId: data.snapshot._id,
    },
  });
});

const getFarmerProfile = asyncHandler(async (req, res) => {
  requireObjectId(req.params.farmerId, 'Farmer');
  if (req.user.role === 'Financier') {
    await scopeConsentFilter({ financierId: req.user._id, farmerId: req.params.farmerId });
  }
  const profile = await financeProfileService.getFarmerProfileForFinancier(req.params.farmerId);
  const consent =
    req.user.role === 'Financier'
      ? await financeLoanService.findActiveConsent(
          req.params.farmerId,
          req.user._id,
          'FinancialProfile'
        )
      : null;
  return res.status(200).json({
    success: true,
    data: {
      ...profile,
      consent: consent
        ? { id: consent._id, scopes: consent.scopes, grantedAt: consent.grantedAt }
        : null,
    },
  });
});

const listFarmers = asyncHandler(async (req, res) => {
  const consents = await FinancialConsent.find({
    financier: req.user._id,
    status: 'Active',
  })
    .populate('farmer', 'name walletAddress farmerProfile.city farmerProfile.state farmerProfile.cropType farmerProfile.landArea farmerProfile.licenseStatus')
    .lean();
  const farmerIds = consents.map((consent) => consent.farmer?._id).filter(Boolean);
  const [scores, loans] = await Promise.all([
    FinancialHealthScore.find({ farmer: { $in: farmerIds }, isCurrent: true }).lean(),
    Loan.find({ farmer: { $in: farmerIds }, status: { $in: ['Funded', 'Active'] } }).lean(),
  ]);
  const scoreMap = new Map(scores.map((score) => [String(score.farmer), score]));
  const loanMap = new Map();
  loans.forEach((loan) => {
    const key = String(loan.farmer);
    loanMap.set(key, (loanMap.get(key) || 0) + 1);
  });
  const data = consents
    .filter((consent) => consent.farmer)
    .map((consent) => {
      const farmer = consent.farmer;
      const score = scoreMap.get(String(farmer._id));
      return {
        id: farmer._id,
        name: farmer.name,
        walletAddress: farmer.walletAddress,
        farm: {
          city: farmer.farmerProfile?.city || '',
          state: farmer.farmerProfile?.state || '',
          cropType: farmer.farmerProfile?.cropType || '',
          landArea: farmer.farmerProfile?.landArea || '',
          verificationStatus: farmer.farmerProfile?.licenseStatus || 'Pending',
        },
        health: score
          ? { score: score.score, band: score.band, confidence: score.confidence }
          : null,
        activeLoans: loanMap.get(String(farmer._id)) || 0,
        consent: {
          grantedAt: consent.grantedAt,
          scopes: consent.scopes,
        },
      };
    });
  return res.status(200).json({ success: true, count: data.length, data });
});

const getHealthScore = asyncHandler(async (req, res) => {
  const farmerId =
    req.user.role === 'Farmer' ? req.user._id : req.params.farmerId || req.query.farmerId;
  if (!farmerId) throw new FinanceError('Farmer is required');
  requireObjectId(farmerId, 'Farmer');
  if (req.user.role === 'Financier') {
    const consent = await financeLoanService.findActiveConsent(
      farmerId,
      req.user._id,
      'HealthScore'
    );
    if (!consent) throw new FinanceError('Health-score consent is required', 403);
  }
  const score = await financeProfileService.getCurrentHealthScore(farmerId);
  return res.status(200).json({ success: true, data: score });
});

const recomputeHealthScore = asyncHandler(async (req, res) => {
  const farmerId =
    req.user.role === 'Farmer' ? req.user._id : req.params.farmerId || req.body.farmerId;
  if (!farmerId) throw new FinanceError('Farmer is required');
  requireObjectId(farmerId, 'Farmer');
  if (req.user.role !== 'Admin' && String(req.user._id) !== String(farmerId)) {
    throw new FinanceError('Only the farmer or an administrator can recompute this score', 403);
  }
  const { snapshot } = await financeProfileService.recomputeHealthScore(farmerId, {
    computedBy: req.user._id,
  });
  await recordAudit({
    actor: req.user._id,
    actorRole: req.user.role,
    action: 'FinancialHealthScoreRecomputed',
    entityType: 'FinancialHealthScore',
    entityId: snapshot._id,
    details: { farmer: farmerId, score: snapshot.score, band: snapshot.band },
  });
  return res.status(200).json({ success: true, data: snapshot });
});

const createApplication = asyncHandler(async (req, res) => {
  const application = await financeLoanService.createApplication({
    farmer: req.user,
    payload: req.body,
  });
  return res.status(201).json({ success: true, data: application });
});

const listApplications = asyncHandler(async (req, res) => {
  if (req.user.role === 'Farmer') {
    const applications = await LoanApplication.find({ farmer: req.user._id })
      .populate('latestOffer')
      .populate('acceptedOffer')
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({ success: true, count: applications.length, data: applications });
  }
  if (req.user.role === 'Financier') {
    let applications = await financeLoanService.listRequestsForFinancier(req.user._id);
    if (req.query.status) {
      applications = applications.filter((application) => application.status === req.query.status);
    }
    return res.status(200).json({ success: true, count: applications.length, data: applications });
  }
  const query = {};
  if (req.query.status) query.status = req.query.status;
  const applications = await LoanApplication.find(query)
    .populate('farmer', 'name walletAddress')
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();
  return res.status(200).json({ success: true, count: applications.length, data: applications });
});

const getApplication = asyncHandler(async (req, res) => {
  const application = await financeLoanService.getApplicationForUser({
    user: req.user,
    applicationId: req.params.applicationId,
  });
  const offers = await LoanOffer.find({ application: application._id })
    .populate('financier', 'name organization walletAddress')
    .sort({ createdAt: -1 })
    .lean();
  return res.status(200).json({ success: true, data: { application, offers } });
});

const shareApplication = asyncHandler(async (req, res) => {
  const application = await financeLoanService.shareApplication({
    farmer: req.user,
    applicationId: req.params.applicationId,
    financierId: req.body.financierId,
  });
  return res.status(200).json({ success: true, data: application });
});

const reviewApplication = asyncHandler(async (req, res) => {
  const application = await financeLoanService.setApplicationReview({
    financier: req.user,
    applicationId: req.params.applicationId,
    notes: req.body.notes,
  });
  return res.status(200).json({ success: true, data: application });
});

const withdrawApplication = asyncHandler(async (req, res) => {
  const application = await financeLoanService.withdrawApplication({
    farmer: req.user,
    applicationId: req.params.applicationId,
    reason: req.body.reason,
  });
  return res.status(200).json({ success: true, data: application });
});

const createOffer = asyncHandler(async (req, res) => {
  const offer = await financeLoanService.createOffer({
    financier: req.user,
    applicationId: req.params.applicationId,
    payload: req.body,
  });
  return res.status(201).json({ success: true, data: offer });
});

const listOffers = asyncHandler(async (req, res) => {
  const query = {};
  if (req.user.role === 'Farmer') query.farmer = req.user._id;
  else if (req.user.role === 'Financier') query.financier = req.user._id;
  if (req.query.status) query.status = req.query.status;
  const offers = await LoanOffer.find(query)
    .populate('application', 'applicationId requestedAmountPaise status')
    .populate('financier', 'name organization')
    .populate('farmer', 'name')
    .sort({ createdAt: -1 })
    .lean();
  return res.status(200).json({ success: true, count: offers.length, data: offers });
});

const acceptOffer = asyncHandler(async (req, res) => {
  const result = await financeLoanService.acceptOffer({
    farmer: req.user,
    offerId: req.params.offerId,
  });
  return res.status(200).json({ success: true, data: result });
});

const rejectOffer = asyncHandler(async (req, res) => {
  const offer = await financeLoanService.rejectOffer({
    farmer: req.user,
    offerId: req.params.offerId,
    reason: req.body.reason,
  });
  return res.status(200).json({ success: true, data: offer });
});

const withdrawOffer = asyncHandler(async (req, res) => {
  const offer = await financeLoanService.withdrawOffer({
    financier: req.user,
    offerId: req.params.offerId,
    reason: req.body.reason,
  });
  return res.status(200).json({ success: true, data: offer });
});

const listLoans = asyncHandler(async (req, res) => {
  await financeLoanService.markOverdueInstallments(
    req.user.role === 'Farmer'
      ? { farmerId: req.user._id }
      : req.user.role === 'Financier'
        ? { financierId: req.user._id }
        : {}
  );
  let loans = await financeLoanService.listLoansForUser({ user: req.user });
  if (req.query.status) {
    loans = loans.filter((loan) => loan.status === req.query.status);
  }
  return res.status(200).json({ success: true, count: loans.length, data: loans });
});

const getLoan = asyncHandler(async (req, res) => {
  await financeLoanService.markOverdueInstallments();
  const data = await financeLoanService.getLoanForUser({
    user: req.user,
    loanId: req.params.loanId,
  });
  const transactions = await BlockchainTransaction.find({
    entityType: 'Loan',
    entityId: data.loan._id,
  })
    .sort({ createdAt: -1 })
    .lean();
  return res.status(200).json({
    success: true,
    data: { ...data, transactions },
  });
});

const cancelLoan = asyncHandler(async (req, res) => {
  const loan = await financeLoanService.cancelLoanBeforeFunding({
    user: req.user,
    loanId: req.params.loanId,
    reason: req.body.reason,
  });
  return res.status(200).json({ success: true, data: loan });
});

const getLoanChainStatus = asyncHandler(async (req, res) => {
  const { loan } = await financeLoanService.getLoanForUser({
    user: req.user,
    loanId: req.params.loanId,
  });
  const onChainLoan = await microloanService.getOnChainLoan(loan.loanId);
  return res.status(200).json({
    success: true,
    data: {
      configured: microloanService.isConfigured(),
      contractAddress: microloanService.getConfig().address,
      chainId: microloanService.getConfig().chainId,
      loanId: loan.loanId,
      status: loan.status,
      onChainLoan,
    },
  });
});

const createLoanChain = asyncHandler(async (req, res) => {
  const result = await financeLoanService.createLoanOnChain({
    user: req.user,
    loanId: req.params.loanId,
  });
  return res.status(200).json({ success: true, data: result });
});

const acceptLoanChain = asyncHandler(async (req, res) => {
  const result = await financeLoanService.acceptLoanOnChain({
    user: req.user,
    loanId: req.params.loanId,
    txHash: req.body.txHash,
  });
  return res.status(200).json({ success: true, data: result });
});

const fundLoanChain = asyncHandler(async (req, res) => {
  const result = await financeLoanService.fundLoanOnChain({
    user: req.user,
    loanId: req.params.loanId,
    txHash: req.body.txHash,
  });
  return res.status(200).json({ success: true, data: result });
});

const disburseLoanChain = asyncHandler(async (req, res) => {
  const result = await financeLoanService.disburseLoanOnChain({
    user: req.user,
    loanId: req.params.loanId,
  });
  return res.status(200).json({ success: true, data: result });
});

const repayLoanChain = asyncHandler(async (req, res) => {
  const result = await financeLoanService.repayLoanOnChain({
    user: req.user,
    loanId: req.params.loanId,
    txHash: req.body.txHash,
  });
  return res.status(200).json({ success: true, data: result });
});

const getDashboard = asyncHandler(async (req, res) => {
  if (!['Financier', 'Admin'].includes(req.user.role)) {
    throw new FinanceError('Finance dashboard access is not available for this role', 403);
  }
  await financeLoanService.markOverdueInstallments(
    req.user.role === 'Financier' ? { financierId: req.user._id } : {}
  );
  const dashboard = await financeAnalyticsService.getFinancierDashboard(req.user._id);
  return res.status(200).json({ success: true, data: dashboard });
});

const getFarmerDashboard = asyncHandler(async (req, res) => {
  await financeLoanService.markOverdueInstallments({ farmerId: req.user._id });
  const dashboard = await financeAnalyticsService.getFarmerDashboard(req.user._id);
  return res.status(200).json({ success: true, data: dashboard });
});

const getAnalytics = asyncHandler(async (req, res) => {
  const analytics = await financeAnalyticsService.getAnalytics(req.user._id);
  return res.status(200).json({ success: true, data: analytics });
});

const listRepayments = asyncHandler(async (req, res) => {
  const query = {};
  if (req.user.role === 'Farmer') query.farmer = req.user._id;
  else if (req.user.role === 'Financier') query.financier = req.user._id;
  if (req.query.status) query.status = req.query.status;
  const repayments = await LoanInstallment.find(query)
    .populate('loan', 'loanId status principalPaise totalRepaymentPaise')
    .populate('farmer', 'name')
    .sort({ dueDate: -1 })
    .limit(1000)
    .lean();
  return res.status(200).json({ success: true, count: repayments.length, data: repayments });
});

const getCalendar = asyncHandler(async (req, res) => {
  const now = new Date();
  const start = req.query.start ? new Date(req.query.start) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = req.query.end ? new Date(req.query.end) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new FinanceError('Calendar start or end date is invalid');
  }
  const query = { dueDate: { $gte: start, $lt: end } };
  if (req.user.role === 'Farmer') query.farmer = req.user._id;
  else if (req.user.role === 'Financier') query.financier = req.user._id;
  const installments = await LoanInstallment.find(query)
    .populate('loan', 'loanId status')
    .sort({ dueDate: 1 })
    .lean();
  return res.status(200).json({ success: true, count: installments.length, data: installments });
});

const listTransactions = asyncHandler(async (req, res) => {
  const loanQuery = {};
  if (req.user.role === 'Farmer') loanQuery.farmer = req.user._id;
  else if (req.user.role === 'Financier') loanQuery.financier = req.user._id;
  else if (req.user.role !== 'Admin') {
    throw new FinanceError('Transaction access is not available for this role', 403);
  }
  const loanIds = await Loan.find(loanQuery).select('_id').lean();
  const query = { entityType: 'Loan', entityId: { $in: loanIds.map((loan) => loan._id) } };
  if (req.query.status) query.status = req.query.status;
  const transactions = await BlockchainTransaction.find(query)
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();
  return res.status(200).json({ success: true, count: transactions.length, data: transactions });
});

const listNotifications = asyncHandler(async (req, res) => {
  const query = { recipient: req.user._id };
  if (req.query.unread === 'true') query.isRead = false;
  const notifications = await FinanceNotification.find(query)
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return res.status(200).json({
    success: true,
    count: notifications.length,
    unread: notifications.filter((notification) => !notification.isRead).length,
    data: notifications,
  });
});

const markNotificationRead = asyncHandler(async (req, res) => {
  requireObjectId(req.params.notificationId, 'Notification');
  const notification = await FinanceNotification.findOneAndUpdate(
    { _id: req.params.notificationId, recipient: req.user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  );
  if (!notification) throw new FinanceError('Notification not found', 404);
  return res.status(200).json({ success: true, data: notification });
});

const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await FinanceNotification.updateMany(
    { recipient: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return res.status(200).json({ success: true, message: 'Notifications marked as read' });
});

const calculator = asyncHandler(async (req, res) => {
  const principalPaise = Number(req.body.principalPaise);
  const annualInterestRateBps = Number(req.body.annualInterestRateBps);
  const durationMonths = Number(req.body.durationMonths);
  if (!Number.isInteger(principalPaise) || principalPaise <= 0) {
    throw new FinanceError('Principal must be a positive integer number of paise');
  }
  if (!Number.isInteger(annualInterestRateBps) || annualInterestRateBps < 0 || annualInterestRateBps > 10000) {
    throw new FinanceError('Interest rate must be between 0 and 10000 basis points');
  }
  if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 120) {
    throw new FinanceError('Duration must be between 1 and 120 months');
  }
  const quote = quoteLoan({
    principalPaise,
    annualInterestRateBps,
    durationMonths,
    repaymentFrequency: req.body.repaymentFrequency || 'Monthly',
    interestMethod: req.body.interestMethod || 'ReducingBalance',
  });
  const affordability = calculateAffordability({
    monthlyIncomePaise: req.body.monthlyIncomePaise,
    monthlyExpensesPaise: req.body.monthlyExpensesPaise,
    existingDebtPaise: req.body.existingDebtPaise,
    annualInterestRateBps,
    durationMonths,
    repaymentFrequency: req.body.repaymentFrequency || 'Monthly',
    interestMethod: req.body.interestMethod || 'ReducingBalance',
    maxDtiBps: req.body.maxDtiBps || 4000,
  });
  return res.status(200).json({ success: true, data: { quote, affordability } });
});

const downloadReport = asyncHandler(async (req, res) => {
  const report = await financeReportService.generateReport({
    user: req.user,
    type: req.params.type,
    format: String(req.query.format || 'csv').toLowerCase(),
  });
  res.setHeader('Content-Type', report.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
  return res.send(report.buffer);
});

module.exports = {
  asyncHandler,
  registerFinancier,
  loginFinancier,
  getMyProfile,
  updateMyProfile,
  listFinanciersForAdmin,
  reviewFinancier,
  listVerifiedFinanciers,
  grantConsent,
  revokeConsent,
  listConsents,
  createExpense,
  listExpenses,
  deleteExpense,
  getMyFinancialProfile,
  getFarmerProfile,
  listFarmers,
  getHealthScore,
  recomputeHealthScore,
  createApplication,
  listApplications,
  getApplication,
  shareApplication,
  reviewApplication,
  withdrawApplication,
  createOffer,
  listOffers,
  acceptOffer,
  rejectOffer,
  withdrawOffer,
  listLoans,
  getLoan,
  getLoanChainStatus,
  createLoanChain,
  acceptLoanChain,
  fundLoanChain,
  disburseLoanChain,
  repayLoanChain,
  cancelLoan,
  getDashboard,
  getFarmerDashboard,
  getAnalytics,
  listRepayments,
  getCalendar,
  listTransactions,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  calculator,
  downloadReport,
};
