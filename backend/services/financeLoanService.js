const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const LoanApplication = require('../models/LoanApplication');
const LoanOffer = require('../models/LoanOffer');
const Loan = require('../models/Loan');
const LoanInstallment = require('../models/LoanInstallment');
const LoanRepayment = require('../models/LoanRepayment');
const FinancialConsent = require('../models/FinancialConsent');
const BlockchainTransaction = require('../models/BlockchainTransaction');
const { recomputeHealthScore } = require('./financeProfileService');
const {
  quoteLoan,
  buildSchedule,
} = require('./financeCalculationService');
const { createNotification, recordAudit } = require('./financeNotificationService');
const microloanService = require('./microloanService');
const { assertRecordCurrentDeployment, buildCurrentChainMetadata, decorateBlockchainTransaction, getExpectedDeploymentId } = require('./deploymentGenerationService');

const OPEN_APPLICATION_STATUSES = [
  'Submitted',
  'UnderReview',
  'OffersReceived',
  'Accepted',
];
const PRE_FUNDING_LOAN_STATUSES = [
  'AwaitingOnChain',
  'OfferedOnChain',
  'AcceptedOnChain',
];
const ACTIVE_LOAN_STATUSES = ['Funded', 'Active'];
const ALL_CONSENT_SCOPES = [
  'FinancialProfile',
  'HealthScore',
  'Applications',
  'LoanServicing',
];

class FinanceError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'FinanceError';
    this.statusCode = statusCode;
  }
}

const assertObjectId = (value, label = 'Identifier') => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new FinanceError(`${label} is invalid`);
  }
};

const assertPositiveInteger = (value, label) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new FinanceError(`${label} must be a positive whole number`);
  }
  return number;
};

const generateReference = (prefix) => {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${prefix}-${stamp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};

const autoRepaymentBpsForOffer = (offer) => Number(offer.autoRepaymentBps || 0);

const termsVersionForOffer = (offer) =>
  autoRepaymentBpsForOffer(offer) > 0 ? '2.0' : '1.0';

const termsHashForOffer = (offer) => {
  const autoRepaymentBps = autoRepaymentBpsForOffer(offer);
  const payload = {
    applicationId: String(offer.application),
    financierId: String(offer.financier),
    farmerId: String(offer.farmer),
    amountPaise: offer.amountPaise,
    annualInterestRateBps: offer.annualInterestRateBps,
    durationMonths: offer.durationMonths,
    repaymentFrequency: offer.repaymentFrequency,
    interestMethod: offer.interestMethod,
    processingFeePaise: offer.processingFeePaise || 0,
    totalInterestPaise: offer.quote.totalInterestPaise,
    totalRepaymentPaise: offer.quote.totalRepaymentPaise,
    termsVersion: termsVersionForOffer(offer),
  };
  if (autoRepaymentBps > 0) payload.autoRepaymentBps = autoRepaymentBps;
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');
};

const parseAutoRepaymentBps = (value) => {
  if (value === undefined || value === null || value === '') return 0;
  const bps = Number(value);
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
    throw new FinanceError(
      'Automatic repayment percentage must be an integer between 0 and 10000 basis points'
    );
  }
  return bps;
};

const findActiveConsent = async (farmerId, financierId, scope) => {
  const consent = await FinancialConsent.findOne({
    farmer: farmerId,
    financier: financierId,
    status: 'Active',
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  });
  if (!consent) return null;
  if (scope && !consent.scopes.includes(scope)) return null;
  return consent;
};

