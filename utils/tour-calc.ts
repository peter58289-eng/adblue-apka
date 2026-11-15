import { LoadingInfo, Tour, UnloadingOrder } from '../types/tour';
import { normalizeAttachments } from './tour-media';

export function calcTotalLoaded(loadings: LoadingInfo[]): number {
  return loadings.reduce((sum, l) => sum + l.liters, 0);
}

export function calcTotalUnloaded(unloadings: UnloadingOrder[]): number {
  return unloadings.reduce((sum, o) => sum + (o.actualLiters || 0), 0);
}

export function calcTotalPlannedUnloadings(unloadings: UnloadingOrder[]): number {
  return unloadings.reduce((sum, o) => sum + (o.plannedLiters || 0), 0);
}

export function isUnloadingPending(order: UnloadingOrder): boolean {
  return order.status !== 'completed' && !(order.actualLiters > 0);
}

/** Suma planowanych litrów na rozładunkach jeszcze niezrealizowanych. */
export function calcRemainingPlannedUnloadings(unloadings: UnloadingOrder[]): number {
  return unloadings
    .filter(isUnloadingPending)
    .reduce((sum, o) => sum + (o.plannedLiters || 0), 0);
}

/** Zostało w zbiorniku minus plan na pozostałe rozładunki (dodatnie = nadwyżka, ujemne = brakuje). */
export function calcTankPlanDifference(tour: Tour): number {
  return calcRemaining(tour) - calcRemainingPlannedUnloadings(tour.unloadings);
}

export function getPrimaryLoading(tour: Tour): LoadingInfo | null {
  if (tour.loadings.length === 0) return null;
  return [...tour.loadings].sort((a, b) => a.dateTime.localeCompare(b.dateTime))[0];
}

export function isPrimaryLoadingSlot(tour: Tour, editingId: string | null): boolean {
  if (tour.loadings.length === 0) return true;
  if (!editingId) return false;
  return getPrimaryLoading(tour)?.id === editingId;
}

export function calcTotalAvailableRaw(tour: Tour): number {
  return tour.carryOverLiters + calcTotalLoaded(tour.loadings);
}

export function calcTotalAvailable(tour: Tour): number {
  if (tour.tankLitersOverride != null && tour.tankLitersOverride >= 0) {
    return tour.tankLitersOverride;
  }
  return calcTotalAvailableRaw(tour);
}

export function hasTankLitersOverride(tour: Tour): boolean {
  return tour.tankLitersOverride != null && tour.tankLitersOverride >= 0;
}

export function calcRemaining(tour: Tour): number {
  return calcTotalAvailable(tour) - calcTotalUnloaded(tour.unloadings);
}

export function getSortedUnloadings(tour: Tour): UnloadingOrder[] {
  return [...tour.unloadings].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getLastCompletedTour(tours: Tour[]): Tour | null {
  const completed = tours
    .filter((t) => t.status === 'completed')
    .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));
  return completed[0] ?? null;
}

export function buildTourLabel(tourNumber: number): string {
  return `Tura #${tourNumber}`;
}

export function inferTourNumber(tour: Tour, allTours: Tour[]): number {
  if (tour.tourNumber && tour.tourNumber > 0) return tour.tourNumber;
  const fromLabel = tour.label.match(/#(\d+)/);
  if (fromLabel) return parseInt(fromLabel[1], 10);
  const day = tour.startedAt.slice(0, 10);
  const sameDay = allTours.filter((t) => t.startedAt.slice(0, 10) === day);
  const idx = sameDay.findIndex((t) => t.id === tour.id);
  return idx >= 0 ? idx + 1 : sameDay.length + 1;
}

export function normalizeUnloading(order: UnloadingOrder): UnloadingOrder {
  let status = order.status;
  if (!status) {
    if (order.actualLiters > 0) status = 'completed';
    else if (order.arrivedAt) status = 'en_route';
    else status = 'pending';
  }
  const latitude =
    typeof order.latitude === 'number' && Number.isFinite(order.latitude)
      ? order.latitude
      : undefined;
  const longitude =
    typeof order.longitude === 'number' && Number.isFinite(order.longitude)
      ? order.longitude
      : undefined;
  return {
    ...order,
    status,
    sortOrder: order.sortOrder ?? 0,
    latitude,
    longitude,
    completedAt: order.completedAt ?? (order as { actualRecordedAt?: string }).actualRecordedAt,
    note: order.note?.trim() || undefined,
    photos: normalizeAttachments(order.photos),
  };
}

export function normalizeTour(tour: Tour, allTours: Tour[] = []): Tour {
  const tourNumber = inferTourNumber(tour, allTours.length ? allTours : [tour]);
  return {
    ...tour,
    tourNumber,
    label: tour.label?.includes('#') ? tour.label : buildTourLabel(tourNumber),
    carryOverLiters: tour.carryOverLiters ?? 0,
    tractorRegistration: tour.tractorRegistration ?? '',
    trailerRegistration: tour.trailerRegistration ?? '',
    loadings: (tour.loadings ?? []).map((l) => ({
      ...l,
      loadingNumber: l.loadingNumber ?? '',
      address: l.address?.trim() || undefined,
      latitude: typeof l.latitude === 'number' && Number.isFinite(l.latitude) ? l.latitude : undefined,
      longitude:
        typeof l.longitude === 'number' && Number.isFinite(l.longitude) ? l.longitude : undefined,
      note: l.note?.trim() || undefined,
      photos: normalizeAttachments(l.photos),
    })),
    unloadings: (tour.unloadings ?? []).map(normalizeUnloading),
  };
}
