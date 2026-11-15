import * as IntentLauncher from 'expo-intent-launcher';
import * as Location from 'expo-location';
import { Alert, Linking, Platform } from 'react-native';

import { LoadingInfo, UnloadingOrder } from '../types/tour';
import { formatAddressForNav, resolveCoordinates } from './open-navigation';

export type MapPointKind = 'loading' | 'unloading';

export type MapPoint = {
  id: string;
  kind: MapPointKind;
  /** Etykieta na mapie: Z / Z2 / 1 / 2 … */
  label: string;
  index: number;
  address: string;
  status: UnloadingOrder['status'] | 'loading';
  latitude: number;
  longitude: number;
  arrivedAt?: string;
  completedAt?: string;
};

export type MapCoord = {
  id: string;
  index: number;
  latitude: number;
  longitude: number;
};

export function loadingMapQuery(loading: LoadingInfo): string {
  return (loading.address?.trim() || loading.location?.trim() || '').trim();
}

export function hasLoadingMapData(loading: LoadingInfo): boolean {
  if (
    typeof loading.latitude === 'number' &&
    typeof loading.longitude === 'number' &&
    Number.isFinite(loading.latitude) &&
    Number.isFinite(loading.longitude)
  ) {
    return true;
  }
  return loadingMapQuery(loading).length >= 3;
}

export function unloadingsGeoKey(unloadings: UnloadingOrder[]): string {
  return unloadings.map((o) => `${o.id}:${o.sortOrder}:${o.address}`).join('|');
}

export function loadingsGeoKey(loadings: LoadingInfo[]): string {
  return loadings
    .map(
      (l) =>
        `${l.id}:${l.location}:${l.address ?? ''}:${l.latitude ?? ''}:${l.longitude ?? ''}`,
    )
    .join('|');
}

export function tourMapGeoKey(loadings: LoadingInfo[], unloadings: UnloadingOrder[]): string {
  return `${loadingsGeoKey(loadings)}||${unloadingsGeoKey(unloadings)}`;
}

function loadingMarkerLabel(loadingIndex: number, loadingCount: number): string {
  if (loadingCount <= 1) return 'Z';
  return `Z${loadingIndex + 1}`;
}

export function buildMapPoints(
  unloadings: UnloadingOrder[],
  coords: MapCoord[],
  loadings: LoadingInfo[] = [],
  loadingCoords: MapCoord[] = [],
): MapPoint[] {
  const unloadingCoordById = new Map(coords.map((c) => [c.id, c]));
  const loadingCoordById = new Map(loadingCoords.map((c) => [c.id, c]));
  const mapableLoadings = loadings.filter((l) => loadingCoordById.has(l.id));

  const loadingPoints: MapPoint[] = mapableLoadings.flatMap((loading, loadingIndex) => {
    const coord = loadingCoordById.get(loading.id);
    if (!coord) return [];
    return [
      {
        id: loading.id,
        kind: 'loading' as const,
        label: loadingMarkerLabel(loadingIndex, mapableLoadings.length),
        index: loadingIndex,
        address: loadingMapQuery(loading) || loading.location,
        status: 'loading' as const,
        latitude: coord.latitude,
        longitude: coord.longitude,
      },
    ];
  });

  const unloadingPoints: MapPoint[] = unloadings.flatMap((order, index) => {
    const coord = unloadingCoordById.get(order.id);
    if (!coord) return [];

    return [
      {
        id: order.id,
        kind: 'unloading' as const,
        label: String(index + 1),
        index,
        address: order.address,
        status: order.status,
        latitude: coord.latitude,
        longitude: coord.longitude,
        arrivedAt: order.arrivedAt,
        completedAt: order.completedAt,
      },
    ];
  });

  return [...loadingPoints, ...unloadingPoints];
}