const grantConsent = async ({
  farmer,
  financierId,
  scopes = ALL_CONSENT_SCOPES,
  expiresAt = null,
  notes = '',
}) => {
  assertObjectId(financierId, 'Financier');
  const financier = await User.findById(financierId);
  if (!financier || financier.role !== 'Financier') {
    throw new FinanceError('Financier not found', 404);
  }
  if (financier.financierProfile?.verificationStatus !== 'Verified') {
    throw new FinanceError('Consent can only be granted to a verified financier');
  }

  const allowedScopes = (Array.isArray(scopes) ? scopes : []).filter((scope) =>
    ALL_CONSENT_SCOPES.includes(scope)
  );
  if (!allowedScopes.length) {
    throw new FinanceError('At least one valid consent scope is required');
  }

  const consent = await FinancialConsent.findOneAndUpdate(
    { farmer: farmer._id, financier: financier._id },
    {
      $set: {
        scopes: allowedScopes,
        status: 'Active',
        grantedAt: new Date(),
        revokedAt: null,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        notes: notes ? String(notes).slice(0, 1000) : '',
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  await LoanApplication.updateMany(
    {
      farmer: farmer._id,
      status: { $in: OPEN_APPLICATION_STATUSES },
      'consent.financier': { $exists: false },
    },
    {
      $set: {
        'consent.financier': financier._id,
        'consent.consentId': consent._id,
        'consent.grantedAt': consent.grantedAt,
      },
    }
  );

  await createNotification({
    recipient: financier._id,
    recipientRole: 'Financier',
    type: 'ConsentUpdated',
    title: 'Farmer shared financial data',
    message: `${farmer.name} granted access to their agricultural finance profile.`,
    link: '/finance/farmers',
    relatedEntity: { type: 'FinancialConsent', id: consent._id },
  });

  await recordAudit({
    actor: farmer._id,
    actorRole: farmer.role,
    action: 'ConsentGranted',
    entityType: 'FinancialConsent',
    entityId: consent._id,
    details: { financier: financier._id, scopes: allowedScopes },
  });

  return consent;
};

const revokeConsent = async ({ farmer, financierId }) => {
  assertObjectId(financierId, 'Financier');
  const consent = await FinancialConsent.findOne({
    farmer: farmer._id,
    financier: financierId,
    status: 'Active',
  });
  if (!consent) {
    throw new FinanceError('Active consent not found', 404);
  }
  consent.status = 'Revoked';
  consent.revokedAt = new Date();
  await consent.save();
  await recordAudit({
    actor: farmer._id,
    actorRole: farmer.role,
    action: 'ConsentRevoked',
    entityType: 'FinancialConsent',
    entityId: consent._id,
    details: { financier: financierId },
  });
  return consent;
};

const listVerifiedFinanciers = async () => {
  return User.find({
    role: 'Financier',
    'financierProfile.verificationStatus': 'Verified',
    isActive: true,
  })
    .select('name organization walletAddress financierProfile.organizationName financierProfile.city financierProfile.state')
    .sort({ name: 1 })
    .lean();
};

const createApplication = async ({ farmer, payload }) => {
  if (!farmer || farmer.role !== 'Farmer') {
    throw new FinanceError('Only a farmer account can request a loan', 403);
  }

  const requestedAmountPaise = assertPositiveInteger(
    payload.requestedAmountPaise,
    'Requested amount'
  );
  if (requestedAmountPaise > 50000000) {
    throw new FinanceError('Requested amount exceeds the prototype limit of INR 5,00,000');
  }
  if (!payload.purpose) {
    throw new FinanceError('Loan purpose is required');
  }
  const durationMonths = assertPositiveInteger(payload.durationMonths, 'Duration');
  if (durationMonths > 120) {
    throw new FinanceError('Duration cannot exceed 120 months');
  }

  const existingApplication = await LoanApplication.findOne({
    farmer: farmer._id,
    status: { $in: OPEN_APPLICATION_STATUSES },
  });
  if (existingApplication) {
    throw new FinanceError('You already have an open loan application', 409);
  }

  const existingLoan = await Loan.findOne({
    farmer: farmer._id,
    status: { $in: [...PRE_FUNDING_LOAN_STATUSES, ...ACTIVE_LOAN_STATUSES] },
  });
  if (existingLoan) {
    throw new FinanceError('A farmer can have only one active or in-progress loan', 409);
  }

  const { snapshot } = await recomputeHealthScore(farmer._id, {
    computedBy: farmer._id,
  });

  let consent = null;
  const financierId = payload.financierId || payload.shareWithFinancierId;
  if (financierId) {
    consent = await grantConsent({
      farmer,
      financierId,
      scopes: ALL_CONSENT_SCOPES,
      notes: 'Granted when submitting a loan application',
    });
  }

  const expectedSaleDate = payload.expectedSaleDate
    ? new Date(payload.expectedSaleDate)
    : null;
  if (expectedSaleDate && Number.isNaN(expectedSaleDate.getTime())) {
    throw new FinanceError('Expected sale date is invalid');
  }

  const application = await LoanApplication.create({
    applicationId: generateReference('LNA'),
    farmer: farmer._id,
    requestedAmountPaise,
    purpose: payload.purpose,
    purposeNotes: payload.purposeNotes || '',
    cropSeason: payload.cropSeason || '',
    expectedSaleDate,
    durationMonths,
    repaymentFrequency: payload.repaymentFrequency || 'Monthly',
    status: 'Submitted',
    healthScore: {
      snapshot: snapshot._id,
      score: snapshot.score,
      band: snapshot.band,
      computedAt: snapshot.computedAt,
    },
    consent: consent
      ? {
          financier: consent.financier,
          consentId: consent._id,
          grantedAt: consent.grantedAt,
        }
      : {},
    timeline: [
      {
        action: 'Submitted',
        actor: farmer._id,
        actorRole: farmer.role,
        notes: 'Loan application submitted',
      },
    ],
  });

  if (consent) {
    await createNotification({
      recipient: consent.financier,
      recipientRole: 'Financier',
      type: 'ApplicationSubmitted',
      title: 'New loan application',
      message: `${farmer.name} requested ${requestedAmountPaise} paise for ${payload.purpose}.`,
      link: '/finance/loan-requests',
      relatedEntity: { type: 'LoanApplication', id: application._id },
    });
  }

  await recordAudit({
    actor: farmer._id,
    actorRole: farmer.role,
    action: 'LoanApplicationSubmitted',
    entityType: 'LoanApplication',
    entityId: application._id,
    details: { requestedAmountPaise, purpose: payload.purpose },
  });

  return application;
};

const shareApplication = async ({ farmer, applicationId, financierId }) => {
  assertObjectId(applicationId, 'Application');
  const application = await LoanApplication.findOne({
    _id: applicationId,
    farmer: farmer._id,
  });
  if (!application) {
    throw new FinanceError('Loan application not found', 404);
  }
  if (!OPEN_APPLICATION_STATUSES.includes(application.status)) {
    throw new FinanceError('This application can no longer be shared');
  }
  const consent = await grantConsent({
    farmer,
    financierId,
    scopes: ALL_CONSENT_SCOPES,
    notes: 'Granted for a loan application',
  });
  application.consent = {
    financier: consent.financier,
    consentId: consent._id,
    grantedAt: consent.grantedAt,
  };
  application.timeline.push({
    action: 'SharedWithFinancier',
    actor: farmer._id,
    actorRole: farmer.role,
    notes: 'Financial data shared with a verified financier',
  });
  await application.save();
  return application;
};

const listApplicationsForFarmer = async (farmerId) => {
  return LoanApplication.find({ farmer: farmerId })
    .sort({ createdAt: -1 })
    .lean();
};

const listRequestsForFinancier = async (financierId) => {
  const consents = await FinancialConsent.find({
    financier: financierId,
    status: 'Active',
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: new Date() } }],
  })
    .select('farmer')
    .lean();
  const farmerIds = consents.map((consent) => consent.farmer);
  if (!farmerIds.length) return [];

  return LoanApplication.find({
    farmer: { $in: farmerIds },
    status: { $in: OPEN_APPLICATION_STATUSES },
  })
    .populate('farmer', 'name walletAddress farmerProfile.city farmerProfile.state farmerProfile.cropType farmerProfile.landArea')
    .populate('latestOffer')
    .sort({ createdAt: -1 })
    .lean();
};

const getApplicationForUser = async ({ user, applicationId }) => {
  assertObjectId(applicationId, 'Application');
  const application = await LoanApplication.findById(applicationId)
    .populate('farmer', 'name email walletAddress farmerProfile.city farmerProfile.state farmerProfile.cropType farmerProfile.landArea farmerProfile.licenseStatus')
    .populate('latestOffer')
    .populate('acceptedOffer');
  if (!application) {
    throw new FinanceError('Loan application not found', 404);
  }
  const farmerId = String(application.farmer._id);
  const isFarmer = user.role === 'Farmer' && farmerId === String(user._id);
  const isAdmin = user.role === 'Admin';
  const isFinancier =
    user.role === 'Financier' &&
    (await findActiveConsent(farmerId, user._id, 'Applications'));
  if (!isFarmer && !isAdmin && !isFinancier) {
    throw new FinanceError('You do not have access to this application', 403);
  }
  return application;
};

const setApplicationReview = async ({ financier, applicationId, notes = '' }) => {
  assertObjectId(applicationId, 'Application');
  const application = await LoanApplication.findById(applicationId);
  if (!application) {
    throw new FinanceError('Loan application not found', 404);
  }
  if (!['Submitted', 'OffersReceived'].includes(application.status)) {
    throw new FinanceError('Application cannot be moved under review');
  }
  if (!(await findActiveConsent(application.farmer, financier._id, 'Applications'))) {
    throw new FinanceError('The farmer has not granted consent for this application', 403);
  }
  application.status = 'UnderReview';
  application.timeline.push({
    action: 'UnderReview',
    actor: financier._id,
    actorRole: financier.role,
    notes: String(notes || '').slice(0, 1000),
  });
  await application.save();
  await createNotification({
    recipient: application.farmer,
    recipientRole: 'Farmer',
    type: 'ApplicationReview',
    title: 'Loan application under review',
    message: 'A verified financier is reviewing your loan application.',
    link: '/dashboard/farmer?tab=finance',
    relatedEntity: { type: 'LoanApplication', id: application._id },
  });
  return application;
};

