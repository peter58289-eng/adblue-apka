export const FUELINGS_STORAGE_KEY = 'adblue-fuelings-v1';

export type FuelingPlace = {
  address: string;
  country: string;
  latitude?: number;
  longitude?: number;
};

export type Fueling = {
  id: string;
  /** Data tankowania YYYY-MM-DD */
  date: string;
  vehicleRegistration: string;
  /** Licznik km przy tankowaniu */
  odometerKm: number | null;
  /** Litry zatankowane */
  liters: number | null;
  place: FuelingPlace;
  note?: string;
  createdAt: string;
  updatedAt: string;
};

export type FuelingsStorage = {
  version: 1;
  fuelings: Fueling[];
  lastVehicleRegistration: string;
};

export function emptyFuelingPlace(): FuelingPlace {
  return { address: '', country: '' };
}

export function createEmptyFueling(
  date: string,
  vehicleRegistration = '',
  suggestedOdometerKm: number | null = null,
): Fueling {
  const now = new Date().toISOString();
  return {
    id: `fuel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date,
    vehicleRegistration,
    odometerKm: suggestedOdometerKm,
    liters: null,
    place: emptyFuelingPlace(),
    note: '',
    createdAt: now,
    updatedAt: now,
  };
}
