import AsyncStorage from '@react-native-async-storage/async-storage';

import { TourAttachment } from '../types/tour';
import {
  WORK_DAYS_STORAGE_KEY,
  WorkDay,
  WorkDayPlace,
  WorkDaysStorage,
  createEmptyWorkDay,
  emptyPlace,
  isWorkDayOccupied,
} from '../types/work-day';

function normalizePlace(raw: unknown): WorkDayPlace {
  if (!raw || typeof raw !== 'object') return emptyPlace();
  const p = raw as Record<string, unknown>;
  const place = emptyPlace();
  place.address = typeof p.address === 'string' ? p.address : '';
  place.country = typeof p.country === 'string' ? p.country : '';
  if (typeof p.latitude === 'number' && Number.isFinite(p.latitude)) place.latitude = p.latitude;
  if (typeof p.longitude === 'number' && Number.isFinite(p.longitude)) place.longitude = p.longitude;
  return place;
}

function normalizePhotos(raw: unknown): TourAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is TourAttachment => {
      if (!p || typeof p !== 'object') return false;
      const a = p as Record<string, unknown>;
      return typeof a.id === 'string' && typeof a.uri === 'string';
    })
    .map((p) => ({
      id: p.id,
      uri: p.uri,
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      kind: p.kind === 'video' ? 'video' : p.kind === 'pdf' ? 'pdf' : 'image',
      name: typeof p.name === 'string' ? p.name : undefined,
    }));
}

function normalizeDay(raw: unknown): WorkDay | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== 'string' || typeof d.date !== 'string') return null;

  // Migracja ze starego modelu
  const dailyPause =
    typeof d.dailyPause === 'string'
      ? d.dailyPause
      : typeof d.pauseBeforeStart === 'string'
        ? d.pauseBeforeStart
        : '';
  const dailyDriving =
    typeof d.dailyDriving === 'string'
      ? d.dailyDriving
      : typeof d.totalDrivingTime === 'string'
        ? d.totalDrivingTime
        : '';
  const workSum = typeof d.workSum === 'string' ? d.workSum : '';
  const workTime1 =
    typeof d.workTime1 === 'string' && d.workTime1.trim()
      ? d.workTime1
      : workSum;
  const workTime2 = typeof d.workTime2 === 'string' ? d.workTime2 : '';

  return {
    id: d.id,
    date: d.date,
    vehicleRegistration: typeof d.vehicleRegistration === 'string' ? d.vehicleRegistration : '',
    trailerRegistration: typeof d.trailerRegistration === 'string' ? d.trailerRegistration : '',
    dailyPause,
    startTime: typeof d.startTime === 'string' ? d.startTime : '',
    startOdometerKm: typeof d.startOdometerKm === 'string' ? d.startOdometerKm : '',
    startPlace: normalizePlace(d.startPlace),
    endTime: typeof d.endTime === 'string' ? d.endTime : '',
    endOdometerKm: typeof d.endOdometerKm === 'string' ? d.endOdometerKm : '',
    endPlace: normalizePlace(d.endPlace),
    workSum,
    workTime1,
    workTime2,
    dailyDriving,
    note: typeof d.note === 'string' ? d.note : '',
    photos: normalizePhotos(d.photos),
    createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
  };
}

export function emptyWorkDaysStorage(): WorkDaysStorage {
  return {
    version: 3,
    days: [],
    lastVehicleRegistration: '',
    lastTrailerRegistration: '',
  };
}

export async function loadWorkDaysStorage(): Promise<WorkDaysStorage> {
  try {
    const raw = await AsyncStorage.getItem(WORK_DAYS_STORAGE_KEY);
    if (!raw) return emptyWorkDaysStorage();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const days = (Array.isArray(parsed.days) ? parsed.days : [])
      .map(normalizeDay)
      .filter((d): d is WorkDay => d != null)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

    let lastVehicleRegistration =
      typeof parsed.lastVehicleRegistration === 'string'
        ? parsed.lastVehicleRegistration.trim()
        : '';
    let lastTrailerRegistration =
      typeof parsed.lastTrailerRegistration === 'string'
        ? parsed.lastTrailerRegistration.trim()
        : '';

    if (!lastVehicleRegistration) {
      lastVehicleRegistration =
        days.find((d) => d.vehicleRegistration.trim())?.vehicleRegistration.trim() ?? '';
    }
    if (!lastTrailerRegistration) {
      lastTrailerRegistration =
        days.find((d) => d.trailerRegistration.trim())?.trailerRegistration.trim() ?? '';
    }

    return {
      version: 3,
      days,
      lastVehicleRegistration,
      lastTrailerRegistration,
    };
  } catch {
    return emptyWorkDaysStorage();
  }
}