const createOffer = async ({ financier, applicationId, payload }) => {
  if (financier.financierProfile?.verificationStatus !== 'Verified') {
    throw new FinanceError('Only a verified financier can make an offer', 403);
  }
  assertObjectId(applicationId, 'Application');
  const application = await LoanApplication.findById(applicationId);
  if (!application) {
    throw new FinanceError('Loan application not found', 404);
  }
  if (!['Submitted', 'UnderReview', 'OffersReceived'].includes(application.status)) {
    throw new FinanceError('This application is not open for offers');
  }
  if (!(await findActiveConsent(application.farmer, financier._id, 'Applications'))) {
    throw new FinanceError('The farmer has not granted consent to this financier', 403);
  }

  const amountPaise = assertPositiveInteger(payload.amountPaise, 'Offer amount');
  if (amountPaise > application.requestedAmountPaise) {
    throw new FinanceError('Offer amount cannot exceed the requested amount');
  }
  const annualInterestRateBps = Number(payload.annualInterestRateBps);
  if (!Number.isInteger(annualInterestRateBps) || annualInterestRateBps < 0 || annualInterestRateBps > 10000) {
    throw new FinanceError('Interest rate must be an integer between 0 and 10000 basis points');
  }
  const durationMonths = assertPositiveInteger(payload.durationMonths, 'Duration');
  if (durationMonths > 120) {
    throw new FinanceError('Duration cannot exceed 120 months');
  }
  const repaymentFrequency = payload.repaymentFrequency || application.repaymentFrequency;
  const interestMethod = payload.interestMethod || 'ReducingBalance';
  const autoRepaymentBps = parseAutoRepaymentBps(payload.autoRepaymentBps);

  const pending = await LoanOffer.findOne({
    application: application._id,
    financier: financier._id,
    status: 'Pending',
  });
  if (pending) {
    throw new FinanceError('You already have a pending offer for this application', 409);
  }

  const quote = quoteLoan({
    principalPaise: amountPaise,
    annualInterestRateBps,
    durationMonths,
    repaymentFrequency,
    interestMethod,
  });

  const validUntil = payload.validUntil
    ? new Date(payload.validUntil)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(validUntil.getTime()) || validUntil <= new Date()) {
    throw new FinanceError('Offer validity date must be in the future');
  }

  const offer = await LoanOffer.create({
    offerId: generateReference('LNO'),
    application: application._id,
    farmer: application.farmer,
    financier: financier._id,
    amountPaise,
    annualInterestRateBps,
    durationMonths,
    repaymentFrequency,
    interestMethod,
    autoRepaymentBps,
    processingFeePaise: Number(payload.processingFeePaise) || 0,
    conditions: payload.conditions || '',
    validUntil,
    status: 'Pending',
    quote: {
      periods: quote.periods,
      periodsPerYear: quote.periodsPerYear,
      periodicRateBps: quote.periodicRateBps,
      totalInterestPaise: quote.totalInterestPaise,
      totalRepaymentPaise: quote.totalRepaymentPaise,
      averageInstallmentPaise: quote.averageInstallmentPaise,
    },
    healthScore: {
      snapshot: application.healthScore?.snapshot,
      score: application.healthScore?.score,
      band: application.healthScore?.band,
    },
  });

  application.status = 'OffersReceived';
  application.latestOffer = offer._id;
  application.timeline.push({
    action: 'OfferCreated',
    actor: financier._id,
    actorRole: financier.role,
    notes: `Offer ${offer.offerId} created`,
  });
  await application.save();

  await createNotification({
    recipient: application.farmer,
    recipientRole: 'Farmer',
    type: 'OfferReceived',
    title: 'New loan offer',
    message:
      `${financier.name} made a loan offer with ${(annualInterestRateBps / 100).toFixed(2)}% annual interest` +
      (autoRepaymentBps > 0
        ? ` and automatic crop-sale repayment of ${(autoRepaymentBps / 100).toFixed(2)}%.`
        : '.'),
    link: '/dashboard/farmer?tab=finance',
    relatedEntity: { type: 'LoanOffer', id: offer._id },
  });
  await recordAudit({
    actor: financier._id,
    actorRole: financier.role,
    action: 'LoanOfferCreated',
    entityType: 'LoanOffer',
    entityId: offer._id,
    details: {
      application: application._id,
      amountPaise,
      annualInterestRateBps,
      interestMethod,
      autoRepaymentBps,
    },
  });

  return offer;
};

