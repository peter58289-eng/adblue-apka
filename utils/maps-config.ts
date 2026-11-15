import Constants from 'expo-constants';
import { Platform } from 'react-native';

const PLACEHOLDER_KEYS = new Set(['YOUR_GOOGLE_MAPS_API_KEY']);

function normalizeKey(raw: unknown): string | null {
  const key = (typeof raw === 'string' ? raw : '').trim();
  if (!key || PLACEHOLDER_KEYS.has(key)) return null;
  return key;
}

/** Wszystkie skonfigurowane klucze Google Maps (kolejność: extra → android → env). */
export function getGoogleMapsApiKeys(): string[] {
  const candidates = [
    Constants.expoConfig?.extra?.googleMapsApiKey,
    Constants.expoConfig?.android?.config?.googleMaps?.apiKey,
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
  ];
  const keys: string[] = [];
  for (const raw of candidates) {
    const key = normalizeKey(raw);
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

export function getGoogleMapsApiKey(): string | null {
  return getGoogleMapsApiKeys()[0] ?? null;
}

export function canUseGoogleMapsOnAndroid(): boolean {
  if (Platform.OS !== 'android') return true;
  if (getGoogleMapsApiKey()) return true;

  // W APK z EAS klucz trafia do AndroidManifest, ale expo-constants często
  // nie udostępnia android.config.googleMaps.apiKey w runtime JS.
  return (
    Constants.executionEnvironment === 'standalone' || Constants.executionEnvironment === 'bare'
  );
}
