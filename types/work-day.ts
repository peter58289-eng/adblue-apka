import { TourAttachment } from './tour';

export const WORK_DAYS_STORAGE_KEY = 'adblue-work-days-v1';

export type WorkDayPlace = {
  address: string;
  country: string;
  latitude?: number;
  longitude?: number;
};

/**
 * Dzień pracy — szablon kierowcy:
 * Data · Pauza · Miejsce start · Start · Miejsce koniec · Koniec · Jazda · Praca · Notatki
 */
export type WorkDay = {
  id: string;
  /** Data YYYY-MM-DD */
  date: string;
  vehicleRegistration: string;
  trailerRegistration: string;
  /** Pauza dobowa (przed rozpoczęciem), np. 11.00 */
  dailyPause: string;
  /** Godzina rozpoczęcia, np. 7.50 */
  startTime: string;
  startOdometerKm: string;
  startPlace: WorkDayPlace;
  /** Godzina zakończenia, np. 16.30 */
  endTime: string;
  endOdometerKm: string;
  endPlace: WorkDayPlace;
  /** @deprecated migracja → workTime1 */
  workSum: string;
  /** Czas pracy, np. 5.25 */
  workTime1: string;
  /** @deprecated nieużywane — zachowane dla kompatybilności storage */
  workTime2: string;
  /** Czas jazdy danego dnia → suma 2-tyg. */
  dailyDriving: string;
  note?: string;
  photos?: TourAttachment[];
  createdAt: string;
  updatedAt: string;
};

export type WorkDaysStorage = {
  version: 3;
  days: WorkDay[];
  lastVehicleRegistration: string;
  lastTrailerRegistration: string;
};

export function emptyPlace(): WorkDayPlace {
  return { address: '', country: '' };
}

export function createEmptyWorkDay(
  date: string,
  vehicleRegistration = '',
  trailerRegistration = '',
): WorkDay {
  const now = new Date().toISOString();
  return {
    id: `wd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date,
    vehicleRegistration,
    trailerRegistration,
    dailyPause: '',
    startTime: '',
    startOdometerKm: '',
    startPlace: emptyPlace(),
    endTime: '',
    endOdometerKm: '',
    endPlace: emptyPlace(),
    workSum: '',
    workTime1: '',
    workTime2: '',
    dailyDriving: '',
    note: '',
    photos: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Czy dzień ma adnotację pracy (do kolorowania kalendarza). */
export function isWorkDayOccupied(day: WorkDay): boolean {
  return Boolean(
    day.startTime.trim() ||
      day.endTime.trim() ||
      day.startOdometerKm.trim() ||
      day.endOdometerKm.trim() ||
      day.workTime1.trim() ||
      day.workTime2.trim() ||
      day.workSum.trim() ||
      day.dailyDriving.trim() ||
      day.dailyPause.trim() ||
      day.startPlace.address.trim() ||
      day.endPlace.address.trim() ||
      (day.note || '').trim() ||
      (day.photos?.length ?? 0) > 0,
  );
}

/** Tylko notatka / media — bez wpisów czasu pracy (inny kolor w kalendarzu). */
export function isWorkDayNoteOnly(day: WorkDay): boolean {
  const hasWorkFields = Boolean(
    day.startTime.trim() ||
      day.endTime.trim() ||
      day.startOdometerKm.trim() ||
      day.endOdometerKm.trim() ||
      day.workTime1.trim() ||
      day.workTime2.trim() ||
      day.workSum.trim() ||
      day.dailyDriving.trim() ||
      day.dailyPause.trim() ||
      day.startPlace.address.trim() ||
      day.endPlace.address.trim(),
  );
  const hasNoteOrMedia = Boolean((day.note || '').trim() || (day.photos?.length ?? 0) > 0);
  return hasNoteOrMedia && !hasWorkFields;
}
