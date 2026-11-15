import { StyleSheet } from 'react-native';

import { AppThemeColors } from '../types/app-theme';

export function createLoadingCardStyles(c: AppThemeColors) {
  return StyleSheet.create({
    card: {
      backgroundColor: c.loadingCard,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.loadingCardBorder,
      marginHorizontal: 14,
      marginBottom: 10,
      padding: 12,
    },
    cardCollapsed: {
      backgroundColor: c.loadingCardCollapsed,
      borderColor: c.loadingCardBorderCollapsed,
      paddingVertical: 10,
      paddingHorizontal: 12,
    },
    location: {
      fontSize: 14,
      fontWeight: '600',
      color: c.text,
      lineHeight: 20,
      marginBottom: 4,
    },
    address: {
      fontSize: 12,
      color: c.textMuted,
      lineHeight: 17,
      marginBottom: 2,
    },
    gpsHint: {
      fontSize: 11,
      color: c.textMuted,
      marginBottom: 2,
    },
    stats: {
      marginTop: 8,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: c.border,
      gap: 6,
    },
    statsCollapsed: {
      borderTopColor: c.loadingCardDivider,
    },
    statRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    statLabel: { fontSize: 13, color: c.textMuted, fontWeight: '500' },
    statValue: { fontSize: 13, fontWeight: '700', color: c.text },
    litersHighlight: { color: c.statPlan },
    docHint: { fontSize: 11, color: c.textMuted, marginTop: 8, fontStyle: 'italic' },
  });
}
