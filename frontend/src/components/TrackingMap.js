import { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Circle, Polyline, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

const FitToTrack = ({ points, geofence }) => {
  const map = useMap();

  useEffect(() => {
    const coords = points
      .filter((point) => Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude)))
      .map((point) => [Number(point.latitude), Number(point.longitude)]);
    if (geofence?.center && Number.isFinite(Number(geofence.center.latitude))) {
      coords.push([Number(geofence.center.latitude), Number(geofence.center.longitude)]);
    }
    if (!coords.length) return;
    if (coords.length === 1) {
      map.setView(coords[0], 13);
      return;
    }
    map.fitBounds(coords, { padding: [30, 30], maxZoom: 14 });
  }, [map, points, geofence]);

  return null;
};

const TrackingMap = ({ points = [], geofence = null, height = 320, approximate = false }) => {
  const validPoints = points.filter(
    (point) => Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude))
  );

  if (!validPoints.length) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500" style={{ height }}>
        No location has been recorded for this shipment yet.
      </div>
    );
  }

  const center = [Number(validPoints[0].latitude), Number(validPoints[0].longitude)];
  const line = validPoints.map((point) => [Number(point.latitude), Number(point.longitude)]);

  return (
    <div className="overflow-hidden rounded-lg border border-gray-200">
      <MapContainer center={center} zoom={11} style={{ height, width: '100%' }} scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitToTrack points={validPoints} geofence={geofence} />
        {geofence?.enabled && geofence?.center && Number.isFinite(Number(geofence.center.latitude)) && (
          <Circle
            center={[Number(geofence.center.latitude), Number(geofence.center.longitude)]}
            radius={Number(geofence.radiusMeters) || 500}
            pathOptions={{ color: geofence.inside ? '#16a34a' : '#f59e0b', fillOpacity: 0.08 }}
          >
            <Popup>{geofence.label || 'Delivery geofence'}</Popup>
          </Circle>
        )}
        {line.length > 1 && <Polyline positions={line} pathOptions={{ color: '#2563eb', weight: 3 }} />}
        {validPoints.map((point, index) => (
          <CircleMarker
            key={`${point.latitude}-${point.longitude}-${index}`}
            center={[Number(point.latitude), Number(point.longitude)]}
            radius={index === validPoints.length - 1 ? 8 : 4}
            pathOptions={{
              color: point.suspicious ? '#dc2626' : '#1d4ed8',
              fillColor: point.suspicious ? '#ef4444' : '#3b82f6',
              fillOpacity: 0.85,
            }}
          >
            <Popup>
              <div className="text-xs">
                <div>{point.location || 'Tracked position'}</div>
                <div>{point.timestamp || point.recordedAt || ''}</div>
                {point.suspicious && <div className="text-red-600">Flagged for review</div>}
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      <p className="border-t border-gray-100 bg-gray-50 p-2 text-xs text-gray-500">
        {approximate
          ? 'Approximate position rounded to about one kilometre. Raw pings are not exposed to consumers.'
          : 'Map positions are submitted by the assigned transporter and are not independently verified. A geofence event does not transfer ownership, release escrow, or confirm delivery.'}
      </p>
    </div>
  );
};

export default TrackingMap;
