import * as Clipboard from 'expo-clipboard';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { createTourRouteMapStyles } from '../styles/tour-route-map-styles';
import { formatDateTimePL, LoadingInfo, UnloadingOrder } from '../types/tour';
import {
  buildMapPoints,
  buildStaticMapUrl,
  geocodeTourMapCoords,
  MapCoord,
  MapPoint,
  openGoogleMapsRoute,
  tourMapGeoKey,
} from '../utils/tour-map';
import {
  fetchTourDrivingRoute,
  formatDistanceKm,
  type TourDrivingRoute,
} from '../utils/tour-directions';
import { canUseGoogleMapsOnAndroid } from '../utils/maps-config';
import { formatGoogleMapsCoords } from '../utils/open-navigation';

const TourRouteMapEmbed = lazy(() =>
  import('./TourRouteMapEmbed').then((module) => ({ default: module.TourRouteMapEmbed })),
);

type Props = {
  unloadings: UnloadingOrder[];
  loadings?: LoadingInfo[];
  variant?: 'live' | 'archive';
  /** Zapis współrzędnych rozładunku po geokodowaniu mapy. */
  onUnloadingCoordsResolved?: (
    id: string,
    latitude: number,
    longitude: number,
  ) => void | Promise<void>;
};

function CoordsCopyRow({
  latitude,
  longitude,
  styles,
}: {
  latitude: number;
  longitude: number;
  styles: ReturnType<typeof createTourRouteMapStyles>;
}) {
  const [copied, setCopied] = useState(false);
  const text = formatGoogleMapsCoords(latitude, longitude);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      Alert.alert('Błąd', 'Nie udało się skopiować współrzędnych.');
    }
  };

  return (
    <View style={styles.coordsRow}>
      <Text style={styles.coordsLabel}>GPS:</Text>
      <Text style={styles.coordsValue} selectable>
        {text}
      </Text>
      <TouchableOpacity
        style={styles.coordsCopyBtn}
        onPress={() => void copy()}
        hitSlop={8}
        accessibilityLabel="Kopiuj współrzędne GPS">
        <Text style={styles.coordsCopyBtnText}>{copied ? 'Skopiowano' : 'Kopiuj'}</Text>
      </TouchableOpacity>
    </View>
  );
}

function UnloadingDetailPanel({
  order,
  index,
  point,
  styles,
  onClose,
}: {
  order: UnloadingOrder;
  index: number;
  point: MapPoint | null;
  styles: ReturnType<typeof createTourRouteMapStyles>;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const hasActual = order.actualLiters > 0;
  const diff = (order.actualLiters ?? 0) - (order.plannedLiters ?? 0);
  const diffColor =
    diff < 0 ? colors.diffNegative : diff > 0 ? colors.diffPositive : colors.diffNeutral;
  const lat = point?.latitude ?? order.latitude;
  const lng = point?.longitude ?? order.longitude;

  return (
    <View style={styles.detailPanel}>
      <View style={styles.detailPanelHeader}>
        <Text style={styles.detailPanelTitle}>Rozładunek #{index + 1}</Text>
        <TouchableOpacity onPress={onClose} hitSlop={10}>
          <Text style={styles.detailPanelClose}>✕</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.detailAddress}>{order.address}</Text>
      {typeof lat === 'number' && typeof lng === 'number' ? (
        <CoordsCopyRow latitude={lat} longitude={lng} styles={styles} />
      ) : (
        <Text style={styles.detailRow}>GPS: niedostępne</Text>
      )}
      <Text style={styles.detailRow}>
        Przyjazd: {order.arrivedAt ? formatDateTimePL(order.arrivedAt) : '—'}
      </Text>
      <Text style={styles.detailRow}>Plan: {order.plannedLiters.toLocaleString('pl-PL')} L</Text>
      <Text style={styles.detailRow}>
        Rozładowane: {hasActual ? `${order.actualLiters.toLocaleString('pl-PL')} L` : '—'}
      </Text>
      <Text style={[styles.detailRow, hasActual && { color: diffColor, fontWeight: '700' }]}>
        Różnica: {hasActual ? `${diff > 0 ? `+${diff}` : diff} L` : '—'}
      </Text>
      <Text style={styles.detailRow}>
        Zakończenie: {order.completedAt ? formatDateTimePL(order.completedAt) : '—'}
      </Text>
    </View>
  );
}