const acceptOffer = async ({ farmer, offerId }) => {
  assertObjectId(offerId, 'Offer');
  const offer = await LoanOffer.findById(offerId);
  if (!offer) {
    throw new FinanceError('Loan offer not found', 404);
  }
  if (String(offer.farmer) !== String(farmer._id)) {
    throw new FinanceError('You do not own this loan offer', 403);
  }
  if (offer.status !== 'Pending') {
    throw new FinanceError('This offer is no longer pending');
  }
  if (offer.validUntil.getTime() < Date.now()) {
    offer.status = 'Expired';
    offer.decision = { status: 'Expired', reason: 'Offer validity elapsed', actedAt: new Date() };
    await offer.save();
    throw new FinanceError('This offer has expired');
  }

  const application = await LoanApplication.findById(offer.application);
  if (!application) {
    throw new FinanceError('Loan application not found', 404);
  }
  if (!['Submitted', 'UnderReview', 'OffersReceived'].includes(application.status)) {
    throw new FinanceError('This application is no longer open');
  }
  if (!(await findActiveConsent(farmer._id, offer.financier, 'Applications'))) {
    throw new FinanceError('Financial-data consent is required before accepting an offer', 403);
  }

  const existingLoan = await Loan.findOne({
    farmer: farmer._id,
    status: { $in: [...PRE_FUNDING_LOAN_STATUSES, ...ACTIVE_LOAN_STATUSES] },
  });
  if (existingLoan) {
    throw new FinanceError('A farmer can have only one active or in-progress loan', 409);
  }

  const acceptedAt = new Date();
  offer.status = 'Accepted';
  offer.decision = {
    status: 'Accepted',
    reason: '',
    actedBy: farmer._id,
    actedAt: acceptedAt,
  };
  await offer.save();

  const autoRepaymentBps = autoRepaymentBpsForOffer(offer);
  const termsHash = termsHashForOffer(offer);
  const termsVersion = termsVersionForOffer(offer);
  const loan = await Loan.create({
    loanId: generateReference('LN'),
    application: application._id,
    offer: offer._id,
    farmer: farmer._id,
    financier: offer.financier,
    principalPaise: offer.amountPaise,
    annualInterestRateBps: offer.annualInterestRateBps,
    durationMonths: offer.durationMonths,
    repaymentFrequency: offer.repaymentFrequency,
    interestMethod: offer.interestMethod,
    periods: offer.quote.periods,
    totalInterestPaise: offer.quote.totalInterestPaise,
    totalRepaymentPaise: offer.quote.totalRepaymentPaise,
    status: 'AwaitingOnChain',
    terms: {
      acceptedAt,
      termsVersion,
      termsHash,
      snapshot: {
        principalPaise: offer.amountPaise,
        annualInterestRateBps: offer.annualInterestRateBps,
        durationMonths: offer.durationMonths,
        repaymentFrequency: offer.repaymentFrequency,
        interestMethod: offer.interestMethod,
        periods: offer.quote.periods,
        totalInterestPaise: offer.quote.totalInterestPaise,
        totalRepaymentPaise: offer.quote.totalRepaymentPaise,
        autoRepaymentBps,
      },
    },
    autoRepayment: {
      bps: autoRepaymentBps,
      required: autoRepaymentBps > 0,
      authorized: false,
    },
    balance: {
      principalOutstandingPaise: offer.amountPaise,
      interestOutstandingPaise: offer.quote.totalInterestPaise,
      totalRepaidPaise: 0,
      principalRepaidPaise: 0,
      interestPaidPaise: 0,
      nextDueDate: null,
    },
    timeline: [
      {
        action: 'TermsAccepted',
        actor: farmer._id,
        actorRole: farmer.role,
        notes: `Terms accepted for offer ${offer.offerId}`,
        at: acceptedAt,
      },
    ],
  });

  const schedule = buildSchedule(
    {
      principalPaise: loan.principalPaise,
      totalInterestPaise: loan.totalInterestPaise,
      periods: loan.periods,
      periodsPerYear: offer.quote.periodsPerYear,
      annualInterestRateBps: loan.annualInterestRateBps,
      interestMethod: loan.interestMethod,
    },
    new Date()
  );
  await LoanInstallment.insertMany(
    schedule.map((item) => ({
      loan: loan._id,
      farmer: loan.farmer,
      financier: loan.financier,
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate,
      principalPaise: item.principalPaise,
      interestPaise: item.interestPaise,
      amountPaise: item.amountPaise,
      status: 'Upcoming',
    }))
  );
  loan.balance.nextDueDate = schedule[0]?.dueDate;
  await loan.save();

  application.status = 'Accepted';
  application.acceptedOffer = offer._id;
  application.decision = {
    status: 'Accepted',
    reason: '',
    actedBy: farmer._id,
    actedAt: acceptedAt,
  };
  application.timeline.push({
    action: 'OfferAccepted',
    actor: farmer._id,
    actorRole: farmer.role,
    notes: `Offer ${offer.offerId} accepted; terms hash ${termsHash}`,
  });
  await application.save();

  await LoanOffer.updateMany(
    {
      application: application._id,
      _id: { $ne: offer._id },
      status: 'Pending',
    },
    {
      $set: {
        status: 'Withdrawn',
        'decision.status': 'Withdrawn',
        'decision.reason': 'Another offer was accepted by the farmer',
        'decision.actedAt': acceptedAt,
      },
    }
  );

  await createNotification({
    recipient: offer.financier,
    recipientRole: 'Financier',
    type: 'OfferAccepted',
    title: 'Loan offer accepted',
    message: `${farmer.name} accepted your loan offer ${offer.offerId}.`,
    link: `/finance/loans/${loan._id}`,
    relatedEntity: { type: 'Loan', id: loan._id },
  });
  await recordAudit({
    actor: farmer._id,
    actorRole: farmer.role,
    action: 'LoanOfferAccepted',
    entityType: 'Loan',
    entityId: loan._id,
    details: {
      offer: offer._id,
      application: application._id,
      termsHash,
      termsVersion,
      principalPaise: loan.principalPaise,
      autoRepaymentBps,
    },
  });

  return { offer, application, loan };
};

const rejectOffer = async ({ farmer, offerId, reason = '' }) => {
  assertObjectId(offerId, 'Offer');
  const offer = await LoanOffer.findById(offerId);
  if (!offer || String(offer.farmer) !== String(farmer._id)) {
    throw new FinanceError('Loan offer not found', 404);
  }
  if (offer.status !== 'Pending') {
    throw new FinanceError('Only a pending offer can be rejected');
  }
  offer.status = 'Rejected';
  offer.decision = {
    status: 'Rejected',
    reason: String(reason || '').slice(0, 1000),
    actedBy: farmer._id,
    actedAt: new Date(),
  };
  await offer.save();

  await createNotification({
    recipient: offer.financier,
    recipientRole: 'Financier',
    type: 'OfferRejected',
    title: 'Loan offer declined',
    message: `${farmer.name} declined loan offer ${offer.offerId}.`,
    link: '/finance/loan-requests',
    relatedEntity: { type: 'LoanOffer', id: offer._id },
  });
  return offer;
};

const withdrawOffer = async ({ financier, offerId, reason = '' }) => {
  assertObjectId(offerId, 'Offer');
  const offer = await LoanOffer.findById(offerId);
  if (!offer || String(offer.financier) !== String(financier._id)) {
    throw new FinanceError('Loan offer not found', 404);
  }
  if (offer.status !== 'Pending') {
    throw new FinanceError('Only a pending offer can be withdrawn');
  }
  offer.status = 'Withdrawn';
  offer.decision = {
    status: 'Withdrawn',
    reason: String(reason || '').slice(0, 1000),
    actedBy: financier._id,
    actedAt: new Date(),
  };
  await offer.save();
  return offer;
};

const withdrawApplication = async ({ farmer, applicationId, reason = '' }) => {
  assertObjectId(applicationId, 'Application');
  const application = await LoanApplication.findOne({
    _id: applicationId,
    farmer: farmer._id,
  });
  if (!application) {
    throw new FinanceError('Loan application not found', 404);
  }
  if (!['Submitted', 'UnderReview', 'OffersReceived'].includes(application.status)) {
    throw new FinanceError('This application can no longer be withdrawn');
  }
  application.status = 'Withdrawn';
  application.decision = {
    status: 'Withdrawn',
    reason: String(reason || '').slice(0, 1000),
    actedBy: farmer._id,
    actedAt: new Date(),
  };
  application.timeline.push({
    action: 'Withdrawn',
    actor: farmer._id,
    actorRole: farmer.role,
    notes: String(reason || '').slice(0, 1000),
  });
  await application.save();
  await LoanOffer.updateMany(
    { application: application._id, status: 'Pending' },
    {
      $set: {
        status: 'Withdrawn',
        'decision.status': 'Withdrawn',
        'decision.reason': 'Application withdrawn by farmer',
        'decision.actedAt': new Date(),
      },
    }
  );
  if (application.consent?.financier) {
    await createNotification({
      recipient: application.consent.financier,
      recipientRole: 'Financier',
      type: 'ApplicationReview',
      title: 'Loan application withdrawn',
      message: `${farmer.name} withdrew loan application ${application.applicationId}.`,
      link: '/finance/loan-requests',
      relatedEntity: { type: 'LoanApplication', id: application._id },
    });
  }
  return application;
};

const listLoansForUser = async ({ user }) => {
  const query = {};
  if (user.role === 'Farmer') query.farmer = user._id;
  else if (user.role === 'Financier') query.financier = user._id;
  else if (user.role !== 'Admin') {
    throw new FinanceError('Loan access is not available for this role', 403);
  }
  return Loan.find(query)
    .populate('farmer', 'name walletAddress farmerProfile.city farmerProfile.state')
    .populate('financier', 'name organization walletAddress')
    .sort({ createdAt: -1 })
    .lean();
};