export async function saveWorkDaysStorage(data: WorkDaysStorage): Promise<void> {
  await AsyncStorage.setItem(WORK_DAYS_STORAGE_KEY, JSON.stringify(data));
}

/** Parsuje czas do minut.
 *  - „13,25” (przecinek) → godziny dziesiętne
 *  - „8.30” / „8:30” → 8 h 30 min
 *  - „8.5” / „8” → godziny dziesiętne
 */
export function parseDurationToMinutes(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (trimmed.includes(',')) {
    const decimal = Number(trimmed.replace(',', '.'));
    if (Number.isFinite(decimal) && decimal >= 0) {
      return Math.round(decimal * 60);
    }
    return null;
  }

  const hm = trimmed.match(/^(\d{1,3})[.:]([0-5]\d)$/);
  if (hm) {
    return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10);
  }

  const decimal = Number(trimmed.replace(',', '.'));
  if (Number.isFinite(decimal) && decimal >= 0) {
    return Math.round(decimal * 60);
  }

  return null;
}

/** Normalizuje godzinę zegarową do formatu HH.MM (dwukropek → kropka). */
export function normalizeClockTime(value: string): string {
  return value.trim().replace(':', '.');
}

export function formatMinutesAsDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}.${m.toString().padStart(2, '0')}`;
}

/** Format dziesiętny godzin (jak w zeszycie: 13,25). */
export function formatMinutesAsDecimalHours(totalMinutes: number): string {
  const hours = Math.max(0, totalMinutes) / 60;
  return hours.toLocaleString('pl-PL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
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

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Poniedziałek tygodnia (tydzień UE / 561/2006: pon–niedz). */
export function startOfIsoWeek(isoDate: string): string {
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

/**
 * Dwa kolejne tygodnie kalendarzowe (pon–niedz) wg rozporządzenia 561/2006:
 * bieżący tydzień daty + poprzedni tydzień. Limit: 90 h.
 */
export function biweeklyRange(isoDate: string): { from: string; to: string; label: string } {
  const thisWeek = startOfIsoWeek(isoDate);
  const from = addDaysIso(thisWeek, -7);
  const to = addDaysIso(thisWeek, 6);
  return { from, to, label: `${formatDatePL(from)} – ${formatDatePL(to)}` };
}

export const BIWEEKLY_DRIVING_LIMIT_MINUTES = 90 * 60;

export function sumDrivingMinutesInRange(
  days: WorkDay[],
  fromDateInclusive: string,
  toDateInclusive: string,
): number {
  let total = 0;
  for (const day of days) {
    if (day.date < fromDateInclusive || day.date > toDateInclusive) continue;
    const mins = parseDurationToMinutes(day.dailyDriving);
    if (mins != null) total += mins;
  }
  return total;
}

export function biweeklyDrivingMinutes(days: WorkDay[], dateRef: string): number {
  const range = biweeklyRange(dateRef);
  return sumDrivingMinutesInRange(days, range.from, range.to);
}

/**
 * Suma jazdy w okresie 2 tyg. (poprzedni + bieżący tydzień pon–niedz)
 * od początku bloku do wskazanego dnia włącznie — narastająco (kolumna II w PDF).
 */
export function biweeklyDrivingMinutesThroughDate(
  days: WorkDay[],
  dateRef: string,
): number {
  const range = biweeklyRange(dateRef);
  return sumDrivingMinutesInRange(days, range.from, dateRef);
}

export type WorkPeriodStats = {
  from: string;
  to: string;
  label: string;
  daysCount: number;
  drivingMinutes: number;
  workSumMinutes: number;
  pauseMinutes: number;
  days: WorkDay[];
};

export function buildPeriodStats(
  allDays: WorkDay[],
  from: string,
  to: string,
  label: string,
): WorkPeriodStats {
  const days = allDays
    .filter((d) => d.date >= from && d.date <= to)
    .filter((d) => (from === to ? true : isWorkDayOccupied(d)))
    .sort((a, b) => a.date.localeCompare(b.date));

  let drivingMinutes = 0;
  let workSumMinutes = 0;
  let pauseMinutes = 0;

  for (const day of days) {
    const drive = parseDurationToMinutes(day.dailyDriving);
    if (drive != null) drivingMinutes += drive;
    const w1 = parseDurationToMinutes(day.workTime1 || day.workSum);
    if (w1 != null) workSumMinutes += w1;
    const pause = parseDurationToMinutes(day.dailyPause);
    if (pause != null) pauseMinutes += pause;
  }

  return {
    from,
    to,
    label,
    daysCount: days.filter(isWorkDayOccupied).length,
    drivingMinutes,
    workSumMinutes,
    pauseMinutes,
    days,
  };
}

export function weeklyStats(days: WorkDay[], dateRef: string): WorkPeriodStats {
  const range = weekRange(dateRef);
  return buildPeriodStats(days, range.from, range.to, range.label);
}

export function monthlyStats(days: WorkDay[], dateRef: string): WorkPeriodStats {
  const range = monthRange(dateRef);
  return buildPeriodStats(days, range.from, range.to, range.label);
}

export function biweeklyStats(days: WorkDay[], dateRef: string): WorkPeriodStats {
  const range = biweeklyRange(dateRef);
  return buildPeriodStats(days, range.from, range.to, range.label);
}

export function customPeriodStats(
  days: WorkDay[],
  from: string,
  to: string,
): WorkPeriodStats {
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  return buildPeriodStats(days, a, b, `${formatDatePL(a)} – ${formatDatePL(b)}`);
}

export function dayStats(days: WorkDay[], isoDate: string): WorkPeriodStats {
  return buildPeriodStats(days, isoDate, isoDate, formatDatePL(isoDate));
}

export function getDayByDate(days: WorkDay[], isoDate: string): WorkDay | null {
  return days.find((d) => d.date === isoDate) ?? null;
}

export function parseKm(value: string): number | null {
  const cleaned = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Dystans dnia ze stanu licznika (koniec − start). */
export function dayDistanceKm(day: WorkDay): number | null {
  const start = parseKm(day.startOdometerKm);
  const end = parseKm(day.endOdometerKm);
  if (start == null || end == null || end < start) return null;
  return Math.round((end - start) * 10) / 10;
}

export type WorkStatsDayRow = {
  date: string;
  kind: 'work' | 'free';
  workTime1Minutes: number;
  workTime2Minutes: number;
  drivingMinutes: number;
  km: number | null;
  startTime: string;
  endTime: string;
};

export type WorkDetailedStats = {
  from: string;
  to: string;
  label: string;
  workDaysCount: number;
  freeDaysCount: number;
  workTime1Minutes: number;
  workTime2Minutes: number;
  drivingMinutes: number;
  totalKm: number;
  kmDaysCount: number;
  rows: WorkStatsDayRow[];
};

/** Statystyki zakresu z każdym dniem kalendarzowym (praca lub wolne). */
export function buildDetailedWorkStats(
  days: WorkDay[],
  from: string,
  to: string,
): WorkDetailedStats {
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  const byDate = new Map<string, WorkDay>();
  for (const d of days) {
    if (d.date >= a && d.date <= b && isWorkDayOccupied(d)) {
      byDate.set(d.date, d);
    }
  }

  const rows: WorkStatsDayRow[] = [];
  let cursor = a;
  while (cursor <= b) {
    const day = byDate.get(cursor);
    if (day) {
      rows.push({
        date: cursor,
        kind: 'work',
        workTime1Minutes: parseDurationToMinutes(day.workTime1 || day.workSum) ?? 0,
        workTime2Minutes: parseDurationToMinutes(day.workTime2) ?? 0,
        drivingMinutes: parseDurationToMinutes(day.dailyDriving) ?? 0,
        km: dayDistanceKm(day),
        startTime: day.startTime,
        endTime: day.endTime,
      });
    } else {
      rows.push({
        date: cursor,
        kind: 'free',
        workTime1Minutes: 0,
        workTime2Minutes: 0,
        drivingMinutes: 0,
        km: null,
        startTime: '',
        endTime: '',
      });
    }
    cursor = addDaysIso(cursor, 1);
  }

  let workTime1Minutes = 0;
  let workTime2Minutes = 0;
  let drivingMinutes = 0;
  let totalKm = 0;
  let kmDaysCount = 0;
  let workDaysCount = 0;
  let freeDaysCount = 0;

  for (const row of rows) {
    if (row.kind === 'free') {
      freeDaysCount += 1;
      continue;
    }
    workDaysCount += 1;
    workTime1Minutes += row.workTime1Minutes;
    workTime2Minutes += row.workTime2Minutes;
    drivingMinutes += row.drivingMinutes;
    if (row.km != null) {
      totalKm += row.km;
      kmDaysCount += 1;
    }
  }

  return {
    from: a,
    to: b,
    label: `${formatDatePL(a)} – ${formatDatePL(b)}`,
    workDaysCount,
    freeDaysCount,
    workTime1Minutes,
    workTime2Minutes,
    drivingMinutes,
    totalKm: Math.round(totalKm * 10) / 10,
    kmDaysCount,
    rows,
  };
}

export { createEmptyWorkDay, isWorkDayOccupied };