export async function geocodeLoadingsCoords(
  loadings: LoadingInfo[],
): Promise<{ coords: MapCoord[]; failedIndices: number[] }> {
  const coords: MapCoord[] = [];
  const failedIndices: number[] = [];

  for (let i = 0; i < loadings.length; i++) {
    const loading = loadings[i];
    if (
      typeof loading.latitude === 'number' &&
      typeof loading.longitude === 'number' &&
      Number.isFinite(loading.latitude) &&
      Number.isFinite(loading.longitude)
    ) {
      coords.push({
        id: loading.id,
        index: i,
        latitude: loading.latitude,
        longitude: loading.longitude,
      });
      continue;
    }

    const query = loadingMapQuery(loading);
    if (query.length < 3) {
      if (hasLoadingMapData(loading) || query.length > 0) failedIndices.push(i + 1);
      continue;
    }

    try {
      const resolved = await resolveCoordinates(query);
      if (resolved) {
        coords.push({
          id: loading.id,
          index: i,
          latitude: resolved.latitude,
          longitude: resolved.longitude,
        });
      } else {
        failedIndices.push(i + 1);
      }
    } catch {
      failedIndices.push(i + 1);
    }

    if (i < loadings.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  return { coords, failedIndices };
}

export async function geocodeUnloadingsCoords(
  unloadings: UnloadingOrder[],
): Promise<{ coords: MapCoord[]; failedIndices: number[] }> {
  const coords: MapCoord[] = [];
  const failedIndices: number[] = [];

  for (let i = 0; i < unloadings.length; i++) {
    const order = unloadings[i];
    if (
      typeof order.latitude === 'number' &&
      typeof order.longitude === 'number' &&
      Number.isFinite(order.latitude) &&
      Number.isFinite(order.longitude)
    ) {
      coords.push({
        id: order.id,
        index: i,
        latitude: order.latitude,
        longitude: order.longitude,
      });
      continue;
    }

    try {
      const resolved = await resolveCoordinates(order.address);
      if (resolved) {
        coords.push({
          id: order.id,
          index: i,
          latitude: resolved.latitude,
          longitude: resolved.longitude,
        });
      } else {
        failedIndices.push(i + 1);
      }
    } catch {
      failedIndices.push(i + 1);
    }

    if (i < unloadings.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  return { coords, failedIndices };
}

export async function geocodeTourMapCoords(
  loadings: LoadingInfo[],
  unloadings: UnloadingOrder[],
): Promise<{
  loadingCoords: MapCoord[];
  unloadingCoords: MapCoord[];
  failedLoadingIndices: number[];
  failedUnloadingIndices: number[];
}> {
  const loadingsResult = await geocodeLoadingsCoords(loadings);
  const unloadingsResult = await geocodeUnloadingsCoords(unloadings);
  return {
    loadingCoords: loadingsResult.coords,
    unloadingCoords: unloadingsResult.coords,
    failedLoadingIndices: loadingsResult.failedIndices,
    failedUnloadingIndices: unloadingsResult.failedIndices,
  };
}

export async function geocodeUnloadingsInOrder(
  unloadings: UnloadingOrder[],
): Promise<{ points: MapPoint[]; failedIndices: number[] }> {
  const { coords, failedIndices } = await geocodeUnloadingsCoords(unloadings);
  return { points: buildMapPoints(unloadings, coords), failedIndices };
}

export async function geocodeTourMapInOrder(
  loadings: LoadingInfo[],
  unloadings: UnloadingOrder[],
): Promise<{
  points: MapPoint[];
  failedLoadingIndices: number[];
  failedUnloadingIndices: number[];
}> {
  const result = await geocodeTourMapCoords(loadings, unloadings);
  return {
    points: buildMapPoints(
      unloadings,
      result.unloadingCoords,
      loadings,
      result.loadingCoords,
    ),
    failedLoadingIndices: result.failedLoadingIndices,
    failedUnloadingIndices: result.failedUnloadingIndices,
  };
}

function formatLatLng(latitude: number, longitude: number): string {
  return `${latitude},${longitude}`;
}

async function getCurrentLocationLatLng(): Promise<{ latitude: number; longitude: number } | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;

  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
  };
}

async function openMapsUrl(url: string): Promise<boolean> {
  // Najpierw uniwersalny https — na Androidzie IntentLauncher bywa otwierał Maps bez parametrów trasy.
  try {
    const can = await Linking.canOpenURL(url);
    if (can || Platform.OS === 'android') {
      await Linking.openURL(url);
      return true;
    }
  } catch {
    // fall through
  }

  if (Platform.OS === 'android') {
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: url,
        packageName: 'com.google.android.apps.maps',
      });
      return true;
    } catch {
      // ignore
    }
  }

  return false;
}