const getLoanForUser = async ({ user, loanId }) => {
  assertObjectId(loanId, 'Loan');
  const loan = await Loan.findById(loanId)
    .populate('farmer', 'name email walletAddress phoneNumber farmerProfile')
    .populate('financier', 'name email walletAddress organization financierProfile')
    .populate('application')
    .populate('offer');
  if (!loan) {
    throw new FinanceError('Loan not found', 404);
  }
  const isFarmer = user.role === 'Farmer' && String(loan.farmer._id) === String(user._id);
  const isFinancier =
    user.role === 'Financier' && String(loan.financier._id) === String(user._id);
  if (!isFarmer && !isFinancier && user.role !== 'Admin') {
    throw new FinanceError('You do not have access to this loan', 403);
  }
  const installments = await LoanInstallment.find({ loan: loan._id }).sort({
    installmentNumber: 1,
  });
  const repayments = await LoanRepayment.find({ loan: loan._id })
    .populate('cropSale', 'saleId batchId')
    .sort({ paidAt: -1 })
    .lean();
  return { loan, installments, repayments };
};

const cancelLoanBeforeFunding = async ({ user, loanId, reason = '' }) => {
  assertObjectId(loanId, 'Loan');
  const loan = await Loan.findById(loanId);
  if (!loan) {
    throw new FinanceError('Loan not found', 404);
  }
  assertLoanChainWritable(loan);
  const isFarmer = user.role === 'Farmer' && String(loan.farmer) === String(user._id);
  const isFinancier =
    user.role === 'Financier' && String(loan.financier) === String(user._id);
  if (!isFarmer && !isFinancier && user.role !== 'Admin') {
    throw new FinanceError('You do not have access to this loan', 403);
  }
  if (!PRE_FUNDING_LOAN_STATUSES.includes(loan.status)) {
    throw new FinanceError('Only a loan that has not been funded can be cancelled');
  }

  let cancellationTxHash = '';
  if (loan.chain?.createTxHash) {
    if (user.role === 'Farmer') {
      throw new FinanceError(
        'The financier or an admin must cancel a loan that has been recorded on-chain',
        403
      );
    }
    const { verification } = await microloanService.cancelLoanOnChain({
      loanId: loan.loanId,
    });
    await microloanService.recordVerifiedTransaction({
      loan,
      action: 'LoanCancelled',
      verification,
      actor: user,
    });
    cancellationTxHash = verification.txHash;
    loan.chain = {
      ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}),
      ...buildCurrentChainMetadata({
        contractName: 'Microloan',
        contractAddress: verification.contractAddress,
        chainId: verification.chainId,
      }),
      cancelTxHash: verification.txHash,
      cancelBlockNumber: verification.blockNumber,
      lastVerifiedAt: new Date(),
    };
  }

  loan.status = 'Cancelled';
  loan.timeline.push({
    action: cancellationTxHash ? 'CancelledOnChainBeforeFunding' : 'CancelledBeforeFunding',
    actor: user._id,
    actorRole: user.role,
    notes: String(reason || '').slice(0, 1000),
    txHash: cancellationTxHash,
  });
  await loan.save();
  await LoanInstallment.deleteMany({ loan: loan._id });
  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'LoanCancelledBeforeFunding',
    entityType: 'Loan',
    entityId: loan._id,
    details: { reason: String(reason || '').slice(0, 1000) },
  });
  return loan;
};

const assertLoanChainWritable = (loan) => {
  if (loan?.chain?.historicalState === 'HistoricalUnverified') {
    throw new FinanceError(
      'This loan belongs to a retired chain instance. Its historical on-chain state is unverified and cannot be used to submit transactions on the fresh chain.',
      409
    );
  }
};

const loadLoanForChain = async (loanId) => {
  assertObjectId(loanId, 'Loan');
  const loan = await Loan.findById(loanId)
    .populate('farmer', 'name email walletAddress')
    .populate('financier', 'name email walletAddress organization');
  if (!loan) throw new FinanceError('Loan not found', 404);
  assertLoanChainWritable(loan);
  return loan;
};

const setChainState = (loan, verification) => {
  loan.chain = {
    ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}),
    contractAddress: verification.contractAddress,
    chainId: verification.chainId,
    isMock: false,
    lastVerifiedAt: new Date(),
  };
};

const createLoanOnChain = async ({ user, loanId }) => {
  const loan = await loadLoanForChain(loanId);
  const isFinancier =
    user.role === 'Financier' && String(loan.financier._id) === String(user._id);
  if (!isFinancier && user.role !== 'Admin') {
    throw new FinanceError('Only the financier or an admin can create the on-chain loan', 403);
  }
  if (loan.status !== 'AwaitingOnChain') {
    throw new FinanceError('This loan is not awaiting on-chain creation');
  }
  if (loan.chain?.createTxHash) {
    throw new FinanceError('This loan already has an on-chain transaction');
  }

  const { verification, onChainLoan } = await microloanService.createLoanOnChain({
    loan,
  });

  await microloanService.recordVerifiedTransaction({
    loan,
    action: 'LoanCreated',
    verification,
    actor: user,
  });

  loan.chain = {
    ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}),
    ...buildCurrentChainMetadata({ contractName: 'Microloan', contractAddress: verification.contractAddress, chainId: verification.chainId }),
    onChainLoanId: loan.loanId,
    createTxHash: verification.txHash,
    createBlockNumber: verification.blockNumber,
  };
  loan.autoRepayment = {
    ...(loan.autoRepayment?.toObject ? loan.autoRepayment.toObject() : loan.autoRepayment || {}),
    bps: Number(onChainLoan.autoRepaymentBps || loan.autoRepayment?.bps || 0),
    required: Number(onChainLoan.autoRepaymentBps || 0) > 0,
    authorized: Boolean(onChainLoan.autoRepaymentAuthorized),
  };
  loan.status = 'OfferedOnChain';
  loan.timeline.push({
    action: 'LoanCreatedOnChain',
    actor: user._id,
    actorRole: user.role,
    notes: `On-chain loan ${loan.loanId} created`,
    txHash: verification.txHash,
  });
  await loan.save();

  await createNotification({
    recipient: loan.farmer._id,
    recipientRole: 'Farmer',
    type: 'LoanOnChain',
    title: 'Loan agreement recorded on-chain',
    message: `Loan ${loan.loanId} is ready for your wallet acceptance.`,
    link: '/dashboard/farmer?tab=finance',
    relatedEntity: { type: 'Loan', id: loan._id },
  });
  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'LoanCreatedOnChain',
    entityType: 'Loan',
    entityId: loan._id,
    details: {
      loanId: loan.loanId,
      txHash: verification.txHash,
      onChainStatus: onChainLoan.status,
    },
  });
  return { loan, verification, onChainLoan };
};

