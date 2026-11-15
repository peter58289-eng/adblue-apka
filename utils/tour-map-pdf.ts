import * as FileSystem from 'expo-file-system/legacy';

import { Tour, UnloadingOrder } from '../types/tour';
import { getSortedUnloadings } from './tour-calc';
import { getGoogleMapsApiKeys } from './maps-config';
import { buildOsmTileMapHtml } from './tour-map-osm-pdf';
import {
  buildGoogleStaticMapOverlayHtml,
  buildGoogleStaticMapUrl,
  buildStaticMapUrl,
  buildSvgMapHtml,
  geocodeTourMapInOrder,
  MapPoint,
} from './tour-map';

type PdfExportProgress = (message: string) => void;

const MAP_HEADERS = {
  Accept: 'image/png,image/jpeg,image/*',
  'User-Agent': 'adblue-apka/1.0 (pdf export)',
};

async function responseToBase64DataUri(response: Response): Promise<string | null> {
  const contentType = response.headers.get('content-type') ?? 'image/png';
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return null;

  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }

  const base64 = globalThis.btoa(binary);
  return `data:${contentType};base64,${base64}`;
}

async function fetchStaticMapViaHttp(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { headers: MAP_HEADERS });
    if (!response.ok) return null;
    return await responseToBase64DataUri(response);
  } catch {
    return null;
  }
}

async function fetchStaticMapViaFileSystem(url: string): Promise<string | null> {
  const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!baseDir) return null;

  const dest = `${baseDir}tour-map-${Date.now()}.png`;
  try {
    await FileSystem.deleteAsync(dest, { idempotent: true });
    const result = await FileSystem.downloadAsync(url, dest, { headers: MAP_HEADERS });
    if (result.status < 200 || result.status >= 300) return null;

    const info = await FileSystem.getInfoAsync(dest);
    if (!info.exists) return null;

    const base64 = await FileSystem.readAsStringAsync(dest, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return `data:image/png;base64,${base64}`;
  } catch {
    return null;
  }
}

async function fetchMapImageDataUri(url: string): Promise<string | null> {
  const fromFetch = await fetchStaticMapViaHttp(url);
  if (fromFetch) return fromFetch;
  return fetchStaticMapViaFileSystem(url);
}

function escapePdfText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mapLegendHtml(points: MapPoint[]): string {
  if (points.length === 0) return '';
  const items = points
    .map((p) => {
      const address = p.address.replace(/\n/g, ', ').trim();
      const short = address.length > 80 ? `${address.slice(0, 77)}…` : address;
      const kind = p.kind === 'loading' ? 'Załadunek' : 'Rozładunek';
      return `<li><strong>${escapePdfText(p.label)}</strong> · ${kind}: ${escapePdfText(short)}</li>`;
    })
    .join('');
  return `<ol class="map-legend">${items}</ol>`;
}

function mapImageHtml(dataUri: string, attribution: string): string {
  return `<img src="${dataUri}" class="route-map" alt="Mapa trasy rozładunków"/>
<p class="map-attribution">${attribution}</p>`;
}

async function resolveMapImageHtml(
  points: MapPoint[],
  onProgress?: PdfExportProgress,
): Promise<string | null> {
  const apiKeys = getGoogleMapsApiKeys();
  for (const apiKey of apiKeys) {
    const googleUrl = buildGoogleStaticMapUrl(points, 640, 360, apiKey);
    if (!googleUrl) continue;
    onProgress?.('Pobieram mapę Google…');
    const googleImage = await fetchMapImageDataUri(googleUrl);
    if (!googleImage) continue;
    // Nakładka SVG z pełnymi numerami (Google Static Maps ma limit 1 znaku w label).
    const overlay = buildGoogleStaticMapOverlayHtml(points, googleImage, 640, 360);
    if (overlay) return overlay;
    return mapImageHtml(googleImage, '© Google Maps');
  }

  // Gdy jest skonfigurowany klucz Google — nie używamy OSM (mapa jak w Aktywna tura).
  if (apiKeys.length > 0) {
    onProgress?.('Mapa Google niedostępna — rysuję schemat…');
    return buildSvgMapHtml(points);
  }

  const osmTiles = await buildOsmTileMapHtml(points, onProgress);
  if (osmTiles) return osmTiles;

  const url = buildStaticMapUrl(points, 640, 360);
  if (url) {
    onProgress?.('Pobieram obraz mapy…');
    const osmImage = await fetchMapImageDataUri(url);
    if (osmImage) {
      return mapImageHtml(osmImage, '© OpenStreetMap contributors');
    }
  }

  return buildSvgMapHtml(points);
}

export async function buildTourMapHtml(
  unloadings: UnloadingOrder[],
  onProgress?: PdfExportProgress,
  loadings: Tour['loadings'] = [],
): Promise<string> {
  if (unloadings.length === 0 && loadings.length === 0) return '';

  onProgress?.('Przygotowuję mapę trasy…');
  const { points, failedLoadingIndices, failedUnloadingIndices } = await geocodeTourMapInOrder(
    loadings,
    unloadings,
  );

  if (points.length === 0) {
    return `<h2 class="section-title">Mapa trasy rozładunków</h2>
      <p class="map-missing">Nie udało się zlokalizować adresów na mapie.</p>`;
  }

  onProgress?.('Przygotowuję mapę trasy…');
  const mapImg =
    (await resolveMapImageHtml(points, onProgress)) ??
    `<p class="map-missing">Nie udało się przygotować mapy trasy.</p>`;

  const failedParts: string[] = [];
  if (failedLoadingIndices.length > 0) {
    failedParts.push(
      `załadunków: ${failedLoadingIndices.map((n) => `#${n}`).join(', ')}`,
    );
  }
  if (failedUnloadingIndices.length > 0) {
    failedParts.push(
      `rozładunków: ${failedUnloadingIndices.map((n) => `#${n}`).join(', ')}`,
    );
  }
  const failedNote =
    failedParts.length > 0
      ? `<p class="map-missing">Nie znaleziono na mapie ${failedParts.join('; ')}.</p>`
      : '';

  return `<h2 class="section-title">Mapa trasy (załadunek Z → rozładunki)</h2>
    ${mapImg}
    ${mapLegendHtml(points)}
    ${failedNote}`;
}

export async function buildTourMapHtmlFromTour(
  tour: Tour,
  onProgress?: PdfExportProgress,
): Promise<string> {
  return buildTourMapHtml(getSortedUnloadings(tour), onProgress, tour.loadings ?? []);
}
