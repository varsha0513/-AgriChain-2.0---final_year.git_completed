/**
 * API Service for Supply Chain Application
 * Handles all HTTP requests to the backend
 */

import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

// Configure axios defaults
axios.defaults.baseURL = API_BASE_URL;

// Ensure token is attached even after reloads or axios default resets.
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers = config.headers || {};
    if (!config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

/**
 * Set authorization token for authenticated requests
 * @param {string} token - JWT token
 */
export const setAuthToken = (token) => {
  if (token) {
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  } else {
    delete axios.defaults.headers.common['Authorization'];
  }
};

/**
 * Batch API Services
 */
export const batchAPI = {
  /**
   * Fetch all available batches
   * @returns {Promise} Array of batch objects
   */
  getAllBatches: async () => {
    try {
      const response = await axios.get('/batch/all');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Fetch batches available for distributor (created by farmers)
   * @returns {Promise} Array of batch objects
   */
  getAvailableBatches: async () => {
    try {
      const response = await axios.get('/batch/all');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Fetch marketplace listings (available produce) - public read-only
   * @param {Object} params - Optional filters: search, crop, unit
   * @returns {Promise} Array of listing objects
   */
  getMarketplaceBatches: async (params = {}) => {
    try {
      const response = await axios.get('/batch/marketplace', { params });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get single batch details by ID
   * @param {string} batchId - Batch identifier
   * @returns {Promise} Batch object with full details
   */
  getBatchById: async (batchId) => {
    try {
      const response = await axios.get(`/batch/${batchId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Accept and transfer batch to next owner
   * @param {string} batchId - Batch identifier
   * @param {string} toAddress - Recipient wallet address
   * @param {string} message - Transfer message/notes
   * @returns {Promise} Transfer confirmation
   */
  transferBatch: async (batchId, toAddress, message = 'Batch transferred', deliveryAddress, transportDetails) => {
    try {
      const response = await axios.post('/batch/transfer', {
        batchId,
        toAddress,
        message,
        deliveryAddress,
        transportDetails
      });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  retailerDecision: async (batchId, action, notes = '') => {
    try {
      const response = await axios.post('/batch/retailer/decision', {
        batchId,
        action,
        notes,
      });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Assign a batch to a transport partner (Distributor -> Transport)
   * @param {Object} assignmentData - batchId, transporterAddress and transport details
   * @returns {Promise} Assignment result with blockchain transaction hash
   */
  assignTransport: async (assignmentData) => {
    try {
      const response = await axios.post('/batch/assign-transport', assignmentData);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get batches assigned to the current transport user
   * @returns {Promise} Array of assigned batches
   */
  getMyTransportBatches: async () => {
    try {
      const response = await axios.get('/batch/transport/my');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Record quality inspection for a batch
   * @param {string} batchId - Batch identifier
   * @param {Object} qualityData - Quality metrics
   * @returns {Promise} Quality record confirmation
   */
  recordQuality: async (batchId, qualityData) => {
    try {
      const response = await axios.post('/batch/quality', {
        batchId,
        ...qualityData
      });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Update quantity sold by distributor
   * @param {string} batchId - Batch identifier
   * @param {number} quantitySold - Sold quantity
   * @returns {Promise} Updated quantity details
   */
  updateQuantitySold: async (batchId, quantitySold) => {
    try {
      const response = await axios.patch('/batch/sales', {
        batchId,
        quantitySold,
      });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  createPaymentOrder: async (batchId, stage, amount, payerDetails = {}) => {
    try {
      const response = await axios.post('/batch/payment/order', {
        batchId,
        stage,
        amount,
        payerDetails,
      });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  verifyPayment: async (payload) => {
    try {
      const response = await axios.post('/batch/payment/verify', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getPaymentHistory: async () => {
    try {
      const response = await axios.get('/batch/payment/history');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * User API Services
 */
export const userAPI = {
  /**
   * User login
   * @param {string} email - User email
   * @param {string} password - User password
   * @returns {Promise} User data and token
   */
  login: async (email, password) => {
    try {
      const response = await axios.post('/auth/login', { email, password });
      if (response.data.token) {
        setAuthToken(response.data.token);
      }
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * User registration
   * @param {Object} userData - User registration data
   * @returns {Promise} User data and token
   */
  register: async (userData) => {
    try {
      const response = await axios.post('/auth/register', userData);
      if (response.data.token) {
        setAuthToken(response.data.token);
      }
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get all users (for admin/transfer purposes)
   * @returns {Promise} Array of users
   */
  getAllUsers: async () => {
    try {
      const response = await axios.get('/user');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get users by role
   * @param {string} role - User role (farmer, distributor, transport, retailer, consumer)
   * @returns {Promise} Array of users
   */
  getUsersByRole: async (role) => {
    try {
      const response = await axios.get(`/user/role/${role}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get current authenticated user profile
   * @returns {Promise} User profile data
   */
  getProfile: async () => {
    try {
      const response = await axios.get('/user/profile');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Update current authenticated user profile
   * @param {Object} profileData - Profile payload
   * @returns {Promise} Updated profile data
   */
  updateProfile: async (profileData) => {
    try {
      const response = await axios.put('/user/profile', profileData);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  }
};

/**
 * Transport API Services
 */
export const transportAPI = {
  /**
   * Update transport status
   * @param {Object} statusData - Status update data
   * @returns {Promise} Updated batch data
   */
  updateStatus: async (statusData) => {
    try {
      const response = await axios.post('/batch/transport/status', statusData);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Update live transport location
   * @param {Object} locationData - Batch and coordinates
   * @returns {Promise} Location update response
   */
  updateLocation: async (locationData) => {
    try {
      const response = await axios.post('/batch/transport/location', locationData);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  startTracking: async (batchId, consent, intervalSeconds = 15) => {
    try {
      const response = await axios.post('/batch/transport/tracking/start', { batchId, consent, intervalSeconds });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  pauseTracking: async (batchId) => {
    try {
      const response = await axios.post('/batch/transport/tracking/pause', { batchId });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  resumeTracking: async (batchId) => {
    try {
      const response = await axios.post('/batch/transport/tracking/resume', { batchId });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  stopTracking: async (batchId) => {
    try {
      const response = await axios.post('/batch/transport/tracking/stop', { batchId });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getTrackingAnalytics: async (batchId) => {
    try {
      const response = await axios.get(`/batch/${batchId}/tracking/analytics`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  setGeofence: async (batchId, geofence) => {
    try {
      const response = await axios.patch(`/batch/${batchId}/geofence`, geofence);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Confirm delivery
   * @param {Object} deliveryData - Delivery confirmation data
   * @returns {Promise} Delivery confirmation response
   */
  confirmDelivery: async (deliveryData) => {
    try {
      const response = await axios.post('/batch/transport/deliver', deliveryData);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get batch GPS tracking
   * @param {string} batchId - Batch ID
   * @returns {Promise} GPS tracking data
   */
  getTracking: async (batchId) => {
    try {
      const response = await axios.get(`/batch/${batchId}/tracking`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  }
};

/**
 * Blockchain API Services
 */
export const blockchainAPI = {
  /**
   * Verify a batch on blockchain
   * @param {string} batchId - Batch identifier
   * @returns {Promise} Verification result with blockchain data
   */
  verifyBatch: async (batchId) => {
    try {
      const response = await axios.get(`/blockchain/verify/${batchId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get transaction details
   * @param {string} txHash - Transaction hash
   * @returns {Promise} Transaction details
   */
  getTransaction: async (txHash) => {
    try {
      const response = await axios.get(`/blockchain/transaction/${txHash}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get blockchain network information
   * @returns {Promise} Network details
   */
  getNetworkInfo: async () => {
    try {
      const response = await axios.get('/blockchain/network');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get batch from blockchain
   * @param {string} batchId - Batch identifier
   * @returns {Promise} Blockchain batch data
   */
  getBlockchainBatch: async (batchId) => {
    try {
      const response = await axios.get(`/blockchain/batch/${batchId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Get all verified batches
   * @returns {Promise} Array of verified batches
   */
  getAllVerifiedBatches: async () => {
    try {
      const response = await axios.get('/blockchain/batches');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  /**
   * Verify multiple batches at once
   * @param {Array} batchIds - Array of batch identifiers
   * @returns {Promise} Verification results
   */
  verifyMultipleBatches: async (batchIds) => {
    try {
      const response = await axios.post('/blockchain/verify-multiple', { batchIds });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  }
};

/**
 * Seller verification API Services
 */
export const sellerAPI = {
  submitVerification: async (payload) => {
    try {
      const response = await axios.post('/seller/verification', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getMyVerification: async () => {
    try {
      const response = await axios.get('/seller/verification');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Product marketplace API Services
 */
export const productAPI = {
  getProducts: async (params = {}) => {
    try {
      const response = await axios.get('/product', { params });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  voiceParse: async (payload) => {
    try {
      const response = await axios.post('/product/voice-parse', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getProductById: async (id) => {
    try {
      const response = await axios.get(`/product/${id}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getMyProducts: async () => {
    try {
      const response = await axios.get('/product/mine');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  createProduct: async (payload) => {
    try {
      const response = await axios.post('/product', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  updateProduct: async (id, payload) => {
    try {
      const response = await axios.put(`/product/${id}`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  updateStock: async (id, payload) => {
    try {
      const response = await axios.patch(`/product/${id}/stock`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  removeProduct: async (id) => {
    try {
      const response = await axios.delete(`/product/${id}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getProductQR: async (id) => {
    try {
      const response = await axios.get(`/product/${id}/qr`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Order API Services
 */
export const orderAPI = {
  createOrder: async (payload) => {
    try {
      const response = await axios.post('/order', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getMyOrders: async (role) => {
    try {
      const response = await axios.get('/order/mine', { params: role ? { role } : {} });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getOrderById: async (id) => {
    try {
      const response = await axios.get(`/order/${id}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  updateStatus: async (id, payload) => {
    try {
      const response = await axios.patch(`/order/${id}/status`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmDelivery: async (id, payload) => {
    try {
      const response = await axios.post(`/order/${id}/confirm-delivery`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  resolveDispute: async (id, payload) => {
    try {
      const response = await axios.post(`/order/${id}/resolve-dispute`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  cancelOrder: async (id, payload = {}) => {
    try {
      const response = await axios.post(`/order/${id}/cancel`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Shipment API Services
 */
export const shipmentAPI = {
  createShipment: async (orderId, payload) => {
    try {
      const response = await axios.post(`/shipment/order/${orderId}`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getByOrder: async (orderId) => {
    try {
      const response = await axios.get(`/shipment/order/${orderId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  updateStatus: async (id, payload) => {
    try {
      const response = await axios.patch(`/shipment/${id}/status`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  addTracking: async (id, payload) => {
    try {
      const response = await axios.post(`/shipment/${id}/tracking`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  assignCarrier: async (id, payload) => {
    try {
      const response = await axios.patch(`/shipment/${id}/carrier`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Escrow Payment API Services
 */
export const paymentAPI = {
  initiate: async (orderId, payload = {}) => {
    try {
      const response = await axios.post(`/payment/order/${orderId}/initiate`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  lock: async (orderId, payload) => {
    try {
      const response = await axios.post(`/payment/order/${orderId}/lock`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  release: async (orderId, payload) => {
    try {
      const response = await axios.post(`/payment/order/${orderId}/release`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getByOrder: async (orderId) => {
    try {
      const response = await axios.get(`/payment/order/${orderId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getEscrowConfig: async () => {
    try {
      const response = await axios.get('/payment/escrow/config');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Rating API Services
 */
export const ratingAPI = {
  createRating: async (payload) => {
    try {
      const response = await axios.post('/rating', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getProductRatings: async (productId) => {
    try {
      const response = await axios.get(`/rating/product/${productId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getSellerRatings: async (sellerId) => {
    try {
      const response = await axios.get(`/rating/seller/${sellerId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Verified crop supply chain API Services
 */
export const cropSaleSettlementAPI = {
  getConfig: async () => {
    try {
      const response = await axios.get('/crop-sales/config');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listSales: async (params = {}) => {
    try {
      const response = await axios.get('/crop-sales', { params });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getSale: async (saleId) => {
    try {
      const response = await axios.get(`/crop-sales/${saleId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  createSale: async (payload) => {
    try {
      const response = await axios.post('/crop-sales', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmLinkLoan: async (saleId, payload) => {
    try {
      const response = await axios.post(`/crop-sales/${saleId}/confirm-link-loan`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmLock: async (saleId, payload) => {
    try {
      const response = await axios.post(`/crop-sales/${saleId}/confirm-lock`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmRelease: async (saleId, payload) => {
    try {
      const response = await axios.post(`/crop-sales/${saleId}/confirm-release`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmCancel: async (saleId, payload) => {
    try {
      const response = await axios.post(`/crop-sales/${saleId}/confirm-cancel`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmDispute: async (saleId, payload) => {
    try {
      const response = await axios.post(`/crop-sales/${saleId}/confirm-dispute`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmResolve: async (saleId, payload) => {
    try {
      const response = await axios.post(`/crop-sales/${saleId}/confirm-resolve`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmRefund: async (saleId, payload) => {
    try {
      const response = await axios.post(`/crop-sales/${saleId}/confirm-refund`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};
export const supplyChainAPI = {
  listBatches: async (params = {}) => {
    try {
      const response = await axios.get('/supply-chain/batches', { params });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getBatch: async (batchId) => {
    try {
      const response = await axios.get(`/supply-chain/batches/${batchId}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getSummary: async () => {
    try {
      const response = await axios.get('/supply-chain/summary');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getParticipants: async (role) => {
    try {
      const response = await axios.get('/supply-chain/participants', { params: { role } });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  createBatch: async (payload) => {
    try {
      const response = await axios.post('/supply-chain/batches', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  transferBatch: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/transfer`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  assignShipment: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/assign`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  acceptShipment: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/accept`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmPickup: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/pickup`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  updateStatus: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/status`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmDelivery: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/deliver`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  confirmReceipt: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/receipt`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  recordQuality: async (batchId, payload) => {
    try {
      const response = await axios.post(`/supply-chain/batches/${batchId}/quality`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Admin API Services
 */
export const adminAPI = {
  listSellers: async (status) => {
    try {
      const response = await axios.get('/admin/sellers', { params: status ? { status } : {} });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  reviewSeller: async (sellerId, payload, token) => {
    try {
      const response = await axios.patch(`/admin/sellers/${sellerId}/verify`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listOrders: async (status) => {
    try {
      const response = await axios.get('/admin/orders', { params: status ? { status } : {} });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listDisputes: async () => {
    try {
      const response = await axios.get('/admin/disputes');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getStats: async () => {
    try {
      const response = await axios.get('/admin/stats');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

/**
 * Public passport, scan, feedback, recall, and label API Services
 */
export const passportAPI = {
  getPassport: async (batchId) => {
    try {
      const response = await axios.get(`/passport/${encodeURIComponent(batchId)}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  recordScan: async (batchId, payload = {}) => {
    try {
      const response = await axios.post(`/passport/${encodeURIComponent(batchId)}/scan`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getFeedback: async (batchId) => {
    try {
      const response = await axios.get(`/passport/${encodeURIComponent(batchId)}/feedback`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  submitFeedback: async (batchId, payload) => {
    try {
      const response = await axios.post(`/passport/${encodeURIComponent(batchId)}/feedback`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getQrUrl: (batchId) => {
    const apiUrl = (process.env.REACT_APP_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
    return `${apiUrl}/passport/${encodeURIComponent(batchId)}/qr.png`;
  },

  getLabelInfo: async (batchId) => {
    try {
      const response = await axios.get(`/passport/${encodeURIComponent(batchId)}/label`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  downloadLabelPng: async (batchId) => {
    try {
      const response = await axios.get(`/passport/${encodeURIComponent(batchId)}/label.png`, {
        responseType: 'blob',
      });
      const disposition = response.headers?.['content-disposition'] || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      return {
        blob: response.data,
        filename: match?.[1] || `agrichain-${batchId}-qr.png`,
      };
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  registerQualityDocument: async (batchId, payload) => {
    try {
      const response = await axios.post(
        `/passport/${encodeURIComponent(batchId)}/quality-documents`,
        payload
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listRecalls: async (params = {}) => {
    try {
      const response = await axios.get('/passport/admin/recalls', { params });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  createRecall: async (batchId, payload) => {
    try {
      const response = await axios.post(`/passport/${encodeURIComponent(batchId)}/recalls`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  updateRecall: async (batchId, recallId, payload) => {
    try {
      const response = await axios.put(
        `/passport/${encodeURIComponent(batchId)}/recalls/${recallId}`,
        payload
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listFeedback: async (params = {}) => {
    try {
      const response = await axios.get('/passport/admin/feedback', { params });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  moderateFeedback: async (feedbackId, payload) => {
    try {
      const response = await axios.put(`/passport/admin/feedback/${feedbackId}`, payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getAnalytics: async (days = 30) => {
    try {
      const response = await axios.get('/passport/admin/analytics', { params: { days } });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

export const sustainabilityAPI = {
  getMethodology: async () => {
    try {
      const response = await axios.get('/sustainability/methodology');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getPublicSummary: async (batchId) => {
    try {
      const response = await axios.get(`/sustainability/public/${encodeURIComponent(batchId)}`);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listEmissionFactors: async (params = {}) => {
    try {
      const response = await axios.get('/sustainability/admin/factors', { params });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  createEmissionFactor: async (payload) => {
    try {
      const response = await axios.post('/sustainability/admin/factors', payload);
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listActiveFactors: async () => {
    try {
      const response = await axios.get('/sustainability/factors');
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  retireEmissionFactor: async (factorId) => {
    try {
      const response = await axios.patch(
        `/sustainability/admin/factors/${encodeURIComponent(factorId)}/retire`
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getAnalytics: async (days = 30) => {
    try {
      const response = await axios.get('/sustainability/admin/analytics', { params: { days } });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listRecords: async (batchId, params = {}) => {
    try {
      const response = await axios.get(`/sustainability/${encodeURIComponent(batchId)}/records`, {
        params,
      });
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  createRecord: async (batchId, payload) => {
    try {
      const response = await axios.post(
        `/sustainability/${encodeURIComponent(batchId)}/records`,
        payload
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  listAssessments: async (batchId) => {
    try {
      const response = await axios.get(
        `/sustainability/${encodeURIComponent(batchId)}/assessments`
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  getLatestAssessment: async (batchId) => {
    try {
      const response = await axios.get(
        `/sustainability/${encodeURIComponent(batchId)}/assessments/latest`
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  computeAssessment: async (batchId, payload = {}) => {
    try {
      const response = await axios.post(
        `/sustainability/${encodeURIComponent(batchId)}/assessments`,
        payload
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },

  downloadReport: async (batchId, assessmentId, type = 'csv') => {
    try {
      const response = await axios.get(
        `/sustainability/${encodeURIComponent(batchId)}/assessments/${encodeURIComponent(
          assessmentId
        )}/report/${type}`,
        { responseType: 'blob' }
      );
      return response.data;
    } catch (error) {
      throw error.response?.data || error.message;
    }
  },
};

const api = {
  batchAPI,
  userAPI,
  transportAPI,
  blockchainAPI,
  sellerAPI,
  productAPI,
  orderAPI,
  shipmentAPI,
  paymentAPI,
  ratingAPI,
  supplyChainAPI,
  cropSaleSettlementAPI,
  adminAPI,
  passportAPI,
  sustainabilityAPI,
  setAuthToken
};

export default api;