const acceptLoanOnChain = async ({ user, loanId, txHash }) => {
  const loan = await loadLoanForChain(loanId);
  if (user.role !== 'Farmer' || String(loan.farmer._id) !== String(user._id)) {
    throw new FinanceError('Only the borrowing farmer can accept the on-chain loan', 403);
  }
  if (loan.status !== 'OfferedOnChain') {
    throw new FinanceError('This loan is not awaiting on-chain acceptance');
  }
  if (!user.walletAddress) {
    throw new FinanceError('Connect your farmer wallet before accepting on-chain');
  }

  const autoRepaymentBps = Number(loan.autoRepayment?.bps || 0);
  const verification = await microloanService.verifyAction({
    txHash,
    eventName: 'LoanAccepted',
    actorWallet: user.walletAddress,
    loanId: loan.loanId,
    validateEvent: (args) =>
      microloanService.matchesIndexedString(args.loanId, loan.loanId) &&
      microloanService.normalizeAddress(args.farmer) ===
        microloanService.normalizeAddress(user.walletAddress),
    validate: async (onChainLoan) =>
      onChainLoan.status === 2 &&
      onChainLoan.autoRepaymentBps === autoRepaymentBps &&
      (autoRepaymentBps === 0 || onChainLoan.autoRepaymentAuthorized),
  });

  await microloanService.recordVerifiedTransaction({
    loan,
    action: 'LoanAccepted',
    verification,
    actor: user,
  });

  setChainState(loan, verification);
  loan.chain = { ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}), ...buildCurrentChainMetadata({ contractName: 'Microloan', contractAddress: verification.contractAddress, chainId: verification.chainId }), acceptTxHash: verification.txHash, acceptBlockNumber: verification.blockNumber };
  loan.autoRepayment = {
    ...(loan.autoRepayment?.toObject ? loan.autoRepayment.toObject() : loan.autoRepayment || {}),
    bps: autoRepaymentBps,
    required: autoRepaymentBps > 0,
    authorized: autoRepaymentBps > 0,
    authorizedAt:
      autoRepaymentBps > 0 ? verification.blockTimestamp : loan.autoRepayment?.authorizedAt,
    authorizedTxHash: autoRepaymentBps > 0 ? verification.txHash : '',
    authorizedBlockNumber:
      autoRepaymentBps > 0 ? verification.blockNumber : loan.autoRepayment?.authorizedBlockNumber,
  };
  loan.status = 'AcceptedOnChain';
  loan.timeline.push({
    action: 'LoanAcceptedOnChain',
    actor: user._id,
    actorRole: user.role,
    notes:
      autoRepaymentBps > 0
        ? `Loan terms accepted and automatic settlement repayment of ${(autoRepaymentBps / 100).toFixed(2)}% authorized on-chain`
        : 'Loan terms accepted on-chain',
    txHash: verification.txHash,
  });
  await loan.save();

  await createNotification({
    recipient: loan.financier._id,
    recipientRole: 'Financier',
    type: 'LoanAccepted',
    title: 'Farmer accepted the loan on-chain',
    message:
      `${user.name} accepted loan ${loan.loanId}` +
      (autoRepaymentBps > 0
        ? ` and authorized ${(autoRepaymentBps / 100).toFixed(2)}% automatic crop-sale repayment.`
        : '.') +
      ' Fund it from your connected wallet.',
    link: `/finance/loans/${loan._id}`,
    relatedEntity: { type: 'Loan', id: loan._id },
  });
  return { loan, verification };
};

const fundLoanOnChain = async ({ user, loanId, txHash }) => {
  const loan = await loadLoanForChain(loanId);
  if (user.role !== 'Financier' || String(loan.financier._id) !== String(user._id)) {
    throw new FinanceError('Only the financier can fund this loan', 403);
  }
  if (loan.status !== 'AcceptedOnChain') {
    throw new FinanceError('The farmer must accept the on-chain loan before funding');
  }
  if (!user.walletAddress) {
    throw new FinanceError('Connect your financier wallet before funding');
  }

  const autoRepaymentBps = Number(loan.autoRepayment?.bps || 0);
  const verification = await microloanService.verifyAction({
    txHash,
    eventName: 'LoanFunded',
    actorWallet: user.walletAddress,
    expectedValuePaise: loan.principalPaise,
    loanId: loan.loanId,
    validateEvent: (args) =>
      microloanService.matchesIndexedString(args.loanId, loan.loanId) &&
      microloanService.normalizeAddress(args.financier) ===
        microloanService.normalizeAddress(user.walletAddress) &&
      String(args.amountPaise) === String(loan.principalPaise),
    validate: async (onChainLoan) =>
      onChainLoan.status === 3 &&
      onChainLoan.autoRepaymentBps === autoRepaymentBps &&
      (autoRepaymentBps === 0 || onChainLoan.autoRepaymentAuthorized),
  });

  await microloanService.recordVerifiedTransaction({
    loan,
    action: 'LoanFunded',
    verification,
    actor: user,
  });

  setChainState(loan, verification);
  loan.chain = { ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}), ...buildCurrentChainMetadata({ contractName: 'Microloan', contractAddress: verification.contractAddress, chainId: verification.chainId }), fundTxHash: verification.txHash, fundBlockNumber: verification.blockNumber };
  loan.status = 'Funded';
  loan.timeline.push({
    action: 'LoanFundedOnChain',
    actor: user._id,
    actorRole: user.role,
    notes: 'Principal funded into the microloan contract',
    txHash: verification.txHash,
  });
  await loan.save();

  await createNotification({
    recipient: loan.farmer._id,
    recipientRole: 'Farmer',
    type: 'LoanFunded',
    title: 'Loan principal funded',
    message: `Loan ${loan.loanId} is funded and awaiting disbursement.`,
    link: '/dashboard/farmer?tab=finance',
    relatedEntity: { type: 'Loan', id: loan._id },
  });
  return { loan, verification };
};

const disburseLoanOnChain = async ({ user, loanId }) => {
  const loan = await loadLoanForChain(loanId);
  const isFinancier =
    user.role === 'Financier' && String(loan.financier._id) === String(user._id);
  if (!isFinancier && user.role !== 'Admin') {
    throw new FinanceError('Only the financier or an admin can disburse this loan', 403);
  }
  if (loan.status !== 'Funded') {
    throw new FinanceError('Only a funded loan can be disbursed');
  }

  const { verification, onChainLoan } = await microloanService.disburseLoanOnChain({
    loan,
    loanId: loan.loanId,
  });

  await microloanService.recordVerifiedTransaction({
    loan,
    action: 'LoanDisbursed',
    verification,
    actor: user,
  });

  setChainState(loan, verification);
  loan.chain = { ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}), ...buildCurrentChainMetadata({ contractName: 'Microloan', contractAddress: verification.contractAddress, chainId: verification.chainId }), disburseTxHash: verification.txHash, disburseBlockNumber: verification.blockNumber };
  loan.status = 'Active';
  const nextInstallment = await LoanInstallment.findOne({
    loan: loan._id,
    status: { $ne: 'Paid' },
  }).sort({ installmentNumber: 1 });
  if (nextInstallment) loan.balance.nextDueDate = nextInstallment.dueDate;
  loan.timeline.push({
    action: 'LoanDisbursedOnChain',
    actor: user._id,
    actorRole: user.role,
    notes: 'Principal disbursed to the farmer wallet',
    txHash: verification.txHash,
  });
  await loan.save();

  await createNotification({
    recipient: loan.farmer._id,
    recipientRole: 'Farmer',
    type: 'LoanDisbursed',
    title: 'Loan disbursed',
    message: `Loan ${loan.loanId} has been disbursed. First repayment is due soon.`,
    link: '/dashboard/farmer?tab=finance',
    relatedEntity: { type: 'Loan', id: loan._id },
  });
  return { loan, verification, onChainLoan };
};

