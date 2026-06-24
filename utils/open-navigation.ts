import * as IntentLauncher from 'expo-intent-launcher';
import * as Location from 'expo-location';
import { Alert, Linking, Platform } from 'react-native';

const TOMTOM_PACKAGES = ['com.tomtom.gplay.navapp', 'com.tomtom.gplay.navapp.gofleet'];

function formatAddressForNav(address: string): string {
  return address.replace(/\n/g, ', ').replace(/\s+/g, ' ').trim();
}

/** Warianty adresu — TomTom i geokoder lepiej trafiają w cel niż przy jednym źle złożonym stringu. */
export function buildAddressNavQueries(address: string): string[] {
  const lines = address
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const queries = new Set<string>();
  const joined = lines.join(', ');

  if (joined.length >= 5) queries.add(joined);
  queries.add(formatAddressForNav(address));

  if (lines.length >= 3) {
    queries.add(lines.slice(1).join(', '));
  }
  if (lines.length >= 2) {
    queries.add(lines.slice(-2).join(', '));
  }

  const plzCityLine = lines.find((l) => /^\d{5}\s+\S/.test(l));
  const streetLine = lines.find(
    (l) =>
      /\d/.test(l) &&
      !/^\d{5}\s/.test(l) &&
      !/^(DE|PL|NL|BE|AT|CZ)[- ]?\d/i.test(l) &&
      l.length > 4,
  );

  if (streetLine && plzCityLine) {
    queries.add(`${streetLine}, ${plzCityLine}`);
    queries.add(`${streetLine}, ${plzCityLine}, Deutschland`);
  }
  if (plzCityLine) {
    queries.add(`${plzCityLine}, Deutschland`);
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
  if (/\b\d{5}\b/.test(address)) return 'de,nl,be,pl,at,cz';
  return 'de,pl,nl,be,at,cz';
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

async function resolveCoordinates(address: string): Promise<{ latitude: number; longitude: number } | null> {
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

function buildTomTomCoordUrls(latitude: number, longitude: number): string[] {
  const dest = `${latitude},${longitude}`;
  return [
    `tomtomgo://x-callback-url/navigate?destination=${dest}`,
    `geo:0,0?q=${dest}`,
    `google.navigation:q=${dest}`,
  ];
}

function buildTomTomAddressUrls(query: string): string[] {
  const encoded = encodeURIComponent(query);
  return [`geo:0,0?q=${encoded}`, `google.navigation:q=${encoded}`];
}

async function tryStartAndroidIntent(data: string, packageName?: string): Promise<boolean> {
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data,
      ...(packageName ? { packageName } : {}),
    });
    return true;
  } catch {
    return false;
  }
}

async function tryOpenUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** TomTom sam wyszukuje adres — dokładniej niż nasze współrzędne z geokodera. */
async function openTomTomAndroidWithAddress(address: string): Promise<boolean> {
  const queries = buildAddressNavQueries(address);

  for (const pkg of TOMTOM_PACKAGES) {
    for (const query of queries) {
      for (const url of buildTomTomAddressUrls(query)) {
        if (await tryStartAndroidIntent(url, pkg)) {
          return true;
        }
      }
    }
  }

  return false;
}

async function openTomTomAndroidWithCoords(latitude: number, longitude: number): Promise<boolean> {
  const urls = buildTomTomCoordUrls(latitude, longitude);

  for (const pkg of TOMTOM_PACKAGES) {
    for (const url of urls) {
      if (await tryStartAndroidIntent(url, pkg)) {
        return true;
      }
    }
  }

  for (const url of urls) {
    if (await tryOpenUrl(url)) {
      return true;
    }
  }

  return false;
}

async function openTomTomIos(latitude: number, longitude: number): Promise<boolean> {
  const url = `tomtomgo://x-callback-url/navigate?destination=${latitude},${longitude}`;
  try {
    const canOpen = await Linking.canOpenURL(url);
    if (!canOpen) return false;
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function openTomTomNavigation(address: string): Promise<void> {
  const query = formatAddressForNav(address);
  if (!query) return;

  if (Platform.OS === 'android') {
    if (await openTomTomAndroidWithAddress(address)) {
      return;
    }
  }

  const coords = await resolveCoordinates(address);
  if (!coords) {
    Alert.alert(
      'TomTom',
      'Nie udało się znaleźć lokalizacji dla tego adresu. Sprawdź adres lub użyj Google Maps.',
    );
    return;
  }

  const opened =
    Platform.OS === 'android'
      ? await openTomTomAndroidWithCoords(coords.latitude, coords.longitude)
      : await openTomTomIos(coords.latitude, coords.longitude);

  if (!opened) {
    Alert.alert(
      'TomTom',
      'Nie udało się uruchomić TomTom GO. Ustaw TomTom jako domyślną aplikację nawigacji w ustawieniach Androida albo użyj Google Maps.',
    );
  }
}
