const FinanceNotification = require('../models/FinanceNotification');
const FinanceAuditLog = require('../models/FinanceAuditLog');

const createNotification = async ({
  recipient,
  recipientRole,
  type,
  title,
  message,
  link = '',
  relatedEntity,
}) => {
  if (!recipient) return null;
  return FinanceNotification.create({
    recipient,
    recipientRole,
    type,
    title,
    message,
    link,
    relatedEntity,
  });
};

const recordAudit = async ({
  actor,
  actorRole,
  action,
  entityType,
  entityId,
  details = {},
}) => {
  return FinanceAuditLog.create({
    actor,
    actorRole,
    action,
    entityType,
    entityId,
    details,
  });
};

module.exports = { createNotification, recordAudit };