/** Buduje listę punktów trasy: załadunki → rozładunki (współrzędne mają pierwszeństwo). */
async function resolveRouteStops(
  unloadings: UnloadingOrder[],
  options?: { loadings?: LoadingInfo[]; points?: MapPoint[] },
): Promise<{ latitude: number; longitude: number; label: string }[]> {
  if (options?.points && options.points.length > 0) {
    return options.points.map((p) => ({
      latitude: p.latitude,
      longitude: p.longitude,
      label: p.label,
    }));
  }

  const stops: { latitude: number; longitude: number; label: string }[] = [];

  for (const [index, loading] of (options?.loadings ?? []).entries()) {
    if (
      typeof loading.latitude === 'number' &&
      typeof loading.longitude === 'number' &&
      Number.isFinite(loading.latitude) &&
      Number.isFinite(loading.longitude)
    ) {
      stops.push({
        latitude: loading.latitude,
        longitude: loading.longitude,
        label: `Z${index + 1}`,
      });
      continue;
    }
    const query = loadingMapQuery(loading);
    if (query.length < 3) continue;
    const coords = await resolveCoordinates(query);
    if (coords) {
      stops.push({ ...coords, label: `Z${index + 1}` });
    }
  }

  for (const [index, order] of unloadings.entries()) {
    const address = formatAddressForNav(order.address);
    if (address.length < 5) continue;
    const coords = await resolveCoordinates(order.address);
    if (coords) {
      stops.push({ ...coords, label: String(index + 1) });
    }
  }

  return stops;
}

function buildDirectionsApiUrl(
  origin: string,
  destination: string,
  waypoints: string[],
): string {
  let url =
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${encodeURIComponent(origin)}` +
    `&destination=${encodeURIComponent(destination)}` +
    `&travelmode=driving`;
  if (waypoints.length > 0) {
    // | nie kodujemy — Maps URL API oczekuje separatora %7C lub surowego |
    url += `&waypoints=${waypoints.map(encodeURIComponent).join('%7C')}`;
  }
  return url;
}

/** Ścieżka /dir/A/B/C — często pewniejsza na Androidzie niż same query params. */
function buildDirectionsPathUrl(stops: string[]): string {
  const path = stops.map((s) => encodeURIComponent(s)).join('/');
  return `https://www.google.com/maps/dir/${path}`;
}

export async function openGoogleMapsRoute(
  unloadings: UnloadingOrder[],
  options?: { loadings?: LoadingInfo[]; points?: MapPoint[] },
): Promise<void> {
  const stops = await resolveRouteStops(unloadings, options);

  if (stops.length === 0) {
    Alert.alert(
      'Brak adresów',
      'Nie udało się ustalić lokalizacji rozładunków. Sprawdź adresy na mapie w aplikacji.',
    );
    return;
  }

  const myLocation = await getCurrentLocationLatLng();
  const stopCoords = stops.map((s) => formatLatLng(s.latitude, s.longitude));

  // Start: GPS (jeśli jest), inaczej pierwszy punkt trasy (załadunek / 1. rozładunek)
  const origin = myLocation
    ? formatLatLng(myLocation.latitude, myLocation.longitude)
    : stopCoords[0];
  const destination = stopCoords[stopCoords.length - 1];

  // Punkty pośrednie (Maps mobile: zwykle do 9)
  const waypoints = (
    myLocation ? stopCoords.slice(0, -1) : stopCoords.slice(1, -1)
  ).slice(0, 9);

  const apiUrl = buildDirectionsApiUrl(origin, destination, waypoints);

  // Pełna lista w ścieżce /dir/A/B/C — zapas na Android
  const pathStops = myLocation ? [origin, ...stopCoords] : stopCoords;
  const pathUrl = buildDirectionsPathUrl(pathStops);

  if (await openMapsUrl(apiUrl)) return;
  if (await openMapsUrl(pathUrl)) return;

  // Ostateczny fallback: nawigacja Android do ostatniego + waypoints
  if (Platform.OS === 'android' && stopCoords.length > 0) {
    const dest = stopCoords[stopCoords.length - 1];
    const wp = stopCoords.slice(0, -1).slice(0, 9).join('%7C');
    const navUrl =
      `google.navigation:q=${dest}` + (wp ? `&waypoints=${wp}` : '');
    if (await openMapsUrl(navUrl)) return;
  }

  const searchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;
  if (await openMapsUrl(searchUrl)) {
    Alert.alert(
      'Google Maps',
      'Otwarto ostatni punkt. Pełna trasa nie została przekazana — spróbuj ponownie po załadowaniu mapy w aplikacji.',
    );
    return;
  }

  Alert.alert(
    'Google Maps',
    'Nie udało się otworzyć Google Maps. Sprawdź, czy aplikacja jest zainstalowana.',
  );
}

