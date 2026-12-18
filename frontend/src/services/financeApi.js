import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

const financeClient = axios.create({
  baseURL: `${API_BASE_URL}/finance`,
});

financeClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const unwrap = (response) => response.data;

const request = async (promise) => {
  try {
    return unwrap(await promise);
  } catch (error) {
    throw error.response?.data || { message: error.message || 'Finance request failed' };
  }
};

export const financeAuthAPI = {
  login: (payload) => request(financeClient.post('/auth/login', payload)),
  register: (payload) => request(financeClient.post('/auth/register', payload)),
};

export const financeProfileAPI = {
  get: () => request(financeClient.get('/profile')),
  update: (payload) => request(financeClient.put('/profile', payload)),
};

export const financeAdminAPI = {
  listFinanciers: (params = {}) => request(financeClient.get('/admin/financiers', { params })),
  review: (financierId, payload) =>
    request(financeClient.patch(`/admin/financiers/${financierId}/verify`, payload)),
};

export const financeConsentAPI = {
  list: () => request(financeClient.get('/consents')),
  grant: (payload) => request(financeClient.post('/consents', payload)),
  revoke: (financierId) => request(financeClient.delete(`/consents/${financierId}`)),
  verifiedFinanciers: () => request(financeClient.get('/verified-financiers')),
};

export const financeExpenseAPI = {
  list: () => request(financeClient.get('/expenses')),
  create: (payload) => request(financeClient.post('/expenses', payload)),
  remove: (expenseId) => request(financeClient.delete(`/expenses/${expenseId}`)),
};

export const financeFarmerAPI = {
  list: (params = {}) => request(financeClient.get('/farmers', { params })),
  profile: (farmerId) => request(financeClient.get(`/farmers/${farmerId}/profile`)),
  healthScore: (farmerId) =>
    request(financeClient.get(`/farmers/${farmerId}/health-score`)),
  myFinancialProfile: () => request(financeClient.get('/me/financial-profile')),
  myHealthScore: () => request(financeClient.get('/health-score')),
  recompute: () => request(financeClient.post('/health-score/recompute')),
  farmerDashboard: () => request(financeClient.get('/farmer-dashboard')),
};

export const financeApplicationAPI = {
  list: (params = {}) => request(financeClient.get('/applications', { params })),
  create: (payload) => request(financeClient.post('/applications', payload)),
  get: (applicationId) => request(financeClient.get(`/applications/${applicationId}`)),
  share: (applicationId, financierId) =>
    request(financeClient.post(`/applications/${applicationId}/share`, { financierId })),
  review: (applicationId, notes = '') =>
    request(financeClient.post(`/applications/${applicationId}/review`, { notes })),
  withdraw: (applicationId, reason = '') =>
    request(financeClient.post(`/applications/${applicationId}/withdraw`, { reason })),
  createOffer: (applicationId, payload) =>
    request(financeClient.post(`/applications/${applicationId}/offers`, payload)),
};

export const financeOfferAPI = {
  list: (params = {}) => request(financeClient.get('/offers', { params })),
  accept: (offerId) => request(financeClient.post(`/offers/${offerId}/accept`)),
  reject: (offerId, reason = '') =>
    request(financeClient.post(`/offers/${offerId}/reject`, { reason })),
  withdraw: (offerId, reason = '') =>
    request(financeClient.post(`/offers/${offerId}/withdraw`, { reason })),
};

export const financeLoanAPI = {
  list: (params = {}) => request(financeClient.get('/loans', { params })),
  get: (loanId) => request(financeClient.get(`/loans/${loanId}`)),
  cancel: (loanId, reason = '') =>
    request(financeClient.post(`/loans/${loanId}/cancel`, { reason })),
  chainStatus: (loanId) => request(financeClient.get(`/loans/${loanId}/chain/status`)),
  createOnChain: (loanId) =>
    request(financeClient.post(`/loans/${loanId}/chain/create`)),
  acceptOnChain: (loanId, txHash) =>
    request(financeClient.post(`/loans/${loanId}/chain/accept`, { txHash })),
  fundOnChain: (loanId, txHash) =>
    request(financeClient.post(`/loans/${loanId}/chain/fund`, { txHash })),
  disburseOnChain: (loanId) =>
    request(financeClient.post(`/loans/${loanId}/chain/disburse`)),
  repayOnChain: (loanId, txHash) =>
    request(financeClient.post(`/loans/${loanId}/chain/repay`, { txHash })),
};

export const financeDashboardAPI = {
  financier: () => request(financeClient.get('/dashboard')),
  analytics: () => request(financeClient.get('/analytics')),
  repayments: (params = {}) => request(financeClient.get('/repayments', { params })),
  calendar: (params = {}) => request(financeClient.get('/calendar', { params })),
  transactions: (params = {}) => request(financeClient.get('/transactions', { params })),
};

export const financeNotificationAPI = {
  list: (params = {}) => request(financeClient.get('/notifications', { params })),
  markRead: (notificationId) =>
    request(financeClient.patch(`/notifications/${notificationId}/read`)),
  markAllRead: () => request(financeClient.post('/notifications/read-all')),
};

export const financeCalculatorAPI = {
  quote: (payload) => request(financeClient.post('/calculator', payload)),
};

export const financeReportAPI = {
  download: async (type, format = 'csv') => {
    try {
      const response = await financeClient.get(`/reports/${type}`, {
        params: { format },
        responseType: 'blob',
      });
      return response;
    } catch (error) {
      throw error.response?.data || { message: error.message };
    }
  },
};

export default financeClient;
