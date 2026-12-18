const crypto = require('crypto');

const randomSuffix = () => crypto.randomBytes(3).toString('hex').toUpperCase();

const generateProductId = () => `PROD-${Date.now()}-${randomSuffix()}`;
const generateOrderId = () => `ORD-${Date.now()}-${randomSuffix()}`;
const generateEscrowOrderId = () => `ESC-${Date.now()}-${randomSuffix()}`;

module.exports = {
  generateProductId,
  generateOrderId,
  generateEscrowOrderId,
};
