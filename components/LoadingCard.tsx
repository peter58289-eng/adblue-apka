import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { createLoadingCardStyles } from '../styles/loading-card-styles';
import { formatDatePL, formatTimePL, LoadingInfo, TourAttachment } from '../types/tour';
import { CardTitleRow, CardToolbar } from './CardToolbar';
import { DocumentationSection } from './DocumentationSection';

type Props = {
  index: number;
  loading: LoadingInfo;
  tourId: string;
  readOnly?: boolean;
  onEdit?: () => void;
  onRemove?: () => void;
  onSaveDocumentation: (updates: { note?: string; photos?: TourAttachment[] }) => Promise<void>;
};

export function LoadingCard({
  index,
  loading,
  tourId,
  readOnly = false,
  onEdit,
  onRemove,
  onSaveDocumentation,
}: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createLoadingCardStyles(colors), [colors]);
  const hasDocumentation = Boolean(loading.note?.trim() || loading.photos?.length);
  const [collapsed, setCollapsed] = useState(true);

  const toolbar = (
    <CardToolbar
      collapsed={collapsed}
      readOnly={readOnly}
      onToggle={() => setCollapsed((v) => !v)}
      onEdit={onEdit}
      onRemove={onRemove}
    />
  );

  return (
    <View style={[styles.card, collapsed && styles.cardCollapsed]}>
      <CardTitleRow index={index} toolbar={toolbar} />

      <Text style={styles.location}>{loading.location}</Text>
      {loading.address ? <Text style={styles.address}>{loading.address}</Text> : null}
      {typeof loading.latitude === 'number' && typeof loading.longitude === 'number' ? (
        <Text style={styles.gpsHint}>
          GPS: {loading.latitude.toFixed(5)}, {loading.longitude.toFixed(5)}
        </Text>
      ) : null}

      <View style={[styles.stats, collapsed && styles.statsCollapsed]}>
        {loading.loadingNumber ? (
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Nr załadunku</Text>
            <Text style={styles.statValue}>{loading.loadingNumber}</Text>
          </View>
        ) : null}
        {collapsed ? (
          <>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Data</Text>
              <Text style={styles.statValue}>{formatDatePL(loading.dateTime)}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={styles.statLabel}>Godzina</Text>
              <Text style={styles.statValue}>{formatTimePL(loading.dateTime)}</Text>
            </View>
          </>
        ) : (
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Data i godzina</Text>
            <Text style={styles.statValue}>
              {formatDatePL(loading.dateTime)} · {formatTimePL(loading.dateTime)}
            </Text>
          </View>
        )}
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>{collapsed ? 'Załadowano' : 'Załadowano'}</Text>
          <Text style={[styles.statValue, styles.litersHighlight]}>
            {loading.liters.toLocaleString('pl-PL')} L
          </Text>
        </View>
      </View>

      {hasDocumentation && collapsed ? (
        <Text style={styles.docHint}>Dokumentacja: notatki lub zdjęcia</Text>
      ) : null}

      {!collapsed && (
        <DocumentationSection
          tourId={tourId}
          storagePrefix="loading"
          note={loading.note}
          photos={loading.photos}
          readOnly={readOnly}
          embedded
          onSave={onSaveDocumentation}
        />
      )}
    </View>
  );
}
