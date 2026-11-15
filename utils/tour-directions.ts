import { getGoogleMapsApiKey } from './maps-config';
import { MapPoint } from './tour-map';

export type LatLng = { latitude: number; longitude: number };

export type RouteLegSummary = {
  fromLabel: string;
  toLabel: string;
  distanceMeters: number;
};

export type TourDrivingRoute = {
  coordinates: LatLng[];
  legs: RouteLegSummary[];
  totalDistanceMeters: number;
};

type DirectionsLeg = {
  distance?: { value?: number; text?: string };
};

type DirectionsRoute = {
  overview_polyline?: { points?: string };
  legs?: DirectionsLeg[];
};

type DirectionsResponse = {
  status: string;
  error_message?: string;
  routes?: DirectionsRoute[];
};

export function formatDistanceKm(meters: number): string {
  const km = meters / 1000;
  return `${km.toLocaleString('pl-PL', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} km`;
}

/** Dekoder polilinii Google Encoded Polyline. */
export function decodeGooglePolyline(encoded: string): LatLng[] {
  const coordinates: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    coordinates.push({
      latitude: lat / 1e5,
      longitude: lng / 1e5,
    });
  }

  return coordinates;
}

function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function buildStraightFallback(points: MapPoint[]): TourDrivingRoute {
  const legs: RouteLegSummary[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const meters = haversineMeters(from, to);
    total += meters;
    legs.push({
      fromLabel: from.label,
      toLabel: to.label,
      distanceMeters: meters,
    });
  }

  return {
    coordinates: points.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
    legs,
    totalDistanceMeters: total,
  };
}

async function fetchDirectionsChunk(
  chunk: MapPoint[],
  apiKey: string,
): Promise<TourDrivingRoute | null> {
  if (chunk.length < 2) return null;

  const origin = `${chunk[0].latitude},${chunk[0].longitude}`;
  const destination = `${chunk[chunk.length - 1].latitude},${chunk[chunk.length - 1].longitude}`;
  const middle = chunk.slice(1, -1);
  const waypoints =
    middle.length > 0
      ? middle.map((p) => `${p.latitude},${p.longitude}`).join('|')
      : '';

  const params = new URLSearchParams({
    origin,
    destination,
    mode: 'driving',
    units: 'metric',
    key: apiKey,
  });
  if (waypoints) {
    params.set('waypoints', waypoints);
  }

  const response = await fetch(
    `https://maps.googleapis.com/maps/api/directions/json?${params.toString()}`,
  );
  if (!response.ok) return null;

  const data = (await response.json()) as DirectionsResponse;
  if (data.status !== 'OK' || !data.routes?.[0]) {
    console.warn('Directions API', data.status, data.error_message);
    return null;
  }

  const route = data.routes[0];
  const encoded = route.overview_polyline?.points;
  const coordinates = encoded ? decodeGooglePolyline(encoded) : [];
  if (coordinates.length < 2) return null;

  const apiLegs = route.legs ?? [];
  const legs: RouteLegSummary[] = [];
  let total = 0;

  for (let i = 0; i < chunk.length - 1; i++) {
    const meters = apiLegs[i]?.distance?.value ?? haversineMeters(chunk[i], chunk[i + 1]);
    total += meters;
    legs.push({
      fromLabel: chunk[i].label,
      toLabel: chunk[i + 1].label,
      distanceMeters: meters,
    });
  }

  return { coordinates, legs, totalDistanceMeters: total };
}

/**
 * Trasa samochodowa Google Directions (Z → 1 → 2…).
 * Przy > 23 waypointach dzieli zapytanie na części.
 * Bez klucza / przy błędzie — prosta linia + dystans geodezyjny.
 */
export async function fetchTourDrivingRoute(
  points: MapPoint[],
): Promise<{ route: TourDrivingRoute; usedRoads: boolean }> {
  if (points.length < 2) {
    return {
      route: {
        coordinates: points.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        legs: [],
        totalDistanceMeters: 0,
      },
      usedRoads: false,
    };
  }

  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return { route: buildStraightFallback(points), usedRoads: false };
  }

  // Directions: max ~25 punktów łącznie (origin + destination + waypoints)
  const maxPointsPerRequest = 23;
  try {
    if (points.length <= maxPointsPerRequest) {
      const route = await fetchDirectionsChunk(points, apiKey);
      if (route) return { route, usedRoads: true };
      return { route: buildStraightFallback(points), usedRoads: false };
    }

    const allCoords: LatLng[] = [];
    const allLegs: RouteLegSummary[] = [];
    let total = 0;

    for (let start = 0; start < points.length - 1; start += maxPointsPerRequest - 1) {
      const end = Math.min(start + maxPointsPerRequest - 1, points.length - 1);
      const chunk = points.slice(start, end + 1);
      const part = await fetchDirectionsChunk(chunk, apiKey);
      if (!part) {
        return { route: buildStraightFallback(points), usedRoads: false };
      }

      if (allCoords.length === 0) {
        allCoords.push(...part.coordinates);
      } else {
        allCoords.push(...part.coordinates.slice(1));
      }
      allLegs.push(...part.legs);
      total += part.totalDistanceMeters;
    }

    return {
      route: {
        coordinates: allCoords,
        legs: allLegs,
        totalDistanceMeters: total,
      },
      usedRoads: true,
    };
  } catch (error) {
    console.warn('fetchTourDrivingRoute', error);
    return { route: buildStraightFallback(points), usedRoads: false };
  }
}
