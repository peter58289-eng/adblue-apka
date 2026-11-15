import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  AppStorage,
  newId,
  STORAGE_KEY,
  Tour,
  UnloadingOrder,
} from '../types/tour';
import { buildTourLabel, normalizeTour } from './tour-calc';
import { DEFAULT_VEHICLE_REG_PREFIX } from '../types/tour';

const LEGACY_PREFIX = 'adblue-delivery-';

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function legacyToTour(raw: Record<string, unknown>, dateKey: string): Tour | null {
  const unloadings = ((raw.unloadings as UnloadingOrder[]) ?? []).map((o, i) => ({
    ...o,
    sortOrder: o.sortOrder ?? i,
    status:
      o.status ??
      (o.actualLiters > 0 ? 'completed' : o.arrivedAt ? 'en_route' : 'pending'),
    completedAt: o.completedAt ?? (o as { actualRecordedAt?: string }).actualRecordedAt,
  }));

  let loadings = raw.loadings as Tour['loadings'] | undefined;
  if (!loadings?.length && raw.loading) {
    const legacy = raw.loading as { dateTime: string; location: string; liters: number };
    loadings = [
      {
        id: newId(),
        loadingNumber: '',
        dateTime: legacy.dateTime,
        location: legacy.location,
        liters: legacy.liters,
      },
    ];
  }

  if (!loadings?.length && unloadings.length === 0) return null;

  const startedAt = loadings?.[0]?.dateTime ?? new Date().toISOString();
  return normalizeTour({
    id: newId(),
    label: 'Tura #1',
    tourNumber: 1,
    status: 'active',
    startedAt,
    carryOverLiters: 0,
    tractorRegistration: DEFAULT_VEHICLE_REG_PREFIX,
    trailerRegistration: DEFAULT_VEHICLE_REG_PREFIX,
    loadings: loadings ?? [],
    unloadings,
  }, []);
}

export async function loadAppStorage(): Promise<AppStorage> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw) as AppStorage;
      const tours = (data.tours ?? []).map((t, _i, arr) => normalizeTour(t, arr));
      return {
        version: 2,
        activeTourId: data.activeTourId,
        tours,
      };
    }
  } catch {
    // ignore
  }

  const dateKey = getTodayKey();
  try {
    const legacyRaw = await AsyncStorage.getItem(`${LEGACY_PREFIX}${dateKey}`);
    if (legacyRaw) {
      const tour = legacyToTour(JSON.parse(legacyRaw) as Record<string, unknown>, dateKey);
      if (tour) {
        return { version: 2, activeTourId: tour.id, tours: [tour] };
      }
    }
  } catch {
    // ignore
  }

  return { version: 2, activeTourId: null, tours: [] };
}

export async function saveAppStorage(data: AppStorage): Promise<void> {
  const json = JSON.stringify(data);
  if (json == null) {
    throw new Error('Nie udało się zapisać danych tury.');
  }
  await AsyncStorage.setItem(STORAGE_KEY, json);
}

export function createNewTour(
  carryOverLiters: number,
  existingTours: Tour[],
  status: Tour['status'] = 'active',
): Tour {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const toursToday = existingTours.filter((t) => t.startedAt.slice(0, 10) === today).length;
  const tourNumber = toursToday + 1;
  return {
    id: newId(),
    label: buildTourLabel(tourNumber),
    tourNumber,
    status,
    startedAt: now,
    carryOverLiters,
    tractorRegistration: DEFAULT_VEHICLE_REG_PREFIX,
    trailerRegistration: DEFAULT_VEHICLE_REG_PREFIX,
    loadings: [],
    unloadings: [],
  };
}
