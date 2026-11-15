import { StyleSheet } from 'react-native';

import { AppThemeColors } from '../types/app-theme';

export function createCardToolbarStyles(c: AppThemeColors) {
  return StyleSheet.create({
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    cardHeader: {
      marginBottom: 8,
      gap: 4,
    },
    cardTitleLeft: {
      flex: 1,
      minWidth: 0,
      paddingRight: 4,
    },
    cardIndex: { fontWeight: '700', color: c.text, fontSize: 14 },
    cardStatus: { fontSize: 12, fontWeight: '600' },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      flexShrink: 0,
      gap: 10,
    },
    orderBtnGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    actionBtn: { paddingVertical: 2, paddingHorizontal: 2 },
    arrowUpText: { fontSize: 14, color: c.success, fontWeight: '800', lineHeight: 16 },
    arrowDownText: { fontSize: 14, color: c.danger, fontWeight: '800', lineHeight: 16 },
    arrowDisabled: { color: c.textMuted },
    toggleText: { fontSize: 12, color: c.warning, fontWeight: '600' },
    editText: { fontSize: 12, color: c.accentSoft, fontWeight: '600' },
    removeText: { fontSize: 12, color: c.danger, fontWeight: '600' },
  });
}
