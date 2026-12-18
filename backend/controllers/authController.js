const User = require('../models/User');
const { generateToken } = require('../middleware/auth');

/**
 * @desc    Register new user
 * @route   POST /api/auth/register
 * @access  Public
 */
exports.register = async (req, res) => {
  try {
    const { name, email, password, walletAddress, role, phoneNumber, organization } = req.body;

    // Self-registration is only permitted for non-privileged roles.
    // Administrator accounts are provisioned separately (see scripts/createAdmin.js).
    const allowedSelfRoles = ['Farmer', 'Distributor', 'Transport', 'Retailer', 'Consumer', 'Seller', 'Financier'];
    if (!allowedSelfRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role selected for registration',
      });
    }

    // Check if user already exists
    const userExists = await User.findOne({ 
      $or: [{ email }, { walletAddress }] 
    });

    if (userExists) {
      return res.status(400).json({
        success: false,
        message: 'User with this email or wallet address already exists',
      });
    }

    // Create user
    const user = await User.create({
      name,
      email,
      password,
      walletAddress: walletAddress.toLowerCase(),
      role,
      phoneNumber,
      organization,
      ...(role === 'Financier'
        ? {
            financierProfile: {
              organizationName: organization || '',
              contactNumber: phoneNumber || '',
              verificationStatus: 'Pending',
            },
          }
        : {}),
    });

    // Generate token
    const token = generateToken(user._id);

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          walletAddress: user.walletAddress,
          role: user.role,
          sellerProfile: user.sellerProfile,
          financierProfile: user.financierProfile,
        },
        token,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({
      success: false,
      message: 'Registration failed',
      error: error.message,
    });
  }
};

/**
 * @desc    Login user
 * @route   POST /api/auth/login
 * @access  Public
 */
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password',
      });
    }

    // Find user (include password field)
    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
      });
    }

    // Check password
    const isPasswordMatch = await user.comparePassword(password);

    if (!isPasswordMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
      });
    }

    // Check if user is active
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated',
      });
    }

    // Generate token
    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          walletAddress: user.walletAddress,
          role: user.role,
          sellerProfile: user.sellerProfile,
          financierProfile: user.financierProfile,
        },
        token,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Login failed',
      error: error.message,
    });
  }
};

/**
 * @desc    Get current user profile
 * @route   GET /api/auth/me
 * @access  Private
 */
exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          walletAddress: user.walletAddress,
          role: user.role,
          phoneNumber: user.phoneNumber,
          organization: user.organization,
          farmerProfile: user.farmerProfile,
          sellerProfile: user.sellerProfile,
          financierProfile: user.financierProfile,
          createdAt: user.createdAt,
        },
      },
    });
  } catch (error) {
    console.error('Get me error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get user profile',
      error: error.message,
    });
  }
};
