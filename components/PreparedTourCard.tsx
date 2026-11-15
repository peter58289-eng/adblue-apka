import { useMemo, type ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { createPreparedTourCardStyles } from '../styles/prepared-tour-card-styles';
import { formatDatePL, formatTimePL, Tour } from '../types/tour';
import { calcTotalPlannedUnloadings } from '../utils/tour-calc';

type Props = {
  tour: Tour;
  expanded: boolean;
  canActivate?: boolean;
  onToggle: () => void;
  onRemove?: () => void;
  onActivate?: () => void;
  children?: ReactNode;
};

export function PreparedTourCard({
  tour,
  expanded,
  canActivate,
  onToggle,
  onRemove,
  onActivate,
  children,
}: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createPreparedTourCardStyles(colors), [colors]);
  const plannedLiters = calcTotalPlannedUnloadings(tour.unloadings);

  return (
    <View style={[styles.card, expanded && styles.cardExpanded]}>
      <View style={styles.header}>
        <View style={styles.headerMain}>
          <Text style={styles.title}>{tour.label}</Text>
          <View style={styles.metaRow}>
            <Text style={styles.metaText}>Data: {formatDatePL(tour.startedAt)}</Text>
            <Text style={styles.metaText}>Godzina: {formatTimePL(tour.startedAt)}</Text>
          </View>
          {!expanded ? (
            <Text style={styles.summaryText}>
              {tour.loadings.length} załadunków · {tour.unloadings.length} rozładunków ·{' '}
              {plannedLiters.toLocaleString('pl-PL')} L plan
            </Text>
          ) : null}
        </View>
        <View style={styles.headerActions}>
          {expanded && onRemove ? (
            <TouchableOpacity onPress={onRemove} hitSlop={8} style={styles.actionBtn}>
              <Text style={styles.removeText}>Usuń turę</Text>
            </TouchableOpacity>
          ) : null}
          {canActivate && onActivate ? (
            <TouchableOpacity onPress={onActivate} hitSlop={8} style={styles.actionBtn}>
              <Text style={styles.activateText}>Aktywuj turę</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={onToggle} hitSlop={8} style={styles.actionBtn}>
            <Text style={styles.toggleText}>{expanded ? 'Zwiń' : 'Rozwiń'}</Text>
          </TouchableOpacity>
        </View>
      </View>
      {expanded && children ? <View style={styles.expandedBody}>{children}</View> : null}
    </View>
  );
}
