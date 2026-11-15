import * as Location from 'expo-location';
import { Linking } from 'react-native';

export function formatAddressForNav(address: string): string {
  return address.replace(/\n/g, ', ').replace(/\s+/g, ' ').trim();
}

/**
 * Format jak w Google Maps: kropka w ułamku, przecinek między lat i lng.
 * Np. "51.107885, 17.038538"
 */
export function formatGoogleMapsCoords(latitude: number, longitude: number): string {
  const lat = latitude.toFixed(6);
  const lng = longitude.toFixed(6);
  return `${lat}, ${lng}`;
}

export function hasValidCoords(
  latitude?: number | null,
  longitude?: number | null,
): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
  );
}

/** Warianty adresu — geokoder lepiej trafia w cel niż przy jednym źle złożonym stringu. */
export function buildAddressNavQueries(address: string): string[] {
  const lines = address
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const queries = new Set<string>();
  const joined = lines.join(', ');
  const isNetherlands = /nederland|shell nederland|\bNL[- ]?\d/i.test(address);
  const countrySuffix = isNetherlands ? 'Nederland' : 'Deutschland';

  if (joined.length >= 5) queries.add(joined);
  queries.add(formatAddressForNav(address));

  const withoutSiteCode = address
    .replace(/\bSite Code\s*\d+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutSiteCode.length >= 5) {
    queries.add(formatAddressForNav(withoutSiteCode));
  }

  if (lines.length >= 3) {
    queries.add(lines.slice(1).join(', '));
  }
  if (lines.length >= 2) {
    queries.add(lines.slice(-2).join(', '));
  }

  const plzCityLine = lines.find((l) => /^\d{5}\s+\S/.test(l));
  const dutchPostcodeLine = lines.find((l) => /^\d{4}\s*[A-Z]{2}\s+\S/i.test(l));
  const streetLine = lines.find(
    (l) =>
      /\d/.test(l) &&
      !/^\d{5}\s/.test(l) &&
      !/^\d{4}\s*[A-Z]{2}\s/.test(l) &&
      !/^(DE|PL|NL|BE|AT|CZ)[- ]?\d/i.test(l) &&
      l.length > 4,
  );

  if (streetLine && plzCityLine) {
    queries.add(`${streetLine}, ${plzCityLine}`);
    queries.add(`${streetLine}, ${plzCityLine}, ${countrySuffix}`);
  }
  if (plzCityLine) {
    queries.add(`${plzCityLine}, ${countrySuffix}`);
  }
  if (dutchPostcodeLine) {
    queries.add(`${dutchPostcodeLine}, Nederland`);
    if (streetLine) queries.add(`${streetLine}, ${dutchPostcodeLine}, Nederland`);
  }

  const shellCity = address.match(/\bShell\s+(?:STD\s+|Station\s+)?([A-Za-zäöüÄÖÜß\-]+)/i);
  if (shellCity?.[1]) {
    const city = shellCity[1].trim();
    if (city.length >= 3) {
      queries.add(`Shell ${city}, ${countrySuffix}`);
      queries.add(`${city}, ${countrySuffix}`);
    }
  }

  const polishZip = lines.find((l) => /\b\d{2}-\d{3}\b/.test(l));
  if (polishZip) {
    queries.add(`${polishZip}, Polska`);
    if (streetLine) queries.add(`${streetLine}, ${polishZip}, Polska`);
  }

  return [...queries].filter((q) => q.length >= 5);
}

function inferCountryCodes(address: string): string {
  if (/\b\d{2}-\d{3}\b/.test(address)) return 'pl';
  if (/nederland|shell nederland|\b\d{4}\s*[A-Z]{2}\b/i.test(address)) return 'nl,de,be';
  if (/\b\d{5}\b/.test(address)) return 'de,nl,be,pl,at,cz';
  return 'de,nl,be,pl,at,cz';
}

export function openGoogleMaps(address: string): void {
  const query = encodeURIComponent(formatAddressForNav(address));
  void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
}

async function geocodeWithExpo(address: string): Promise<{ latitude: number; longitude: number } | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    return null;
  }

  const results = await Location.geocodeAsync(address);
  if (!results.length) return null;

  return { latitude: results[0].latitude, longitude: results[0].longitude };
}

type NominatimHit = {
  lat: string;
  lon: string;
  importance?: number;
  class?: string;
  type?: string;
};

async function geocodeWithNominatim(
  address: string,
): Promise<{ latitude: number; longitude: number } | null> {
  const params = new URLSearchParams({
    q: address,
    format: 'json',
    limit: '5',
    addressdetails: '1',
    countrycodes: inferCountryCodes(address),
  });

  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'adblue-apka/1.0 (truck navigation)',
    },
  });

  if (!response.ok) return null;

  const data = (await response.json()) as NominatimHit[];
  if (!data.length) return null;

  const ranked = [...data].sort((a, b) => {
    const score = (hit: NominatimHit) => {
      let s = hit.importance ?? 0;
      if (hit.class === 'building' || hit.type === 'house') s += 2;
      if (hit.type === 'industrial' || hit.type === 'commercial') s += 1;
      return s;
    };
    return score(b) - score(a);
  });

  return {
    latitude: parseFloat(ranked[0].lat),
    longitude: parseFloat(ranked[0].lon),
  };
}

export async function resolveCoordinates(address: string): Promise<{ latitude: number; longitude: number } | null> {
  const queries = buildAddressNavQueries(address);

  for (const query of queries) {
    try {
      const fromExpo = await geocodeWithExpo(query);
      if (fromExpo) return fromExpo;
    } catch {
      // next query
    }
  }

  for (const query of queries) {
    try {
      const fromNominatim = await geocodeWithNominatim(query);
      if (fromNominatim) return fromNominatim;
    } catch {
      // next query
    }
  }

  return null;
}
