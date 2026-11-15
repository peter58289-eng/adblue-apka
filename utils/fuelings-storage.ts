import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  FUELINGS_STORAGE_KEY,
  Fueling,
  FuelingPlace,
  FuelingsStorage,
  emptyFuelingPlace,
} from '../types/fueling';

function normalizePlace(raw: unknown): FuelingPlace {
  if (!raw || typeof raw !== 'object') return emptyFuelingPlace();
  const p = raw as Record<string, unknown>;
  const place = emptyFuelingPlace();
  place.address = typeof p.address === 'string' ? p.address : '';
  place.country = typeof p.country === 'string' ? p.country : '';
  if (typeof p.latitude === 'number' && Number.isFinite(p.latitude)) place.latitude = p.latitude;
  if (typeof p.longitude === 'number' && Number.isFinite(p.longitude)) place.longitude = p.longitude;
  return place;
}

function normalizeFueling(raw: unknown): Fueling | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  if (typeof f.id !== 'string' || typeof f.date !== 'string') return null;

  return {
    id: f.id,
    date: f.date,
    vehicleRegistration: typeof f.vehicleRegistration === 'string' ? f.vehicleRegistration : '',
    odometerKm:
      typeof f.odometerKm === 'number' && Number.isFinite(f.odometerKm) ? f.odometerKm : null,
    liters: typeof f.liters === 'number' && Number.isFinite(f.liters) ? f.liters : null,
    place: normalizePlace(f.place),
    note: typeof f.note === 'string' ? f.note : '',
    createdAt: typeof f.createdAt === 'string' ? f.createdAt : new Date().toISOString(),
    updatedAt: typeof f.updatedAt === 'string' ? f.updatedAt : new Date().toISOString(),
  };
}

export function emptyFuelingsStorage(): FuelingsStorage {
  return { version: 1, fuelings: [], lastVehicleRegistration: '' };
}

export async function loadFuelingsStorage(): Promise<FuelingsStorage> {
  try {
    const raw = await AsyncStorage.getItem(FUELINGS_STORAGE_KEY);
    if (!raw) return emptyFuelingsStorage();
    const parsed = JSON.parse(raw) as {
      fuelings?: unknown[];
      lastVehicleRegistration?: unknown;
    };
    const fuelings = (parsed.fuelings ?? [])
      .map(normalizeFueling)
      .filter((f): f is Fueling => f != null)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          (b.odometerKm ?? 0) - (a.odometerKm ?? 0) ||
          b.createdAt.localeCompare(a.createdAt),
      );

    let lastVehicleRegistration =
      typeof parsed.lastVehicleRegistration === 'string'
        ? parsed.lastVehicleRegistration.trim()
        : '';
    if (!lastVehicleRegistration) {
      const withReg = fuelings.find((f) => f.vehicleRegistration.trim());
      lastVehicleRegistration = withReg?.vehicleRegistration.trim() ?? '';
    }

    return { version: 1, fuelings, lastVehicleRegistration };
  } catch {
    return emptyFuelingsStorage();
  }
}

export async function saveFuelingsStorage(data: FuelingsStorage): Promise<void> {
  await AsyncStorage.setItem(FUELINGS_STORAGE_KEY, JSON.stringify(data));
}