const applyRepaymentToInstallments = async ({
  loan,
  amountPaise,
  txHash,
  paidAt,
  source = 'Manual',
  saleId = '',
}) => {
  let remaining = Number(amountPaise);
  const installments = await LoanInstallment.find({
    loan: loan._id,
    status: { $ne: 'Paid' },
  }).sort({ installmentNumber: 1 });

  for (const installment of installments) {
    if (remaining <= 0) break;
    const due = Math.max(
      0,
      Number(installment.amountPaise) - Number(installment.paidAmountPaise || 0)
    );
    if (due <= 0) continue;
    const applied = Math.min(remaining, due);
    installment.paidAmountPaise = Number(installment.paidAmountPaise || 0) + applied;
    remaining -= applied;
    installment.txHash = txHash;
    installment.lastPaymentSource = source;
    if (saleId) installment.lastSettlementSaleId = saleId;
    if (installment.paidAmountPaise >= installment.amountPaise) {
      installment.status = 'Paid';
      installment.paidAt = paidAt;
      installment.overdueNotifiedAt = installment.overdueNotifiedAt || undefined;
    } else {
      installment.status = 'Partial';
    }
    await installment.save();
  }
  return remaining;
};

const recordLoanRepayment = async ({
  loan,
  source,
  txHash,
  amountPaise,
  principalPortionPaise,
  interestPortionPaise,
  principalOutstandingPaise,
  interestOutstandingPaise,
  totalRepaidPaise,
  contractAddress,
  chainId,
  blockNumber,
  paidAt,
  saleId = '',
  cropSale = null,
}) => {
  const existing = await LoanRepayment.findOne({ txHash });
  if (existing) return { repayment: existing, alreadyProcessed: true };

  const repayment = await LoanRepayment.create({
    loan: loan._id,
    cropSale: cropSale ? cropSale._id || cropSale : undefined,
    farmer: loan.farmer?._id || loan.farmer,
    financier: loan.financier?._id || loan.financier,
    loanId: loan.loanId,
    saleId,
    source,
    txHash,
    amountPaise: Number(amountPaise),
    principalPortionPaise: Number(principalPortionPaise),
    interestPortionPaise: Number(interestPortionPaise),
    principalOutstandingPaise: Number(principalOutstandingPaise),
    interestOutstandingPaise: Number(interestOutstandingPaise),
    totalRepaidPaise: Number(totalRepaidPaise),
    contractAddress,
    chainId,
    deploymentId: getExpectedDeploymentId(),
    blockNumber,
    paidAt,
  });
  return { repayment, alreadyProcessed: false };
};

const repayLoanOnChain = async ({ user, loanId, txHash }) => {
  const loan = await loadLoanForChain(loanId);
  if (user.role !== 'Farmer' || String(loan.farmer._id) !== String(user._id)) {
    throw new FinanceError('Only the borrowing farmer can repay this loan', 403);
  }
  if (loan.status !== 'Active') {
    throw new FinanceError('Only an active loan can be repaid');
  }
  if (!user.walletAddress) {
    throw new FinanceError('Connect your farmer wallet before repaying');
  }

  const verification = await microloanService.verifyAction({
    txHash,
    eventName: 'RepaymentRecorded',
    actorWallet: user.walletAddress,
    loanId: loan.loanId,
    validateEvent: (args) =>
      microloanService.matchesIndexedString(args.loanId, loan.loanId) &&
      microloanService.normalizeAddress(args.farmer) ===
        microloanService.normalizeAddress(user.walletAddress),
    validate: async (onChainLoan) => onChainLoan.status === 4 || onChainLoan.status === 5,
  });

  await microloanService.recordVerifiedTransaction({
    loan,
    action: 'LoanRepayment',
    verification,
    actor: user,
  });

  const amountPaise = Number(verification.args.amountPaise);
  await applyRepaymentToInstallments({
    loan,
    amountPaise,
    txHash: verification.txHash,
    paidAt: verification.blockTimestamp,
    source: 'Manual',
  });

  setChainState(loan, verification);
  loan.chain = { ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}), ...buildCurrentChainMetadata({ contractName: 'Microloan', contractAddress: verification.contractAddress, chainId: verification.chainId }), lastRepayTxHash: verification.txHash, lastRepayBlockNumber: verification.blockNumber };
  loan.balance.principalOutstandingPaise = Number(
    verification.onChainLoan.principalOutstandingPaise
  );
  loan.balance.interestOutstandingPaise = Number(
    verification.onChainLoan.interestOutstandingPaise
  );
  loan.balance.totalRepaidPaise = Number(verification.onChainLoan.totalRepaidPaise);
  loan.balance.principalRepaidPaise =
    Number(loan.principalPaise) - loan.balance.principalOutstandingPaise;
  loan.balance.interestPaidPaise =
    Number(loan.totalInterestPaise) - loan.balance.interestOutstandingPaise;
  loan.balance.lastPaymentAt = verification.blockTimestamp;
  if (verification.onChainLoan.status === 5) {
    loan.status = 'Completed';
    loan.balance.nextDueDate = null;
    loan.balance.overdueSince = undefined;
  } else {
    const nextInstallment = await LoanInstallment.findOne({
      loan: loan._id,
      status: { $ne: 'Paid' },
    }).sort({ installmentNumber: 1 });
    loan.balance.nextDueDate = nextInstallment?.dueDate || null;
  }
  loan.timeline.push({
    action:
      verification.onChainLoan.status === 5
        ? 'LoanCompletedOnChain'
        : 'LoanRepaymentOnChain',
    actor: user._id,
    actorRole: user.role,
    notes: `On-chain repayment of ${amountPaise} paise`,
    txHash: verification.txHash,
  });
  await loan.save();

  await recordLoanRepayment({
    loan,
    source: 'Manual',
    txHash: verification.txHash,
    amountPaise,
    principalPortionPaise: verification.args.principalPortionPaise,
    interestPortionPaise: verification.args.interestPortionPaise,
    principalOutstandingPaise: verification.onChainLoan.principalOutstandingPaise,
    interestOutstandingPaise: verification.onChainLoan.interestOutstandingPaise,
    totalRepaidPaise: verification.onChainLoan.totalRepaidPaise,
    contractAddress: verification.contractAddress,
    chainId: verification.chainId,
    blockNumber: verification.blockNumber,
    paidAt: verification.blockTimestamp,
  });

  await createNotification({
    recipient: loan.financier._id,
    recipientRole: 'Financier',
    type: 'LoanRepayment',
    title:
      verification.onChainLoan.status === 5
        ? 'Loan fully repaid'
        : 'Loan repayment received',
    message:
      verification.onChainLoan.status === 5
        ? `${user.name} completed loan ${loan.loanId}.`
        : `${user.name} repaid test-ledger paise against loan ${loan.loanId}.`,
    link: `/finance/loans/${loan._id}`,
    relatedEntity: { type: 'Loan', id: loan._id },
  });
  return { loan, verification };
};

