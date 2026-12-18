const Shipment = require('../models/Shipment');
const Order = require('../models/Order');
const User = require('../models/User');
const SustainabilityRecord = require('../models/SustainabilityRecord');
const {
  TrackingValidationError,
  validateTrackingPoint,
  evaluateTrackingPoint,
  geofenceStatus,
  summarizeTracking,
  projectTrackingForConsumer,
  projectTrackingForManager,
} = require('../services/trackingService');

const SHIPMENT_TO_ORDER_STATUS = {
  Dispatched: 'Shipped',
  'In Transit': 'In Transit',
  'Out for Delivery': 'In Transit',
  Delivered: 'Delivered',
};

const canAccessShipment = async (shipment, user) => {
  if (user.role === 'Admin') return true;
  if (String(shipment.seller) === String(user._id)) return true;
  if (shipment.carrier && String(shipment.carrier) === String(user._id)) return true;
  const order = await Order.findById(shipment.order).select('buyer');
  if (order && String(order.buyer) === String(user._id)) return true;
  return false;
};

const isShipmentManager = (shipment, user) =>
  user.role === 'Admin' ||
  String(shipment.seller) === String(user._id) ||
  (shipment.carrier && String(shipment.carrier) === String(user._id));

/**
 * @desc  Seller/admin creates a shipment and optionally assigns a transporter
 * @route POST /api/shipment/order/:orderId
 * @access Private (Seller/Admin)
 */
exports.createShipment = async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (req.user.role !== 'Admin' && String(order.seller) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the seller can dispatch this order' });
    }
    if (order.shipment) {
      return res.status(409).json({ success: false, message: 'A shipment already exists for this order' });
    }
    if (!['Confirmed', 'Payment Locked', 'Shipped'].includes(order.status)) {
      return res.status(400).json({ success: false, message: 'Order must be confirmed before shipping' });
    }

    const {
      carrierId,
      carrierName,
      vehicleNumber,
      driverName,
      contactNumber,
      trackingReference,
      expectedDelivery,
    } = req.body;

    let carrier = null;
    if (carrierId) {
      carrier = await User.findOne({ _id: carrierId, role: 'Transport', isActive: true });
      if (!carrier) {
        return res.status(400).json({ success: false, message: 'Assigned transporter must be an active Transport user' });
      }
    }

    const shipment = await Shipment.create({
      order: order._id,
      orderId: order.orderId,
      seller: order.seller,
      carrier: carrier ? carrier._id : undefined,
      carrierName: carrierName || carrier?.name || '',
      vehicleNumber: vehicleNumber || '',
      driverName: driverName || carrier?.name || '',
      contactNumber: contactNumber || carrier?.phoneNumber || '',
      trackingReference: trackingReference || '',
      expectedDelivery: expectedDelivery ? new Date(expectedDelivery) : undefined,
      status: 'Dispatched',
      dispatchDate: new Date(),
      timeline: [
        {
          status: 'Dispatched',
          message: 'Shipment dispatched',
          updatedBy: req.user._id,
          updatedByRole: req.user.role,
        },
      ],
    });

    order.shipment = shipment._id;
    order.status = 'Shipped';
    order.statusHistory.push({
      status: 'Shipped',
      message: 'Seller dispatched the order',
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await order.save();

    return res.status(201).json({ success: true, message: 'Shipment created', data: shipment });
  } catch (error) {
    console.error('Create shipment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create shipment', error: error.message });
  }
};

/**
 * @desc  Get shipment for an order
 * @route GET /api/shipment/order/:orderId
 * @access Private (participant)
 */
exports.getByOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order || !order.shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }

    const shipment = await Shipment.findById(order.shipment)
      .populate('carrier', 'name phoneNumber organization')
      .populate('seller', 'name organization');

    if (!shipment || !(await canAccessShipment(shipment, req.user))) {
      return res.status(403).json({ success: false, message: 'Not authorized to view this shipment' });
    }

    return res.status(200).json({ success: true, data: shipment });
  } catch (error) {
    console.error('Get shipment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get shipment', error: error.message });
  }
};

