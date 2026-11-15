import { useEffect, useRef } from 'react';
import { Platform, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type MapType, type Region } from 'react-native-maps';

import { AppThemeColors } from '../types/app-theme';
import { MapPoint } from '../utils/tour-map';
import { createTourRouteMapStyles } from '../styles/tour-route-map-styles';

type Props = {
  points: MapPoint[];
  routeCoordinates?: { latitude: number; longitude: number }[];
  colors: AppThemeColors;
  styles: ReturnType<typeof createTourRouteMapStyles>;
  tracksViewChanges: boolean;
  selectedPointId: string | null;
  onSelectPoint: (id: string | null) => void;
  initialRegion: Region;
  mapType?: MapType;
};

function markerStyle(
  point: MapPoint,
  styles: ReturnType<typeof createTourRouteMapStyles>,
) {
  if (point.kind === 'loading' || point.status === 'loading') return styles.markerLoading;
  if (point.status === 'completed') return styles.markerDone;
  if (point.status === 'en_route') return styles.markerEnRoute;
  return styles.markerPending;
}

export function TourRouteMapEmbed({
  points,
  routeCoordinates,
  colors,
  styles,
  tracksViewChanges,
  selectedPointId,
  onSelectPoint,
  initialRegion,
  mapType = 'standard',
}: Props) {
  const mapRef = useRef<MapView>(null);
  const mapProvider = Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined;
  const polyline =
    routeCoordinates && routeCoordinates.length >= 2
      ? routeCoordinates
      : points.map((p) => ({ latitude: p.latitude, longitude: p.longitude }));

  useEffect(() => {
    const fitPoints = polyline.length >= 2 ? polyline : points;
    if (fitPoints.length === 0 || !mapRef.current) return;

    const timer = setTimeout(() => {
      mapRef.current?.fitToCoordinates(
        fitPoints.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        {
          edgePadding: { top: 48, right: 48, bottom: 48, left: 48 },
          animated: true,
        },
      );
    }, 400);

    return () => clearTimeout(timer);
  }, [points, routeCoordinates]);

  return (
    <MapView
      ref={mapRef}
      style={styles.map}
      provider={mapProvider}
      mapType={mapType}
      initialRegion={initialRegion}
      onPress={() => onSelectPoint(null)}
      scrollEnabled
      zoomEnabled
      rotateEnabled={false}
      pitchEnabled={false}>
      {points.map((point) => {
        const isSelected = selectedPointId === point.id;

        return (
          <Marker
            key={point.id}
            coordinate={{ latitude: point.latitude, longitude: point.longitude }}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={tracksViewChanges}
            onPress={(e) => {
              e.stopPropagation();
              onSelectPoint(point.id);
            }}
            zIndex={isSelected ? 10 : point.kind === 'loading' ? 5 : 1}>
            <View
              style={[
                styles.marker,
                markerStyle(point, styles),
                isSelected && styles.markerSelected,
              ]}
              collapsable={false}>
              <Text style={styles.markerText}>{point.label}</Text>
            </View>
          </Marker>
        );
      })}
      {polyline.length >= 2 && (
        <Polyline coordinates={polyline} strokeColor={colors.accent} strokeWidth={3} />
      )}
    </MapView>
  );
}
