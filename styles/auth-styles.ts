import { StyleSheet } from 'react-native';

import { AppThemeColors } from '../types/app-theme';

export function createAuthStyles(c: AppThemeColors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: c.background,
      justifyContent: 'center',
      paddingHorizontal: 20,
      paddingVertical: 32,
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      padding: 18,
      gap: 12,
    },
    brand: {
      fontSize: 22,
      fontWeight: '800',
      color: c.text,
      marginBottom: 4,
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: c.text,
    },
    subtitle: {
      fontSize: 13,
      color: c.textMuted,
      lineHeight: 18,
      marginBottom: 4,
    },
    label: {
      fontSize: 13,
      fontWeight: '600',
      color: c.text,
      marginBottom: 6,
    },
    input: {
      borderWidth: 1,
      borderColor: c.inputBorder,
      backgroundColor: c.inputBg,
      color: c.inputText,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 12,
      fontSize: 15,
    },
    primaryBtn: {
      backgroundColor: c.accent,
      borderRadius: 8,
      paddingVertical: 14,
      alignItems: 'center',
      marginTop: 4,
    },
    primaryBtnDisabled: {
      opacity: 0.5,
    },
    primaryBtnText: {
      color: c.textInverse,
      fontSize: 15,
      fontWeight: '700',
    },
    secondaryBtn: {
      paddingVertical: 12,
      alignItems: 'center',
    },
    secondaryBtnText: {
      color: c.link,
      fontSize: 14,
      fontWeight: '600',
    },
    dangerBtnText: {
      color: c.danger,
      fontSize: 14,
      fontWeight: '600',
    },
    errorText: {
      color: c.danger,
      fontSize: 13,
      lineHeight: 18,
    },
    infoText: {
      color: c.textMuted,
      fontSize: 12,
      lineHeight: 17,
    },
    fieldBlock: {
      marginTop: 4,
    },
    userRow: {
      backgroundColor: c.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 12,
      paddingVertical: 12,
      marginBottom: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    userBody: { flex: 1 },
    userName: { fontSize: 15, fontWeight: '700', color: c.text },
    userEmail: { fontSize: 12, color: c.textMuted, marginTop: 2 },
    chip: {
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 4,
      alignSelf: 'flex-start',
    },
    chipActive: { backgroundColor: c.successBg },
    chipInactive: { backgroundColor: c.dangerBg },
    chipText: { fontSize: 11, fontWeight: '700' },
    chipTextActive: { color: c.success },
    chipTextInactive: { color: c.danger },
    rowActions: { alignItems: 'flex-end', gap: 8 },
    actionText: { fontSize: 13, fontWeight: '700', color: c.danger },
    actionTextEnable: { fontSize: 13, fontWeight: '700', color: c.accent },
    sectionLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: c.textMuted,
      marginBottom: 8,
      marginTop: 8,
    },
    footerNote: {
      textAlign: 'center',
      color: c.textMuted,
      fontSize: 12,
      marginTop: 16,
      marginBottom: 8,
    },
    centerBlock: {
      alignItems: 'center',
      gap: 12,
      padding: 24,
    },
  });
}
