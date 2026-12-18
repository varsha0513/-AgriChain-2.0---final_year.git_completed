const {
  haversineMeters,
  roundCoordinate,
  validateTrackingPoint,
  evaluateTrackingPoint,
  geofenceStatus,
  summarizeTracking,
  projectTrackingForConsumer,
  projectTrackingForManager,
  TrackingValidationError,
} = require('../../services/trackingService');

const at = (iso) => new Date(iso);

describe('GPS tracking validation', () => {
  test('accepts a valid device point and normalizes fields', () => {
    const point = validateTrackingPoint(
      {
        latitude: '18.5204',
        longitude: '73.8567',
        accuracy: 12,
        speed: 4.5,
        heading: 90,
        source: 'device',
        location: 'Pune',
        recordedAt: '2026-01-01T10:00:00.000Z',
      },
      at('2026-01-01T10:00:30.000Z')
    );
    expect(point.latitude).toBe(18.5204);
    expect(point.longitude).toBe(73.8567);
    expect(point.speedMps).toBe(4.5);
    expect(point.source).toBe('device');
    expect(point.locationLabel).toBe('Pune');
    expect(point.recordedAt.toISOString()).toBe('2026-01-01T10:00:00.000Z');
  });

  test('rejects invalid coordinates, accuracy, speed, heading, and timestamps', () => {
    const now = at('2026-01-01T10:00:00.000Z');
    expect(() => validateTrackingPoint({ latitude: 91, longitude: 0 }, now)).toThrow(/Latitude/);
    expect(() => validateTrackingPoint({ latitude: 0, longitude: 181 }, now)).toThrow(/Longitude/);
    expect(() => validateTrackingPoint({ latitude: 'x', longitude: 0 }, now)).toThrow(/numeric/);
    expect(() => validateTrackingPoint({ latitude: 0, longitude: 0, accuracy: 6000 }, now)).toThrow(/accuracy/);
    expect(() => validateTrackingPoint({ latitude: 0, longitude: 0, speed: 200 }, now)).toThrow(/Speed/);
    expect(() => validateTrackingPoint({ latitude: 0, longitude: 0, heading: 360 }, now)).toThrow(/Heading/);
    expect(() =>
      validateTrackingPoint({ latitude: 0, longitude: 0, recordedAt: '2026-01-01T12:00:00.000Z' }, now)
    ).toThrow(/future/);
    expect(() =>
      validateTrackingPoint({ latitude: 0, longitude: 0, recordedAt: '2025-12-01T00:00:00.000Z' }, now)
    ).toThrow(/too old/);
    expect(() =>
      validateTrackingPoint({ latitude: 0, longitude: 0, source: 'satellite' }, now)
    ).toThrow(TrackingValidationError);
  });
});

describe('GPS distance and analytics', () => {
  test('computes haversine distance and rounds coordinates', () => {
    const meters = haversineMeters(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 1 }
    );
    expect(meters).toBeGreaterThan(111000);
    expect(meters).toBeLessThan(111500);
    expect(roundCoordinate(18.5204123, 2)).toBe(18.52);
    expect(roundCoordinate(73.8567123, 2)).toBe(73.86);
  });

  test('flags implausible speed and position jumps', () => {
    const now = at('2026-01-01T10:01:00.000Z');
    const first = {
      latitude: 18.5,
      longitude: 73.8,
      accuracy: 10,
      speedMps: 0,
      heading: 0,
      recordedAt: at('2026-01-01T10:00:00.000Z'),
      source: 'device',
      locationLabel: '',
    };
    const jump = evaluateTrackingPoint({
      point: { ...first, latitude: 19.5, longitude: 74.8, recordedAt: now },
      previous: first,
      now,
    });
    expect(jump.suspicious).toBe(true);
    expect(jump.flags).toContain('implausible-speed');
    expect(jump.flags).toContain('position-jump');
    expect(jump.distanceFromPreviousMeters).toBeGreaterThan(100000);
  });

  test('summarizes pings into distance, duration, and suspicious counts', () => {
    const pings = [
      { latitude: 18.5, longitude: 73.8, recordedAt: '2026-01-01T10:00:00.000Z' },
      { latitude: 18.51, longitude: 73.8, recordedAt: '2026-01-01T10:10:00.000Z', suspicious: false },
      { latitude: 18.52, longitude: 73.8, recordedAt: '2026-01-01T10:20:00.000Z', suspicious: true },
    ];
    const summary = summarizeTracking(pings, { status: 'stopped', startedAt: '2026-01-01T10:00:00.000Z' });
    expect(summary.pingCount).toBe(3);
    expect(summary.distanceMeters).toBeGreaterThan(2000);
    expect(summary.durationSeconds).toBe(1200);
    expect(summary.suspiciousPingCount).toBe(1);
    expect(summary.firstPosition.recordedAt).toBe('2026-01-01T10:00:00.000Z');
    expect(summary.lastPosition.recordedAt).toBe('2026-01-01T10:20:00.000Z');
  });
});

describe('Geofence evaluation', () => {
  const geofence = {
    enabled: true,
    center: { latitude: 18.5, longitude: 73.8 },
    radiusMeters: 500,
    inside: false,
  };

  test('detects entry and exit without side effects', () => {
    const entered = geofenceStatus(geofence, { latitude: 18.5001, longitude: 73.8001 });
    expect(entered.inside).toBe(true);
    expect(entered.event).toBe('entered');
    expect(entered.distanceMeters).toBeLessThan(500);

    const exited = geofenceStatus(
      { ...geofence, inside: true },
      { latitude: 18.6, longitude: 73.9 }
    );
    expect(exited.inside).toBe(false);
    expect(exited.event).toBe('exited');
  });

  test('returns null when the geofence is disabled or incomplete', () => {
    expect(geofenceStatus({ enabled: false }, { latitude: 0, longitude: 0 })).toBeNull();
    expect(geofenceStatus({ enabled: true }, { latitude: 0, longitude: 0 })).toBeNull();
  });
});

describe('Tracking privacy projections', () => {
  const shipment = {
    tracking: { status: 'active', startedAt: '2026-01-01T10:00:00.000Z' },
    geofence: {
      enabled: true,
      label: 'Delivery hub',
      radiusMeters: 400,
      inside: true,
      center: { latitude: 18.5, longitude: 73.8 },
    },
    gpsTracking: [
      {
        latitude: 18.5204123,
        longitude: 73.8567123,
        accuracy: 8,
        speedMps: 4,
        heading: 90,
        location: 'Exact farm gate',
        driverPhone: '+1234567890',
        recordedAt: '2026-01-01T10:05:00.000Z',
      },
    ],
  };

  test('consumer projection rounds coordinates and omits raw pings', () => {
    const view = projectTrackingForConsumer(shipment);
    expect(view.approximateLastPosition).toEqual({ latitude: 18.52, longitude: 73.86 });
    expect(view.distanceKm).toBe(0);
    expect(view).not.toHaveProperty('pings');
    expect(JSON.stringify(view)).not.toContain('+1234567890');
    expect(JSON.stringify(view)).not.toContain('Exact farm gate');
    expect(view.privacy).toMatch(/approximate/i);
  });

  test('manager projection includes raw pings and operational fields', () => {
    const view = projectTrackingForManager(shipment);
    expect(view.pings).toHaveLength(1);
    expect(view.pings[0].accuracy).toBe(8);
    expect(view.pings[0].location).toBe('Exact farm gate');
    expect(view.analytics.pingCount).toBe(1);
    expect(view.privacy).toMatch(/operational oversight/i);
  });
});
