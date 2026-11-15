export const MAX_UNLOADINGS_PER_TOUR = 30;
export const STORAGE_KEY = 'adblue-tours-v2';
export const DEFAULT_VEHICLE_REG_PREFIX = 'HEI DA ';

export type TourStatus = 'active' | 'prepared' | 'completed';
export type UnloadingStatus = 'pending' | 'en_route' | 'completed';

export type TourAttachment = {
  id: string;
  uri: string;
  createdAt: string;
  kind?: 'image' | 'video' | 'pdf';
  name?: string;
};

export type LoadingInfo = {
  id: string;
  loadingNumber: string;
  dateTime: string;
  /** Krótka nazwa miejsca (np. Neuss). */
  location: string;
  /** Pełny adres do mapy / nawigacji (opcjonalnie). */
  address?: string;
  latitude?: number;
  longitude?: number;
  liters: number;
  note?: string;
  photos?: TourAttachment[];
};

export type UnloadingOrder = {
  id: string;
  sortOrder: number;
  address: string;
  /** Współrzędne z geokodowania (do kopiowania / map). */
  latitude?: number;
  longitude?: number;
  plannedLiters: number;
  actualLiters: number;
  status: UnloadingStatus;
  scannedAt?: string;
  arrivedAt?: string;
  completedAt?: string;
  note?: string;
  photos?: TourAttachment[];
};

export type Tour = {
  id: string;
  label: string;
  tourNumber: number;
  status: TourStatus;
  startedAt: string;
  completedAt?: string;
  carryOverLiters: number;
  /** Ręczna korekta ilości w zbiorniku (gdy różni się od sumy załadunków). */
  tankLitersOverride?: number;
  tractorRegistration?: string;
  trailerRegistration?: string;
  loadings: LoadingInfo[];
  unloadings: UnloadingOrder[];
};

export type AppStorage = {
  version: 2;
  activeTourId: string | null;
  tours: Tour[];
};

export function formatDatePL(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}.${m}.${y}`;
}

export function formatTimePL(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

export function formatDateTimePL(iso: string): string {
  return `${formatDatePL(iso)} ${formatTimePL(iso)}`;
}

export function tourStatusLabel(status: TourStatus): string {
  switch (status) {
    case 'active':
      return 'W trasie';
    case 'prepared':
      return 'Przygotowana';
    case 'completed':
      return 'Zakończona';
  }
}

export function unloadingStatusLabel(status: UnloadingStatus): string {
  switch (status) {
    case 'pending':
      return 'Oczekujący rozładunek';
    case 'en_route':
      return 'Przyjazd';
    case 'completed':
      return 'Rozładowany';
  }
}

export function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}
