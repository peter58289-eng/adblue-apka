import { StyleSheet } from 'react-native';

import { AppThemeColors } from '../types/app-theme';

export function createPreparedTourCardStyles(c: AppThemeColors) {
  return StyleSheet.create({
    card: {
      marginHorizontal: 14,
      marginBottom: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      overflow: 'hidden',
    },
    cardExpanded: {
      borderColor: c.accent,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 10,
      gap: 8,
    },
    headerMain: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    title: {
      color: c.text,
      fontSize: 15,
      fontWeight: '700',
    },
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    metaText: {
      color: c.textMuted,
      fontSize: 12,
      fontWeight: '500',
    },
    summaryText: {
      color: c.textSecondary,
      fontSize: 11,
      fontWeight: '500',
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      flexShrink: 0,
      gap: 10,
    },
    actionBtn: { paddingVertical: 2, paddingHorizontal: 2 },
    toggleText: { fontSize: 12, color: c.warning, fontWeight: '600' },
    activateText: { fontSize: 12, color: c.success, fontWeight: '600' },
    removeText: { fontSize: 12, color: c.danger, fontWeight: '600' },
    expandedBody: {
      borderTopWidth: 1,
      borderTopColor: c.border,
      backgroundColor: c.background,
      paddingBottom: 8,
    },
    statsRow: {
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: c.surfaceElevated,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    statTile: {
      flex: 1,
      backgroundColor: c.statTile,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: c.border,
      paddingVertical: 8,
      paddingHorizontal: 4,
      alignItems: 'center',
    },
    statLabelSlot: {
      minHeight: 28,
      justifyContent: 'center',
      alignItems: 'center',
      width: '100%',
    },
    statLabel: {
      color: c.statLabel,
      fontSize: 10,
      fontWeight: '600',
      textAlign: 'center',
      lineHeight: 13,
    },
    statValueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      marginTop: 4,
      minHeight: 18,
    },
    statValue: {
      color: c.statValue,
      fontSize: 13,
      fontWeight: '800',
      textAlign: 'center',
    },
  });
}
