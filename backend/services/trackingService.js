const EARTH_RADIUS_METERS = 6371000;
const MAX_ACCURACY_METERS = 5000;
const MAX_REASONABLE_SPEED_MPS = 70;
const SUSPICIOUS_JUMP_METERS = 50000;
const MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;
const MAX_PAST_SKEW_MS = 24 * 60 * 60 * 1000;

class TrackingValidationError extends Error {
  constructor(message, code = 'INVALID_TRACKING_POINT') {
    super(message);
    this.name = 'TrackingValidationError';
    this.code = code;
    this.statusCode = 400;
  }
}

const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const haversineMeters = (from, to) => {
  if (!from || !to) return 0;
  const lat1 = (Number(from.latitude) * Math.PI) / 180;
  const lat2 = (Number(to.latitude) * Math.PI) / 180;
  const deltaLat = ((Number(to.latitude) - Number(from.latitude)) * Math.PI) / 180;
  const deltaLng = ((Number(to.longitude) - Number(from.longitude)) * Math.PI) / 180;
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const roundCoordinate = (value, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round(Number(value) * factor) / factor;
};

const validateTrackingPoint = (input = {}, now = new Date()) => {
  const latitude = toNumber(input.latitude);
  const longitude = toNumber(input.longitude);
  if (latitude === null || longitude === null) {
    throw new TrackingValidationError('A numeric latitude and longitude are required');
  }
  if (latitude < -90 || latitude > 90) {
    throw new TrackingValidationError('Latitude must be between -90 and 90');
  }
  if (longitude < -180 || longitude > 180) {
    throw new TrackingValidationError('Longitude must be between -180 and 180');
  }

  const accuracy = input.accuracy === undefined || input.accuracy === null
    ? null
    : toNumber(input.accuracy);
  if (accuracy !== null && (accuracy < 0 || accuracy > MAX_ACCURACY_METERS)) {
    throw new TrackingValidationError(`Location accuracy must be between 0 and ${MAX_ACCURACY_METERS} meters`);
  }

  const speed = input.speed === undefined || input.speed === null ? null : toNumber(input.speed);
  if (speed !== null && (speed < 0 || speed > 150)) {
    throw new TrackingValidationError('Speed must be between 0 and 150 meters per second');
  }

  const heading = input.heading === undefined || input.heading === null ? null : toNumber(input.heading);
  if (heading !== null && (heading < 0 || heading >= 360)) {
    throw new TrackingValidationError('Heading must be between 0 and 359 degrees');
  }

  const recordedAt = input.recordedAt ? new Date(input.recordedAt) : now;
  if (Number.isNaN(recordedAt.getTime())) {
    throw new TrackingValidationError('recordedAt must be a valid timestamp');
  }
  const nowMs = now instanceof Date ? now.getTime() : Date.now();
  if (recordedAt.getTime() > nowMs + MAX_FUTURE_SKEW_MS) {
    throw new TrackingValidationError('Location timestamp is too far in the future');
  }
  if (recordedAt.getTime() < nowMs - MAX_PAST_SKEW_MS) {
    throw new TrackingValidationError('Location timestamp is too old to accept');
  }

  const source = String(input.source || 'device').trim().toLowerCase();
  if (!['device', 'manual', 'admin'].includes(source)) {
    throw new TrackingValidationError('Tracking source must be device, manual, or admin');
  }

  return {
    latitude,
    longitude,
    accuracy,
    speedMps: speed,
    heading,
    recordedAt,
    source,
    locationLabel: String(input.location || '').trim().slice(0, 200),
  };
};

const evaluateTrackingPoint = ({ point, previous, now = new Date() }) => {
  const flags = [];
  let distanceFromPreviousMeters = 0;
  let elapsedSeconds = 0;
  let computedSpeedMps = point.speedMps;

  if (previous) {
    distanceFromPreviousMeters = haversineMeters(previous, point);
    elapsedSeconds = Math.max(
      0,
      (new Date(point.recordedAt).getTime() - new Date(previous.recordedAt || previous.timestamp).getTime()) / 1000
    );
    if (computedSpeedMps === null && elapsedSeconds > 0) {
      computedSpeedMps = distanceFromPreviousMeters / elapsedSeconds;
    }
    const derivedSpeedMps = elapsedSeconds > 0 ? distanceFromPreviousMeters / elapsedSeconds : null;
    if (
      (computedSpeedMps !== null && computedSpeedMps > MAX_REASONABLE_SPEED_MPS) ||
      (derivedSpeedMps !== null && derivedSpeedMps > MAX_REASONABLE_SPEED_MPS)
    ) {
      flags.push('implausible-speed');
    }
    if (distanceFromPreviousMeters > SUSPICIOUS_JUMP_METERS && elapsedSeconds < 120) {
      flags.push('position-jump');
    }
    if (point.accuracy !== null && point.accuracy > 1000) {
      flags.push('low-accuracy');
    }
  }

  return {
    ...point,
    distanceFromPreviousMeters: Math.round(distanceFromPreviousMeters * 100) / 100,
    elapsedSeconds: Math.round(elapsedSeconds),
    computedSpeedMps:
      computedSpeedMps === null || computedSpeedMps === undefined
        ? null
        : Math.round(computedSpeedMps * 100) / 100,
    suspicious: flags.length > 0,
    flags,
    acceptedAt: now,
  };
};

const geofenceStatus = (geofence, point) => {
  if (!geofence?.enabled || !geofence?.center) return null;
  const center = {
    latitude: Number(geofence.center.latitude),
    longitude: Number(geofence.center.longitude),
  };
  if (!Number.isFinite(center.latitude) || !Number.isFinite(center.longitude)) return null;
  const radiusMeters = Number(geofence.radiusMeters);
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) return null;
  const distanceMeters = haversineMeters(center, point);
  const inside = distanceMeters <= radiusMeters;
  let event = 'unchanged';
  if (inside && !geofence.inside) event = 'entered';
  if (!inside && geofence.inside) event = 'exited';
  return {
    inside,
    distanceMeters: Math.round(distanceMeters),
    radiusMeters,
    event,
  };
};

