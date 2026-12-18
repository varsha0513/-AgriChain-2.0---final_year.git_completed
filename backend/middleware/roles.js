/**
 * Role-based access control middleware
 * @param {...string} roles - Allowed roles
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'User not authenticated',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Role '${req.user.role}' is not authorized to access this route`,
      });
    }

    next();
  };
};

/**
 * Ensure the authenticated user is a Seller whose verification is approved.
 * Relies on `protect` having loaded the full user document from the database.
 */
const requireVerifiedSeller = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'User not authenticated',
    });
  }

  if (req.user.role !== 'Seller') {
    return res.status(403).json({
      success: false,
      message: 'A seller account is required for this action',
    });
  }

  if (req.user.sellerProfile?.verificationStatus !== 'Verified') {
    return res.status(403).json({
      success: false,
      message: 'Your seller account is not verified yet',
    });
  }

  next();
};

const requireVerifiedFinancier = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'User not authenticated',
    });
  }

  if (req.user.role !== 'Financier') {
    return res.status(403).json({
      success: false,
      message: 'A financier account is required for this action',
    });
  }

  if (req.user.financierProfile?.verificationStatus !== 'Verified') {
    return res.status(403).json({
      success: false,
      message: 'Your financier account is pending administrator verification',
      verificationStatus: req.user.financierProfile?.verificationStatus || 'NotSubmitted',
    });
  }

  next();
};

module.exports = { authorize, requireVerifiedSeller, requireVerifiedFinancier };
