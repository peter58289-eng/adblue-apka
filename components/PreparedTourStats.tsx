import { useMemo, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { createPreparedTourCardStyles } from '../styles/prepared-tour-card-styles';
import { Tour } from '../types/tour';
import { calcTotalAvailable, calcTotalPlannedUnloadings, hasTankLitersOverride } from '../utils/tour-calc';

type Props = {
  tour: Tour;
  showTankEdit?: boolean;
  TankEditButton?: ReactNode;
};

export function PreparedTourStats({ tour, showTankEdit, TankEditButton }: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createPreparedTourCardStyles(colors), [colors]);
  const tankLiters = calcTotalAvailable(tour);
  const plannedUnloadings = calcTotalPlannedUnloadings(tour.unloadings);
  const corrected = hasTankLitersOverride(tour);

  const stats = [
    {
      label: 'Po załadowaniu',
      value: `${tankLiters.toLocaleString('pl-PL')} L${corrected ? '*' : ''}`,
      trailing: showTankEdit ? TankEditButton : null,
    },
    {
      label: 'Zaplanowane litry',
      value: `${plannedUnloadings.toLocaleString('pl-PL')} L`,
      trailing: null,
    },
    {
      label: 'Zleceń',
      value: String(tour.unloadings.length),
      trailing: null,
    },
  ];

  return (
    <View style={styles.statsRow}>
      {stats.map((stat) => (
        <View key={stat.label} style={styles.statTile}>
          <View style={styles.statLabelSlot}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {stat.label}
            </Text>
          </View>
          <View style={styles.statValueRow}>
            <Text style={styles.statValue}>{stat.value}</Text>
            {stat.trailing}
          </View>
        </View>
      ))}
    </View>
  );
}