const summarizeTracking = (pings = [], tracking = {}) => {
  const sorted = [...pings].sort(
    (left, right) =>
      new Date(left.recordedAt || left.timestamp).getTime() -
      new Date(right.recordedAt || right.timestamp).getTime()
  );
  const first = sorted[0] || null;
  const last = sorted[sorted.length - 1] || null;
  let distanceMeters = 0;
  for (let index = 1; index < sorted.length; index += 1) {
    distanceMeters += haversineMeters(sorted[index - 1], sorted[index]);
  }
  const firstAt = first ? new Date(first.recordedAt || first.timestamp) : null;
  const lastAt = last ? new Date(last.recordedAt || last.timestamp) : null;
  const durationSeconds =
    firstAt && lastAt ? Math.max(0, Math.round((lastAt.getTime() - firstAt.getTime()) / 1000)) : 0;
  const activeDurationSeconds =
    tracking.status === 'active' && tracking.startedAt
      ? Math.max(0, Math.round((Date.now() - new Date(tracking.startedAt).getTime()) / 1000))
      : durationSeconds;

  return {
    pingCount: sorted.length,
    distanceMeters: Math.round(distanceMeters * 100) / 100,
    distanceKm: Math.round((distanceMeters / 1000) * 1000) / 1000,
    durationSeconds: activeDurationSeconds,
    sampledDurationSeconds: durationSeconds,
    averageSpeedMps:
      durationSeconds > 0 ? Math.round((distanceMeters / durationSeconds) * 100) / 100 : 0,
    suspiciousPingCount: sorted.filter((ping) => ping.suspicious).length,
    firstPosition: first
      ? {
          latitude: Number(first.latitude),
          longitude: Number(first.longitude),
          recordedAt: firstAt?.toISOString() || null,
        }
      : null,
    lastPosition: last
      ? {
          latitude: Number(last.latitude),
          longitude: Number(last.longitude),
          recordedAt: lastAt?.toISOString() || null,
        }
      : null,
    lastRecordedAt: lastAt?.toISOString() || null,
  };
};

const projectTrackingForConsumer = (shipment) => {
  const analytics = summarizeTracking(shipment.gpsTracking || [], shipment.tracking || {});
  const last = analytics.lastPosition;
  const geofence = shipment.geofence?.enabled
    ? {
        label: String(shipment.geofence.label || '').slice(0, 120),
        radiusMeters: shipment.geofence.radiusMeters,
        inside: Boolean(shipment.geofence.inside),
      }
    : null;
  return {
    status: shipment.tracking?.status || 'not-started',
    lastPingAt: analytics.lastRecordedAt,
    distanceKm: analytics.distanceKm,
    approximateLastPosition: last
      ? {
          latitude: roundCoordinate(last.latitude, 2),
          longitude: roundCoordinate(last.longitude, 2),
        }
      : null,
    geofence,
    privacy:
      'Consumer view shows an approximate last position rounded to about one kilometre. Raw GPS pings, device accuracy, driver contact details, and full movement history are never exposed.',
  };
};

const projectTrackingForManager = (shipment) => {
  const analytics = summarizeTracking(shipment.gpsTracking || [], shipment.tracking || {});
  return {
    tracking: shipment.tracking || {},
    geofence: shipment.geofence || {},
    analytics,
    pings: (shipment.gpsTracking || []).map((ping) => ({
      latitude: ping.latitude,
      longitude: ping.longitude,
      accuracy: ping.accuracy,
      speedMps: ping.speedMps,
      heading: ping.heading,
      location: ping.location,
      source: ping.source,
      distanceFromPreviousMeters: ping.distanceFromPreviousMeters,
      suspicious: Boolean(ping.suspicious),
      flags: ping.flags || [],
      recordedAt: ping.recordedAt || ping.timestamp,
    })),
    privacy:
      'Manager view includes raw GPS pings for operational oversight. Do not share exact coordinates or driver contact details publicly.',
  };
};

module.exports = {
  EARTH_RADIUS_METERS,
  MAX_ACCURACY_METERS,
  MAX_REASONABLE_SPEED_MPS,
  TrackingValidationError,
  haversineMeters,
  roundCoordinate,
  validateTrackingPoint,
  evaluateTrackingPoint,
  geofenceStatus,
  summarizeTracking,
  projectTrackingForConsumer,
  projectTrackingForManager,
};