export function unloadingsMapKey(unloadings: UnloadingOrder[]): string {
  return unloadings
    .map((o) => `${o.id}:${o.sortOrder}:${o.address}:${o.status}:${o.arrivedAt ?? ''}:${o.completedAt ?? ''}`)
    .join('|');
}

function staticMarkerColor(status: MapPoint['status']): string {
  if (status === 'loading') return 'red';
  if (status === 'completed') return 'green';
  if (status === 'en_route') return 'yellow';
  return 'blue';
}

export function computeMapView(
  points: Pick<MapPoint, 'latitude' | 'longitude'>[],
): { lat: number; lon: number; zoom: number } | null {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return { lat: points[0].latitude, lon: points[0].longitude, zoom: 14 };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLon = Math.min(minLon, p.longitude);
    maxLon = Math.max(maxLon, p.longitude);
  }

  const lat = (minLat + maxLat) / 2;
  const lon = (minLon + maxLon) / 2;
  const span = Math.max(maxLat - minLat, maxLon - minLon, 0.01);

  let zoom = 14;
  if (span > 5) zoom = 6;
  else if (span > 2) zoom = 7;
  else if (span > 1) zoom = 8;
  else if (span > 0.5) zoom = 9;
  else if (span > 0.2) zoom = 10;
  else if (span > 0.1) zoom = 11;
  else if (span > 0.05) zoom = 12;
  else if (span > 0.02) zoom = 13;

  return { lat, lon, zoom };
}

export function buildStaticMapUrl(points: MapPoint[], width: number, height: number): string | null {
  const view = computeMapView(points);
  if (!view) return null;

  const w = Math.min(Math.max(width, 200), 640);
  const h = Math.min(Math.max(height, 200), 640);
  const markers = points
    .map((p) => `${p.latitude},${p.longitude},${staticMarkerColor(p.status)}`)
    .join('|');

  const params = new URLSearchParams({
    center: `${view.lat},${view.lon}`,
    zoom: String(view.zoom),
    size: `${w}x${h}`,
    maptype: 'mapnik',
    markers,
  });

  return `https://staticmap.openstreetmap.de/staticmap.php?${params.toString()}`;
}

/** Google Maps Static API — wymaga Maps Static API + klucza bez ograniczenia „tylko Android”.
 *  Etykiety markerów NIE są tu ustawiane: Static Maps obsługuje tylko 1 znak (stąd 10→„1”).
 *  Numery nakładamy osobno w SVG (patrz buildGoogleStaticMapOverlayHtml).
 */
export function buildGoogleStaticMapUrl(
  points: MapPoint[],
  width: number,
  height: number,
  apiKey: string,
): string | null {
  const view = computeMapView(points);
  if (!view || !apiKey.trim()) return null;

  const w = Math.min(Math.max(width, 200), 640);
  const h = Math.min(Math.max(height, 200), 640);

  const params = new URLSearchParams({
    center: `${view.lat},${view.lon}`,
    zoom: String(view.zoom),
    size: `${w}x${h}`,
    scale: '2',
    maptype: 'roadmap',
    key: apiKey.trim(),
  });

  // Bez markerów Google (limit 1 znaku w label) — numerację rysujemy w SVG.
  if (points.length >= 2) {
    const pathCoords = points.map((p) => `${p.latitude},${p.longitude}`).join('|');
    params.append('path', `color:0x1565c0FF|weight:3|${pathCoords}`);
  } else if (points.length === 1) {
    // Sam środek mapy wystarczy; pinezka będzie z nakładki SVG.
  }

  return `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`;
}

function latLngToWorldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const siny = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  const y = 0.5 - Math.log((1 + siny) / (1 - siny)) / (4 * Math.PI);
  const scale = 256 * 2 ** zoom;
  return {
    x: ((lng + 180) / 360) * scale,
    y: y * scale,
  };
}