export function formatDatePL(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function startOfIsoWeek(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function weekRange(isoDate: string): { from: string; to: string; label: string } {
  const from = startOfIsoWeek(isoDate);
  const to = addDaysIso(from, 6);
  return { from, to, label: `${formatDatePL(from)} – ${formatDatePL(to)}` };
}

export function monthRange(isoDate: string): { from: string; to: string; label: string } {
  const [y, m] = isoDate.split('-').map(Number);
  const from = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { from, to, label: `${String(m).padStart(2, '0')}.${y}` };
}

export function sameVehicle(a: string, b: string): boolean {
  return a.trim().toUpperCase() === b.trim().toUpperCase();
}

/** Unikalne numery rejestracyjne z historii tankowań (alfabetycznie). */
export function listVehicleRegistrations(fuelings: Fueling[]): string[] {
  const map = new Map<string, string>();
  for (const f of fuelings) {
    const raw = f.vehicleRegistration.trim();
    if (!raw) continue;
    const key = raw.toUpperCase();
    if (!map.has(key)) map.set(key, raw);
  }
  return [...map.values()].sort((a, b) => a.localeCompare(b, 'pl'));
}

/** Poprzednie tankowanie tej samej ciężarówki (niższy / wcześniejszy przebieg). */
export function findPreviousFueling(
  fuelings: Fueling[],
  current: { id?: string; vehicleRegistration: string; date: string; odometerKm: number | null },
): Fueling | null {
  const reg = current.vehicleRegistration.trim();
  if (!reg || current.odometerKm == null) return null;

  const candidates = fuelings.filter((f) => {
    if (current.id && f.id === current.id) return false;
    if (!sameVehicle(f.vehicleRegistration, reg)) return false;
    if (f.odometerKm == null) return false;
    if (f.odometerKm >= current.odometerKm) return false;
    return true;
  });

  candidates.sort((a, b) => {
    const kmDiff = (b.odometerKm ?? 0) - (a.odometerKm ?? 0);
    if (kmDiff !== 0) return kmDiff;
    return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
  });

  return candidates[0] ?? null;
}

export function lastOdometerForVehicle(
  fuelings: Fueling[],
  vehicleRegistration: string,
  excludeId?: string,
): number | null {
  const reg = vehicleRegistration.trim();
  if (!reg) return null;
  const list = fuelings
    .filter(
      (f) =>
        f.id !== excludeId &&
        sameVehicle(f.vehicleRegistration, reg) &&
        f.odometerKm != null,
    )
    .sort((a, b) => (b.odometerKm ?? 0) - (a.odometerKm ?? 0));
  return list[0]?.odometerKm ?? null;
}

/**
 * Zużycie L/100 km = litry * 100 / przejechane km
 * (przejechane km = aktualny licznik − poprzednie tankowanie tej samej rejestracji).
 */
export function calcConsumptionPer100km(
  liters: number | null,
  odometerKm: number | null,
  previousOdometerKm: number | null,
): { kmDriven: number; lPer100: number } | null {
  if (liters == null || liters <= 0) return null;
  if (odometerKm == null || previousOdometerKm == null) return null;
  const kmDriven = odometerKm - previousOdometerKm;
  if (kmDriven <= 0) return null;
  return {
    kmDriven,
    lPer100: (liters * 100) / kmDriven,
  };
}

export function formatLPer100(value: number): string {
  return `${value.toLocaleString('pl-PL', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  })} L/100 km`;
}

export type FuelingStats = {
  count: number;
  totalLiters: number;
  avgLPer100: number | null;
  totalKm: number | null;
};

export function computeFuelingStats(
  fuelings: Fueling[],
  vehicleRegistration?: string,
  range?: { from?: string; to?: string },
): FuelingStats {
  const reg = vehicleRegistration?.trim();
  const from = range?.from?.trim();
  const to = range?.to?.trim();
  let list = reg
    ? fuelings.filter((f) => sameVehicle(f.vehicleRegistration, reg))
    : fuelings;
  if (from) list = list.filter((f) => f.date >= from);
  if (to) list = list.filter((f) => f.date <= to);

  let totalLiters = 0;
  let litersCount = 0;
  let weightedSum = 0;
  let weightedKm = 0;

  const sorted = [...list].sort(
    (a, b) => (a.odometerKm ?? 0) - (b.odometerKm ?? 0) || a.date.localeCompare(b.date),
  );

  for (let i = 0; i < sorted.length; i++) {
    const f = sorted[i];
    if (f.liters != null && f.liters > 0) {
      totalLiters += f.liters;
      litersCount += 1;
    }
    if (i === 0) continue;
    const prev = sorted[i - 1];
    if (!sameVehicle(prev.vehicleRegistration, f.vehicleRegistration)) continue;
    const cons = calcConsumptionPer100km(f.liters, f.odometerKm, prev.odometerKm);
    if (cons) {
      weightedSum += f.liters! * 100;
      weightedKm += cons.kmDriven;
    }
  }

  return {
    count: list.length,
    totalLiters: litersCount > 0 ? totalLiters : 0,
    avgLPer100: weightedKm > 0 ? weightedSum / weightedKm : null,
    totalKm: weightedKm > 0 ? weightedKm : null,
  };
}