function LoadingDetailPanel({
  loading,
  label,
  styles,
  onClose,
}: {
  loading: LoadingInfo;
  label: string;
  styles: ReturnType<typeof createTourRouteMapStyles>;
  onClose: () => void;
}) {
  return (
    <View style={styles.detailPanel}>
      <View style={styles.detailPanelHeader}>
        <Text style={styles.detailPanelTitle}>Załadunek {label}</Text>
        <TouchableOpacity onPress={onClose} hitSlop={10}>
          <Text style={styles.detailPanelClose}>✕</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.detailAddress}>{loading.location}</Text>
      {loading.address ? <Text style={styles.detailRow}>Adres: {loading.address}</Text> : null}
      {typeof loading.latitude === 'number' && typeof loading.longitude === 'number' ? (
        <CoordsCopyRow
          latitude={loading.latitude}
          longitude={loading.longitude}
          styles={styles}
        />
      ) : null}
      <Text style={styles.detailRow}>
        Załadowano: {loading.liters.toLocaleString('pl-PL')} L
      </Text>
    </View>
  );
}

function initialRegion(points: MapPoint[]) {
  if (points.length === 0) {
    return { latitude: 52.0, longitude: 10.0, latitudeDelta: 8, longitudeDelta: 8 };
  }
  const lat = points.reduce((sum, p) => sum + p.latitude, 0) / points.length;
  const lng = points.reduce((sum, p) => sum + p.longitude, 0) / points.length;
  return { latitude: lat, longitude: lng, latitudeDelta: 2.5, longitudeDelta: 2.5 };
}