/** Nakładka SVG z pełnymi etykietami (1, 2, … 10) na obrazie Google Static Maps. */
export function buildGoogleStaticMapOverlayHtml(
  points: MapPoint[],
  imageDataUri: string,
  width = 640,
  height = 360,
): string | null {
  const view = computeMapView(points);
  if (!view || points.length === 0) return null;

  const w = Math.min(Math.max(width, 200), 640);
  const h = Math.min(Math.max(height, 200), 640);
  const center = latLngToWorldPixel(view.lat, view.lon, view.zoom);

  const project = (lat: number, lng: number) => {
    const world = latLngToWorldPixel(lat, lng, view.zoom);
    return {
      x: world.x - center.x + w / 2,
      y: world.y - center.y + h / 2,
    };
  };

  const markers = points
    .map((p) => {
      const { x, y } = project(p.latitude, p.longitude);
      const fill = svgMarkerFill(p.status);
      const fontSize = p.label.length >= 2 ? 11 : 13;
      const radius = p.label.length >= 2 ? 15 : 14;
      const safeLabel = p.label
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="${fontSize}" font-weight="bold" font-family="Arial,sans-serif">${safeLabel}</text>`;
    })
    .join('\n');

  return `<div class="route-map route-map-google" style="position:relative;width:100%;max-width:${w}px;height:${h}px;margin:0 auto;overflow:hidden;background:#dde4ea;">
<img src="${imageDataUri}" alt="Mapa trasy" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:fill;display:block;"/>
<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
${markers}
</svg>
</div>
<p class="map-attribution">© Google Maps</p>`;
}

function svgMarkerFill(status: MapPoint['status']): string {
  if (status === 'loading') return '#c62828';
  if (status === 'completed') return '#28a745';
  if (status === 'en_route') return '#e6a800';
  return '#1565c0';
}

/** Prosta mapa SVG — działa offline w PDF, gdy zewnętrzny serwis map nie odpowiada. */
export function buildSvgMapDataUri(points: MapPoint[], width = 640, height = 360): string | null {
  if (points.length === 0) return null;

  const pad = 36;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLon = Math.min(minLon, p.longitude);
    maxLon = Math.max(maxLon, p.longitude);
  }

  const latSpan = Math.max(maxLat - minLat, 0.01);
  const lonSpan = Math.max(maxLon - minLon, 0.01);

  const project = (lat: number, lon: number) => ({
    x: pad + ((lon - minLon) / lonSpan) * (width - 2 * pad),
    y: pad + ((maxLat - lat) / latSpan) * (height - 2 * pad),
  });

  const linePoints = points
    .map((p) => {
      const { x, y } = project(p.latitude, p.longitude);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const markers = points
    .map((p) => {
      const { x, y } = project(p.latitude, p.longitude);
      const fill = svgMarkerFill(p.status);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold" font-family="Arial,sans-serif">${p.label}</text>`;
    })
    .join('\n');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="#dde4ea"/>
<polyline points="${linePoints}" fill="none" stroke="#1565c0" stroke-width="2.5"/>
${markers}
</svg>`;

  const encoded = encodeURIComponent(svg);
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}

/** SVG w HTML — pewniejsze renderowanie w expo-print niż img z data URI. */
export function buildSvgMapHtml(points: MapPoint[], width = 640, height = 360): string | null {
  if (points.length === 0) return null;

  const pad = 36;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLon = Math.min(minLon, p.longitude);
    maxLon = Math.max(maxLon, p.longitude);
  }

  const latSpan = Math.max(maxLat - minLat, 0.01);
  const lonSpan = Math.max(maxLon - minLon, 0.01);

  const project = (lat: number, lon: number) => ({
    x: pad + ((lon - minLon) / lonSpan) * (width - 2 * pad),
    y: pad + ((maxLat - lat) / latSpan) * (height - 2 * pad),
  });

  const linePoints = points
    .map((p) => {
      const { x, y } = project(p.latitude, p.longitude);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const markers = points
    .map((p) => {
      const { x, y } = project(p.latitude, p.longitude);
      const fill = svgMarkerFill(p.status);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold" font-family="Arial,sans-serif">${p.label}</text>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="auto" viewBox="0 0 ${width} ${height}" class="route-map">
<rect width="100%" height="100%" fill="#dde4ea"/>
<polyline points="${linePoints}" fill="none" stroke="#1565c0" stroke-width="2.5"/>
${markers}
</svg>`;
}