const markOverdueInstallments = async ({ farmerId, financierId } = {}) => {
  const query = {
    dueDate: { $lt: new Date() },
    status: { $in: ['Upcoming', 'Due', 'Partial'] },
  };
  if (farmerId) query.farmer = farmerId;
  if (financierId) query.financier = financierId;

  const candidates = await LoanInstallment.find(query).limit(500);
  const changed = [];
  for (const installment of candidates) {
    if (!installment.overdueNotifiedAt) {
      installment.overdueNotifiedAt = new Date();
      installment.status = 'Overdue';
      await installment.save();
      changed.push(installment);
      await Loan.updateOne(
        { _id: installment.loan, 'balance.overdueSince': { $exists: false } },
        { $set: { 'balance.overdueSince': new Date() } }
      );
      const loan = await Loan.findById(installment.loan).select('loanId financier farmer');
      if (loan) {
        await createNotification({
          recipient: loan.farmer,
          recipientRole: 'Farmer',
          type: 'InstallmentOverdue',
          title: 'Loan installment overdue',
          message: `Installment ${installment.installmentNumber} for ${loan.loanId} is overdue.`,
          link: '/dashboard/farmer?tab=finance',
          relatedEntity: { type: 'LoanInstallment', id: installment._id },
        });
        await createNotification({
          recipient: loan.financier,
          recipientRole: 'Financier',
          type: 'InstallmentOverdue',
          title: 'Borrower installment overdue',
          message: `Installment ${installment.installmentNumber} for ${loan.loanId} is overdue.`,
          link: `/finance/loans/${loan._id}`,
          relatedEntity: { type: 'LoanInstallment', id: installment._id },
        });
      }
    }
  }
  return changed;
};

const applySettlementRepaymentToLoan = async ({
  loan,
  sale,
  verification,
  actor = null,
}) => {
  assertLoanChainWritable(loan);
  const amountPaise = Number(verification.args.amountPaise || 0);
  const existingRepayment = await LoanRepayment.findOne({ txHash: verification.txHash });
  if (existingRepayment) {
    return {
      loan,
      repayment: existingRepayment,
      alreadyProcessed: true,
      amountPaise,
    };
  }
  if (loan.status !== 'Active' || amountPaise <= 0) {
    return { loan, alreadyProcessed: true, amountPaise };
  }

  const saleId = String(sale.saleId || sale.onChainSaleId || '');
  await applyRepaymentToInstallments({
    loan,
    amountPaise,
    txHash: verification.txHash,
    paidAt: verification.blockTimestamp,
    source: 'Settlement',
    saleId,
  });

  setChainState(loan, verification);
  loan.chain = { ...(loan.chain?.toObject ? loan.chain.toObject() : loan.chain || {}), ...buildCurrentChainMetadata({ contractName: 'Microloan', contractAddress: verification.contractAddress, chainId: verification.chainId }), lastRepayTxHash: verification.txHash, lastRepayBlockNumber: verification.blockNumber, lastSettlementRepayTxHash: verification.txHash, lastSettlementRepayBlockNumber: verification.blockNumber };
  loan.balance.principalOutstandingPaise = Number(
    verification.onChainLoan.principalOutstandingPaise
  );
  loan.balance.interestOutstandingPaise = Number(
    verification.onChainLoan.interestOutstandingPaise
  );
  loan.balance.totalRepaidPaise = Number(verification.onChainLoan.totalRepaidPaise);
  loan.balance.principalRepaidPaise =
    Number(loan.principalPaise) - loan.balance.principalOutstandingPaise;
  loan.balance.interestPaidPaise =
    Number(loan.totalInterestPaise) - loan.balance.interestOutstandingPaise;
  loan.balance.lastPaymentAt = verification.blockTimestamp;

  if (verification.onChainLoan.status === 5) {
    loan.status = 'Completed';
    loan.balance.nextDueDate = null;
    loan.balance.overdueSince = undefined;
  } else {
    const nextInstallment = await LoanInstallment.findOne({
      loan: loan._id,
      status: { $ne: 'Paid' },
    }).sort({ installmentNumber: 1 });
    loan.balance.nextDueDate = nextInstallment?.dueDate || null;
  }

  loan.timeline.push({
    action:
      verification.onChainLoan.status === 5
        ? 'LoanCompletedBySettlement'
        : 'LoanSettlementRepayment',
    actor: actor?._id,
    actorRole: actor?.role || 'System',
    notes: `Automatic crop-sale repayment of ${amountPaise} paise from sale ${saleId}`,
    txHash: verification.txHash,
  });
  await loan.save();

  const { repayment, alreadyProcessed } = await recordLoanRepayment({
    loan,
    source: 'Settlement',
    txHash: verification.txHash,
    amountPaise,
    principalPortionPaise: verification.args.principalPortionPaise,
    interestPortionPaise: verification.args.interestPortionPaise,
    principalOutstandingPaise: verification.onChainLoan.principalOutstandingPaise,
    interestOutstandingPaise: verification.onChainLoan.interestOutstandingPaise,
    totalRepaidPaise: verification.onChainLoan.totalRepaidPaise,
    contractAddress: verification.contractAddress,
    chainId: verification.chainId,
    blockNumber: verification.blockNumber,
    paidAt: verification.blockTimestamp,
    saleId,
    cropSale: sale,
  });

  return { loan, repayment, alreadyProcessed, amountPaise };
};

module.exports = {
  FinanceError,
  OPEN_APPLICATION_STATUSES,
  PRE_FUNDING_LOAN_STATUSES,
  ACTIVE_LOAN_STATUSES,
  ALL_CONSENT_SCOPES,
  assertObjectId,
  assertPositiveInteger,
  generateReference,
  termsHashForOffer,
  findActiveConsent,
  grantConsent,
  revokeConsent,
  listVerifiedFinanciers,
  createApplication,
  shareApplication,
  listApplicationsForFarmer,
  listRequestsForFinancier,
  getApplicationForUser,
  setApplicationReview,
  createOffer,
  acceptOffer,
  rejectOffer,
  withdrawOffer,
  withdrawApplication,
  listLoansForUser,
  getLoanForUser,
  createLoanOnChain,
  acceptLoanOnChain,
  fundLoanOnChain,
  disburseLoanOnChain,
  repayLoanOnChain,
  applySettlementRepaymentToLoan,
  recordLoanRepayment,
  cancelLoanBeforeFunding,
  markOverdueInstallments,
};