function FallbackPointList({
  points,
  styles,
  onSelect,
}: {
  points: MapPoint[];
  styles: ReturnType<typeof createTourRouteMapStyles>;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.fallbackList}>
      {points.map((point) => (
        <TouchableOpacity
          key={point.id}
          onPress={() => onSelect(point.id)}
          style={styles.fallbackPointRow}>
          <Text style={styles.fallbackPointText}>
            {point.label} · {point.address.split('\n')[0]}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function TourRouteMap({
  unloadings,
  loadings = [],
  variant = 'live',
  onUnloadingCoordsResolved,
}: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createTourRouteMapStyles(colors), [colors]);
  const geoKey = tourMapGeoKey(loadings, unloadings);

  const [unloadingCoords, setUnloadingCoords] = useState<MapCoord[]>([]);
  const [loadingCoords, setLoadingCoords] = useState<MapCoord[]>([]);
  const [failedUnloadingIndices, setFailedUnloadingIndices] = useState<number[]>([]);
  const [failedLoadingIndices, setFailedLoadingIndices] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingMaps, setOpeningMaps] = useState(false);
  const [staticMapFailed, setStaticMapFailed] = useState(false);
  const [tracksViewChanges, setTracksViewChanges] = useState(true);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [drivingRoute, setDrivingRoute] = useState<TourDrivingRoute | null>(null);
  const [routeUsedRoads, setRouteUsedRoads] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const [mapType, setMapType] = useState<'standard' | 'satellite'>('standard');

  const orderById = useMemo(() => new Map(unloadings.map((o) => [o.id, o])), [unloadings]);
  const loadingById = useMemo(() => new Map(loadings.map((l) => [l.id, l])), [loadings]);
  const points = useMemo(
    () => buildMapPoints(unloadings, unloadingCoords, loadings, loadingCoords),
    [unloadings, unloadingCoords, loadings, loadingCoords],
  );
  const staticMapUrl = useMemo(
    () => (points.length > 0 ? buildStaticMapUrl(points, 640, 360) : null),
    [points],
  );

  const selectedPoint = selectedPointId
    ? (points.find((p) => p.id === selectedPointId) ?? null)
    : null;
  const selectedOrder = selectedPointId ? (orderById.get(selectedPointId) ?? null) : null;
  const selectedLoading = selectedPointId ? (loadingById.get(selectedPointId) ?? null) : null;

  const showEmbeddedMap = Platform.OS !== 'android' || canUseGoogleMapsOnAndroid();

  useEffect(() => {
    if (unloadings.length === 0 && loadings.length === 0) {
      setUnloadingCoords([]);
      setLoadingCoords([]);
      setFailedUnloadingIndices([]);
      setFailedLoadingIndices([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setStaticMapFailed(false);

    void (async () => {
      const result = await geocodeTourMapCoords(loadings, unloadings);
      if (cancelled) return;
      setLoadingCoords(result.loadingCoords);
      setUnloadingCoords(result.unloadingCoords);
      setFailedLoadingIndices(result.failedLoadingIndices);
      setFailedUnloadingIndices(result.failedUnloadingIndices);
      setLoading(false);

      if (onUnloadingCoordsResolved) {
        for (const coord of result.unloadingCoords) {
          const existing = unloadings.find((u) => u.id === coord.id);
          if (
            existing &&
            existing.latitude === coord.latitude &&
            existing.longitude === coord.longitude
          ) {
            continue;
          }
          void onUnloadingCoordsResolved(coord.id, coord.latitude, coord.longitude);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [geoKey, unloadings.length, loadings.length]);

  useEffect(() => {
    setTracksViewChanges(true);
    const timer = setTimeout(() => setTracksViewChanges(false), 1500);
    return () => clearTimeout(timer);
  }, [unloadingCoords, loadingCoords]);

  useEffect(() => {
    if (points.length < 2) {
      setDrivingRoute(null);
      setRouteUsedRoads(false);
      setRouteLoading(false);
      return;
    }

    let cancelled = false;
    setRouteLoading(true);

    void (async () => {
      const result = await fetchTourDrivingRoute(points);
      if (cancelled) return;
      setDrivingRoute(result.route);
      setRouteUsedRoads(result.usedRoads);
      setRouteLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [points]);

  useEffect(() => {
    const ids = new Set([...unloadings.map((o) => o.id), ...loadings.map((l) => l.id)]);
    if (selectedPointId && !ids.has(selectedPointId)) {
      setSelectedPointId(null);
    }
  }, [unloadings, loadings, selectedPointId]);

  if (unloadings.length === 0 && loadings.length === 0) return null;

  const handleOpenRoute = async () => {
    setOpeningMaps(true);
    try {
      await openGoogleMapsRoute(unloadings, {
        loadings,
        points: points.length > 0 ? points : undefined,
      });
    } finally {
      setOpeningMaps(false);
    }
  };

  const isArchive = variant === 'archive';
  const failedParts: string[] = [];
  if (failedLoadingIndices.length > 0) {
    failedParts.push(`załadunków ${failedLoadingIndices.map((n) => `#${n}`).join(', ')}`);
  }
  if (failedUnloadingIndices.length > 0) {
    failedParts.push(`rozładunków ${failedUnloadingIndices.map((n) => `#${n}`).join(', ')}`);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={[styles.title, { flex: 1 }]}>Mapa trasy</Text>
        {showEmbeddedMap && points.length > 0 && !loading ? (
          <View style={styles.mapTypeToggle}>
            <TouchableOpacity
              style={[styles.mapTypeBtn, mapType === 'standard' && styles.mapTypeBtnActive]}
              onPress={() => setMapType('standard')}
              accessibilityRole="button"
              accessibilityState={{ selected: mapType === 'standard' }}>
              <Text
                style={[
                  styles.mapTypeBtnText,
                  mapType === 'standard' && styles.mapTypeBtnTextActive,
                ]}>
                Mapa
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.mapTypeBtn, mapType === 'satellite' && styles.mapTypeBtnActive]}
              onPress={() => setMapType('satellite')}
              accessibilityRole="button"
              accessibilityState={{ selected: mapType === 'satellite' }}>
              <Text
                style={[
                  styles.mapTypeBtnText,
                  mapType === 'satellite' && styles.mapTypeBtnTextActive,
                ]}>
                Satelita
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>Wyszukuję adresy na mapie…</Text>
        </View>
      ) : !showEmbeddedMap ? (
        <ScrollView style={styles.loadingBox} nestedScrollEnabled>
          {staticMapUrl && !staticMapFailed ? (
            <Image
              source={{ uri: staticMapUrl }}
              style={styles.staticMapImage}
              resizeMode="cover"
              accessibilityLabel="Podgląd mapy trasy"
              onError={() => setStaticMapFailed(true)}
            />
          ) : (
            <Text style={styles.loadingText}>
              {points.length === 0
                ? 'Nie udało się zlokalizować adresów na mapie.'
                : 'Nie udało się wczytać podglądu mapy — poniżej lista punktów trasy.'}
            </Text>
          )}
          <FallbackPointList points={points} styles={styles} onSelect={setSelectedPointId} />
        </ScrollView>
      ) : points.length === 0 ? (
        <View style={styles.loadingBox}>
          <Text style={styles.loadingText}>
            Nie udało się zlokalizować adresów na mapie. Dodaj adres lub GPS do załadunku.
          </Text>
        </View>
      ) : (
        <Suspense
          fallback={
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={styles.loadingText}>Ładuję mapę…</Text>
            </View>
          }>
          <TourRouteMapEmbed
            points={points}
            routeCoordinates={drivingRoute?.coordinates}
            colors={colors}
            styles={styles}
            tracksViewChanges={tracksViewChanges}
            selectedPointId={selectedPointId}
            onSelectPoint={setSelectedPointId}
            initialRegion={initialRegion(points)}
            mapType={mapType}
          />
        </Suspense>
      )}

      {selectedLoading && selectedPoint?.kind === 'loading' ? (
        <LoadingDetailPanel
          loading={selectedLoading}
          label={selectedPoint.label}
          styles={styles}
          onClose={() => setSelectedPointId(null)}
        />
      ) : null}

      {selectedOrder && selectedPoint?.kind !== 'loading' ? (
        <UnloadingDetailPanel
          order={selectedOrder}
          point={selectedPoint}
          index={
            selectedPoint?.index ??
            unloadings.findIndex((order) => order.id === selectedOrder.id)
          }
          styles={styles}
          onClose={() => setSelectedPointId(null)}
        />
      ) : null}

      <View style={styles.footer}>
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#c62828' }]} />
            <Text style={styles.legendText}>Załadunek (Z)</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#1565c0' }]} />
            <Text style={styles.legendText}>Oczekujący</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#e6a800' }]} />
            <Text style={styles.legendText}>W drodze</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#28a745' }]} />
            <Text style={styles.legendText}>Rozładowany</Text>
          </View>
        </View>

        {failedParts.length > 0 && (
          <Text style={styles.warnText}>
            Nie znaleziono na mapie: {failedParts.join('; ')}. Sprawdź adresy lub użyj przycisku
            poniżej.
          </Text>
        )}

        {points.length >= 2 && (
          <View style={styles.distanceBox}>
            <Text style={styles.distanceTitle}>Dystans trasy</Text>
            {routeLoading ? (
              <Text style={styles.distanceHint}>Liczenie trasy po drogach…</Text>
            ) : drivingRoute && drivingRoute.legs.length > 0 ? (
              <>
                {drivingRoute.legs.map((leg) => (
                  <View key={`${leg.fromLabel}-${leg.toLabel}`} style={styles.distanceRow}>
                    <Text style={styles.distanceLabel}>
                      {leg.fromLabel} → {leg.toLabel}
                    </Text>
                    <Text style={styles.distanceValue}>
                      {formatDistanceKm(leg.distanceMeters)}
                    </Text>
                  </View>
                ))}
                <View style={styles.distanceTotalRow}>
                  <Text style={styles.distanceTotalLabel}>Razem</Text>
                  <Text style={styles.distanceTotalValue}>
                    {formatDistanceKm(drivingRoute.totalDistanceMeters)}
                  </Text>
                </View>
                <Text style={styles.distanceHint}>
                  {routeUsedRoads
                    ? 'Trasa po drogach (Google Directions)'
                    : 'Przybliżenie po linii prostej — sprawdź klucz Directions API'}
                </Text>
              </>
            ) : (
              <Text style={styles.distanceHint}>Brak danych o dystansie.</Text>
            )}
          </View>
        )}

        {!isArchive && unloadings.length > 0 && (
          <TouchableOpacity
            style={[styles.openBtn, openingMaps && styles.openBtnDisabled]}
            onPress={() => void handleOpenRoute()}
            disabled={openingMaps}>
            <Text style={styles.openBtnText}>
              {openingMaps ? 'Otwieram Google Maps…' : 'Otwórz trasę w Google Maps'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
