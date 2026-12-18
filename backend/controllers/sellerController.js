const User = require('../models/User');
const SellerVerification = require('../models/SellerVerification');

const SELLER_REQUIRED_FIELDS = [
  'businessName',
  'licenseNumber',
  'contactNumber',
  'address',
];

const calculateCompletion = (profile = {}) => {
  const completed = SELLER_REQUIRED_FIELDS.filter((field) => Boolean(profile[field])).length;
  const hasDocument =
    Array.isArray(profile.documents) && profile.documents.some((d) => d && (d.fileData || d.url));
  const total = SELLER_REQUIRED_FIELDS.length + 1;
  return Math.round(((completed + (hasDocument ? 1 : 0)) / total) * 100);
};

const formatSeller = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  walletAddress: user.walletAddress,
  role: user.role,
  phoneNumber: user.phoneNumber,
  sellerProfile: user.sellerProfile,
});

/**
 * @desc  Submit/refresh seller verification details
 * @route POST /api/seller/verification
 * @access Private (Seller)
 */
exports.submitVerification = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    if (user.role !== 'Seller') {
      return res.status(403).json({ success: false, message: 'Only sellers can submit verification' });
    }

    const {
      businessName,
      businessType,
      gstNumber,
      panNumber,
      licenseNumber,
      address,
      city,
      state,
      pincode,
      contactNumber,
      documents,
    } = req.body;

    if (!businessName || !String(businessName).trim()) {
      return res.status(400).json({ success: false, message: 'Business name is required' });
    }
    if (!licenseNumber || !String(licenseNumber).trim()) {
      return res.status(400).json({ success: false, message: 'License number is required' });
    }
    if (!contactNumber || !/^\+?[0-9\s-]{10,15}$/.test(String(contactNumber))) {
      return res.status(400).json({ success: false, message: 'A valid contact number is required' });
    }
    if (!address || !String(address).trim()) {
      return res.status(400).json({ success: false, message: 'Business address is required' });
    }

    const sanitizedDocs = Array.isArray(documents)
      ? documents
          .slice(0, 5)
          .filter((d) => d && typeof d === 'object')
          .map((d) => ({
            docType: d.docType ? String(d.docType).slice(0, 100) : '',
            fileName: d.fileName ? String(d.fileName).slice(0, 200) : '',
            fileType: d.fileType ? String(d.fileType).slice(0, 100) : '',
            fileData: d.fileData ? String(d.fileData) : '',
            url: d.url ? String(d.url).slice(0, 1000) : '',
            uploadedAt: new Date(),
          }))
      : [];

    if (sanitizedDocs.length === 0 && !gstNumber) {
      return res
        .status(400)
        .json({ success: false, message: 'Upload at least one document or provide a GST number' });
    }

    const profile = {
      businessName: String(businessName).trim(),
      businessType: businessType ? String(businessType).trim() : '',
      gstNumber: gstNumber ? String(gstNumber).trim() : '',
      panNumber: panNumber ? String(panNumber).trim() : '',
      licenseNumber: String(licenseNumber).trim(),
      address: String(address).trim(),
      city: city ? String(city).trim() : '',
      state: state ? String(state).trim() : '',
      pincode: pincode ? String(pincode).trim() : '',
      contactNumber: String(contactNumber).trim(),
      documents: sanitizedDocs,
      verificationStatus: 'Pending',
      verificationNotes: '',
      profileCompleted: false,
    };

    profile.completionPercentage = calculateCompletion(profile);
    profile.profileCompleted = profile.completionPercentage === 100;

    user.sellerProfile = { ...(user.sellerProfile?.toObject?.() || {}), ...profile };
    await user.save();

    await SellerVerification.create({
      seller: user._id,
      businessName: profile.businessName,
      gstNumber: profile.gstNumber,
      licenseNumber: profile.licenseNumber,
      documents: sanitizedDocs,
      status: 'Pending',
    });

    return res.status(200).json({
      success: true,
      message: 'Verification submitted. An administrator will review your application.',
      data: formatSeller(user),
    });
  } catch (error) {
    console.error('Submit seller verification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit verification', error: error.message });
  }
};

/**
 * @desc  Get current seller's verification status + history
 * @route GET /api/seller/verification
 * @access Private (Seller)
 */
exports.getMyVerification = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const history = await SellerVerification.find({ seller: user._id })
      .sort({ createdAt: -1 })
      .limit(20);

    return res.status(200).json({
      success: true,
      data: {
        sellerProfile: user.sellerProfile,
        history,
        verified: user.sellerProfile?.verificationStatus === 'Verified',
      },
    });
  } catch (error) {
    console.error('Get seller verification error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get verification', error: error.message });
  }
};
