import { MapPoint } from './tour-map';

const TILE_SIZE = 256;
const OSM_TILE_BASE = 'https://tile.openstreetmap.org';
const MAP_HEADERS = {
  Accept: 'image/png,image/*',
  'User-Agent': 'adblue-apka/1.0 (pdf export; contact: adblue-apka)',
};

type TileGrid = {
  zoom: number;
  minTileX: number;
  minTileY: number;
  cols: number;
  rows: number;
  width: number;
  height: number;
};

function latLonToTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const scale = 2 ** zoom;
  const x = Math.floor(((lon + 180) / 360) * scale);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * scale,
  );
  return { x, y };
}

function latLonToWorldPixel(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function pickOsmTileGrid(points: MapPoint[], maxAxis = 5): TileGrid | null {
  if (points.length === 0) return null;

  for (let zoom = 14; zoom >= 5; zoom -= 1) {
    let minTileX = Infinity;
    let maxTileX = -Infinity;
    let minTileY = Infinity;
    let maxTileY = -Infinity;

    for (const p of points) {
      const tile = latLonToTile(p.latitude, p.longitude, zoom);
      minTileX = Math.min(minTileX, tile.x);
      maxTileX = Math.max(maxTileX, tile.x);
      minTileY = Math.min(minTileY, tile.y);
      maxTileY = Math.max(maxTileY, tile.y);
    }

    minTileX = Math.max(0, minTileX - 1);
    maxTileX = maxTileX + 1;
    minTileY = Math.max(0, minTileY - 1);
    maxTileY = maxTileY + 1;

    const cols = maxTileX - minTileX + 1;
    const rows = maxTileY - minTileY + 1;

    if (cols <= maxAxis && rows <= maxAxis) {
      return {
        zoom,
        minTileX,
        minTileY,
        cols,
        rows,
        width: cols * TILE_SIZE,
        height: rows * TILE_SIZE,
      };
    }
  }

  return null;
}

function markerFill(status: MapPoint['status']): string {
  if (status === 'loading') return '#c62828';
  if (status === 'completed') return '#28a745';
  if (status === 'en_route') return '#e6a800';
  return '#1565c0';
}

async function fetchTileAsDataUri(z: number, x: number, y: number): Promise<string | null> {
  try {
    const response = await fetch(`${OSM_TILE_BASE}/${z}/${x}/${y}.png`, { headers: MAP_HEADERS });
    if (!response.ok) return null;

    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length === 0) return null;

    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }

    return `data:image/png;base64,${globalThis.btoa(binary)}`;
  } catch {
    return null;
  }
}

export async function buildOsmTileMapHtml(
  points: MapPoint[],
  onProgress?: (message: string) => void,
): Promise<string | null> {
  const grid = pickOsmTileGrid(points);
  if (!grid) return null;

  onProgress?.('Pobieram mapę OpenStreetMap…');

  const tileJobs: { left: number; top: number; z: number; x: number; y: number }[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      tileJobs.push({
        left: col * TILE_SIZE,
        top: row * TILE_SIZE,
        z: grid.zoom,
        x: grid.minTileX + col,
        y: grid.minTileY + row,
      });
    }
  }

  const tileResults = await Promise.all(
    tileJobs.map(async (job) => {
      const src = await fetchTileAsDataUri(job.z, job.x, job.y);
      return src ? { left: job.left, top: job.top, src } : null;
    }),
  );

  const tiles = tileResults.filter((tile): tile is { left: number; top: number; src: string } => tile != null);
  if (tiles.length === 0) return null;

  const project = (lat: number, lon: number) => {
    const world = latLonToWorldPixel(lat, lon, grid.zoom);
    return {
      x: world.x - grid.minTileX * TILE_SIZE,
      y: world.y - grid.minTileY * TILE_SIZE,
    };
  };

  const linePoints = points
    .map((p) => {
      const { x, y } = project(p.latitude, p.longitude);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const markers = points
    .map((p) => {
      const { x, y } = project(p.latitude, p.longitude);
      const fill = markerFill(p.status);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold" font-family="Arial,sans-serif">${p.label}</text>`;
    })
    .join('\n');

  const displayW = 640;
  const displayH = Math.min(Math.round((grid.height / grid.width) * displayW), 420);

  const tilesHtml = tiles
    .map((tile) => {
      const left = ((tile.left / grid.width) * displayW).toFixed(1);
      const top = ((tile.top / grid.height) * displayH).toFixed(1);
      const width = ((TILE_SIZE / grid.width) * displayW).toFixed(1);
      const height = ((TILE_SIZE / grid.height) * displayH).toFixed(1);
      return `<img src="${tile.src}" style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;display:block;" alt=""/>`;
    })
    .join('');

  return `<div class="route-map route-map-osm" style="position:relative;width:100%;max-width:640px;height:${displayH}px;margin:0 auto;overflow:hidden;">
${tilesHtml}
<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;" viewBox="0 0 ${grid.width} ${grid.height}" preserveAspectRatio="none">
<polyline points="${linePoints}" fill="none" stroke="#1565c0" stroke-width="4"/>
${markers}
</svg>
</div>
<p class="map-attribution">© OpenStreetMap contributors</p>`;
}