/**
 * @desc  Update shipment status (and sync order status)
 * @route PATCH /api/shipment/:id/status
 * @access Private (Seller/Transport/Admin)
 */
exports.updateStatus = async (req, res) => {
  try {
    const { status, message } = req.body;
    const allowedStatuses = Object.keys(SHIPMENT_TO_ORDER_STATUS);
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Status must be one of: ${allowedStatuses.join(', ')}` });
    }

    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (!(await canAccessShipment(shipment, req.user))) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this shipment' });
    }

    shipment.status = status;
    if (status === 'Delivered') shipment.deliveredAt = new Date();
    shipment.timeline.push({
      status,
      message: message ? String(message).slice(0, 300) : `Shipment ${status}`,
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await shipment.save();

    const orderStatus = SHIPMENT_TO_ORDER_STATUS[status];
    if (orderStatus) {
      await Order.updateOne(
        { _id: shipment.order, status: { $nin: ['Completed', 'Cancelled'] } },
        {
          $set: { status: orderStatus },
          $push: {
            statusHistory: {
              status: orderStatus,
              message: `Shipment ${status}`,
              updatedBy: req.user._id,
              updatedByRole: req.user.role,
              timestamp: new Date(),
            },
          },
        }
      );
    }

    return res.status(200).json({ success: true, message: 'Shipment updated', data: shipment });
  } catch (error) {
    console.error('Update shipment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update shipment', error: error.message });
  }
};

/**
 * @desc  Add a real GPS location ping (no fabricated coordinates)
 * @route POST /api/shipment/:id/tracking
 * @access Private (Transport/Admin)
 */
exports.addTracking = async (req, res) => {
  try {
    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (req.user.role !== 'Admin' && (!shipment.carrier || String(shipment.carrier) !== String(req.user._id))) {
      return res.status(403).json({ success: false, message: 'Only the assigned transporter can post location updates' });
    }
    if (shipment.tracking?.status !== 'active') {
      return res.status(409).json({
        success: false,
        message: 'GPS tracking is not active. Start tracking with explicit consent before submitting locations.',
        trackingStatus: shipment.tracking?.status || 'not-started',
      });
    }

    let point;
    try {
      point = validateTrackingPoint(req.body, new Date());
    } catch (error) {
      if (error instanceof TrackingValidationError) {
        return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
      }
      throw error;
    }

    const previous = shipment.gpsTracking.at(-1);
    const evaluated = evaluateTrackingPoint({ point, previous, now: new Date() });
    const fence = geofenceStatus(shipment.geofence, evaluated);

    shipment.gpsTracking.push({
      latitude: evaluated.latitude,
      longitude: evaluated.longitude,
      location: evaluated.locationLabel,
      accuracy: evaluated.accuracy,
      speedMps: evaluated.computedSpeedMps,
      heading: evaluated.heading,
      source: evaluated.source,
      distanceFromPreviousMeters: evaluated.distanceFromPreviousMeters,
      suspicious: evaluated.suspicious,
      flags: evaluated.flags,
      recordedAt: evaluated.recordedAt,
      timestamp: evaluated.recordedAt,
    });
    shipment.tracking.lastPingAt = evaluated.recordedAt;

    if (fence) {
      if (fence.event === 'entered') {
        shipment.geofence.enteredAt = new Date();
        shipment.geofence.inside = true;
      } else if (fence.event === 'exited') {
        shipment.geofence.exitedAt = new Date();
        shipment.geofence.inside = false;
      }
      shipment.geofence.lastEvaluatedAt = new Date();
    }

    const analytics = summarizeTracking(shipment.gpsTracking, shipment.tracking);
    shipment.trackingAnalytics = {
      pingCount: analytics.pingCount,
      distanceMeters: analytics.distanceMeters,
      suspiciousPingCount: analytics.suspiciousPingCount,
      lastComputedAt: new Date(),
    };
    await shipment.save();

    return res.status(200).json({
      success: true,
      message: 'Location recorded',
      data: {
        ping: shipment.gpsTracking.at(-1),
        analytics,
        geofence: fence,
        trackingStatus: shipment.tracking.status,
        disclaimer:
          'GPS points are device-submitted measurements. They are not independently verified by AgriChain and may be affected by signal accuracy.',
      },
    });
  } catch (error) {
    console.error('Add tracking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to record location', error: error.message });
  }
};

/**
 * @desc  Start GPS tracking with explicit transporter consent
 * @route POST /api/shipment/:id/tracking/start
 * @access Private (Transport/Admin)
 */
exports.startTracking = async (req, res) => {
  try {
    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (req.user.role !== 'Admin' && (!shipment.carrier || String(shipment.carrier) !== String(req.user._id))) {
      return res.status(403).json({ success: false, message: 'Only the assigned transporter can start tracking' });
    }
    if (shipment.tracking?.status === 'active') {
      return res.status(200).json({ success: true, message: 'Tracking is already active', data: { tracking: shipment.tracking } });
    }
    if (req.body?.consent !== true) {
      return res.status(400).json({
        success: false,
        message: 'Explicit consent is required before location tracking can start',
        code: 'CONSENT_REQUIRED',
      });
    }

    const intervalSeconds = Number(req.body?.intervalSeconds);
    shipment.tracking = {
      ...(shipment.tracking?.toObject ? shipment.tracking.toObject() : shipment.tracking || {}),
      status: 'active',
      consent: true,
      consentAt: new Date(),
      consentBy: req.user._id,
      startedAt: shipment.tracking?.startedAt || new Date(),
      pausedAt: undefined,
      stoppedAt: undefined,
      intervalSeconds:
        Number.isFinite(intervalSeconds) && intervalSeconds >= 5 && intervalSeconds <= 3600
          ? intervalSeconds
          : shipment.tracking?.intervalSeconds || 15,
    };
    await shipment.save();

    return res.status(200).json({
      success: true,
      message: 'GPS tracking started',
      data: {
        tracking: shipment.tracking,
        disclaimer:
          'Tracking runs only while this browser page is open and permission is granted. AgriChain does not track devices in the background.',
      },
    });
  } catch (error) {
    console.error('Start tracking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to start tracking', error: error.message });
  }
};

const transitionTracking = async (req, res, nextStatus, message) => {
  try {
    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (req.user.role !== 'Admin' && (!shipment.carrier || String(shipment.carrier) !== String(req.user._id))) {
      return res.status(403).json({ success: false, message: 'Only the assigned transporter can change tracking state' });
    }
    const current = shipment.tracking?.status || 'not-started';
    if (nextStatus === 'active' && current !== 'paused') {
      return res.status(409).json({ success: false, message: 'Tracking can only be resumed from a paused state' });
    }
    if (nextStatus === 'paused' && current !== 'active') {
      return res.status(409).json({ success: false, message: 'Tracking can only be paused while active' });
    }
    if (nextStatus === 'stopped' && !['active', 'paused'].includes(current)) {
      return res.status(409).json({ success: false, message: 'Only active or paused tracking can be stopped' });
    }

    const now = new Date();
    shipment.tracking.status = nextStatus;
    if (nextStatus === 'paused') shipment.tracking.pausedAt = now;
    if (nextStatus === 'active') {
      shipment.tracking.resumedAt = now;
      shipment.tracking.pausedAt = undefined;
    }
    if (nextStatus === 'stopped') shipment.tracking.stoppedAt = now;

    const analytics = summarizeTracking(shipment.gpsTracking, shipment.tracking);
    shipment.trackingAnalytics = {
      pingCount: analytics.pingCount,
      distanceMeters: analytics.distanceMeters,
      suspiciousPingCount: analytics.suspiciousPingCount,
      lastComputedAt: now,
    };
    await shipment.save();

    return res.status(200).json({
      success: true,
      message,
      data: { tracking: shipment.tracking, analytics },
    });
  } catch (error) {
    console.error('Tracking transition error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update tracking state', error: error.message });
  }
};

exports.pauseTracking = (req, res) => transitionTracking(req, res, 'paused', 'GPS tracking paused');
exports.resumeTracking = (req, res) => transitionTracking(req, res, 'active', 'GPS tracking resumed');
exports.stopTracking = (req, res) => transitionTracking(req, res, 'stopped', 'GPS tracking stopped');

/**
 * @desc  Read tracking state. Managers get raw pings; consumers get a privacy-safe projection.
 * @route GET /api/shipment/:id/tracking
 * @access Private (participant)
 */
exports.getTracking = async (req, res) => {
  try {
    const shipment = await Shipment.findById(req.params.id).populate('carrier', 'name organization');
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (!(await canAccessShipment(shipment, req.user))) {
      return res.status(403).json({ success: false, message: 'Not authorized to view this shipment' });
    }

    const data = isShipmentManager(shipment, req.user)
      ? projectTrackingForManager(shipment)
      : projectTrackingForConsumer(shipment);

    return res.status(200).json({
      success: true,
      data,
      view: isShipmentManager(shipment, req.user) ? 'manager' : 'consumer',
    });
  } catch (error) {
    console.error('Get tracking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get tracking', error: error.message });
  }
};

/**
 * @desc  Tracking analytics for shipment managers
 * @route GET /api/shipment/:id/tracking/analytics
 * @access Private (Seller/Transport/Admin)
 */
exports.getTrackingAnalytics = async (req, res) => {
  try {
    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (!isShipmentManager(shipment, req.user)) {
      return res.status(403).json({ success: false, message: 'Only shipment managers can view tracking analytics' });
    }
    const analytics = summarizeTracking(shipment.gpsTracking, shipment.tracking);
    return res.status(200).json({
      success: true,
      data: {
        tracking: shipment.tracking,
        geofence: shipment.geofence,
        analytics,
        disclaimer:
          'Distance and speed are computed from submitted GPS points. Gaps, signal noise, and paused tracking can undercount movement.',
      },
    });
  } catch (error) {
    console.error('Get tracking analytics error:', error);
    return res.status(500).json({ success: false, message: 'Failed to get analytics', error: error.message });
  }
};

/**
 * @desc  Configure a geofence for a shipment. Geofences never trigger transfers or escrow actions.
 * @route PATCH /api/shipment/:id/geofence
 * @access Private (Seller/Admin)
 */
exports.setGeofence = async (req, res) => {
  try {
    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (req.user.role !== 'Admin' && String(shipment.seller) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the seller or an admin can configure a geofence' });
    }

    const enabled = req.body?.enabled === undefined ? true : Boolean(req.body.enabled);
    if (!enabled) {
      shipment.geofence = { ...(shipment.geofence?.toObject ? shipment.geofence.toObject() : shipment.geofence || {}), enabled: false };
      await shipment.save();
      return res.status(200).json({ success: true, message: 'Geofence disabled', data: { geofence: shipment.geofence } });
    }

    const latitude = Number(req.body?.latitude ?? req.body?.center?.latitude);
    const longitude = Number(req.body?.longitude ?? req.body?.center?.longitude);
    const radiusMeters = Number(req.body?.radiusMeters);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return res.status(400).json({ success: false, message: 'A valid geofence latitude and longitude are required' });
    }
    if (!Number.isFinite(radiusMeters) || radiusMeters < 50 || radiusMeters > 50000) {
      return res.status(400).json({ success: false, message: 'Geofence radius must be between 50 and 50000 meters' });
    }

    shipment.geofence = {
      enabled: true,
      label: String(req.body?.label || '').slice(0, 120),
      center: { latitude, longitude },
      radiusMeters,
      inside: shipment.geofence?.inside || false,
    };
    await shipment.save();

    return res.status(200).json({
      success: true,
      message: 'Geofence configured',
      data: { geofence: shipment.geofence },
      disclaimer:
        'Geofence events are informational. They never automatically transfer ownership, release escrow, or confirm delivery.',
    });
  } catch (error) {
    console.error('Set geofence error:', error);
    return res.status(500).json({ success: false, message: 'Failed to configure geofence', error: error.message });
  }
};

/**
 * @desc  Record measured transport distance as a sustainability record (user-confirmed)
 * @route POST /api/shipment/:id/tracking/sustainability-record
 * @access Private (Seller/Transport/Admin)
 */
exports.createTransportSustainabilityRecord = async (req, res) => {
  try {
    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (!isShipmentManager(shipment, req.user)) {
      return res.status(403).json({ success: false, message: 'Only shipment managers can record transport sustainability data' });
    }

    const analytics = summarizeTracking(shipment.gpsTracking, shipment.tracking);
    if (analytics.distanceKm <= 0) {
      return res.status(409).json({ success: false, message: 'No measured tracking distance is available yet' });
    }

    const factorKey = String(req.body?.factorKey || '').trim();
    const weightKg = Number(req.body?.weightKg);
    if (!factorKey) {
      return res.status(400).json({ success: false, message: 'factorKey is required' });
    }
    if (!Number.isFinite(weightKg) || weightKg <= 0) {
      return res.status(400).json({ success: false, message: 'A positive weightKg is required for transport emissions' });
    }

    const order = await Order.findById(shipment.order).select('batchId');
    const batchId = String(req.body?.batchId || order?.batchId || '').trim();
    if (!batchId) {
      return res.status(400).json({ success: false, message: 'A batchId is required to attach the transport record' });
    }

    const occurredAt = req.body?.occurredAt ? new Date(req.body.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime())) {
      return res.status(400).json({ success: false, message: 'occurredAt must be a valid timestamp' });
    }

    const record = await SustainabilityRecord.create({
      batchId,
      category: 'transport',
      stage: 'transport',
      factorKey,
      quantity: analytics.distanceKm,
      unit: 'km',
      distanceKm: analytics.distanceKm,
      weightKg,
      dataOrigin: 'measured',
      occurredAt,
      location: String(req.body?.location || '').slice(0, 200),
      notes: `Measured from ${analytics.pingCount} GPS points with ${analytics.suspiciousPingCount} flagged point(s).`,
      recordedBy: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: 'Measured transport distance recorded as a sustainability record',
      data: { record, analytics },
      disclaimer:
        'The distance is derived from device-submitted GPS points. The emission factor and weight must come from real records; AgriChain does not invent them.',
    });
  } catch (error) {
    console.error('Create transport sustainability record error:', error);
    return res.status(500).json({ success: false, message: 'Failed to record transport sustainability data', error: error.message });
  }
};

/**
 * @desc  Assign or change transporter
 * @route PATCH /api/shipment/:id/carrier
 * @access Private (Seller/Admin)
 */
exports.assignCarrier = async (req, res) => {
  try {
    const { carrierId, carrierName, vehicleNumber, driverName, contactNumber, trackingReference } = req.body;
    const shipment = await Shipment.findById(req.params.id);
    if (!shipment) {
      return res.status(404).json({ success: false, message: 'Shipment not found' });
    }
    if (req.user.role !== 'Admin' && String(shipment.seller) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the seller or an admin can assign a transporter' });
    }

    if (carrierId) {
      const carrier = await User.findOne({ _id: carrierId, role: 'Transport', isActive: true });
      if (!carrier) {
        return res.status(400).json({ success: false, message: 'Invalid transporter' });
      }
      shipment.carrier = carrier._id;
      shipment.carrierName = carrierName || carrier.name;
    } else if (carrierName !== undefined) {
      shipment.carrierName = String(carrierName).slice(0, 200);
    }

    if (vehicleNumber !== undefined) shipment.vehicleNumber = String(vehicleNumber).slice(0, 100);
    if (driverName !== undefined) shipment.driverName = String(driverName).slice(0, 200);
    if (contactNumber !== undefined) shipment.contactNumber = String(contactNumber).slice(0, 30);
    if (trackingReference !== undefined) shipment.trackingReference = String(trackingReference).slice(0, 200);

    shipment.timeline.push({
      status: shipment.status,
      message: `Transporter assigned: ${shipment.carrierName || 'N/A'}`,
      updatedBy: req.user._id,
      updatedByRole: req.user.role,
    });
    await shipment.save();

    return res.status(200).json({ success: true, message: 'Transporter assigned', data: shipment });
  } catch (error) {
    console.error('Assign carrier error:', error);
    return res.status(500).json({ success: false, message: 'Failed to assign transporter', error: error.message });
  }
};
