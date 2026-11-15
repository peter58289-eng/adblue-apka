import { useMemo, type ReactNode } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { useAppTheme } from '../contexts/AppThemeContext';
import { createCardToolbarStyles } from '../styles/card-toolbar-styles';

type MoveProps = {
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
};

type Props = {
  collapsed: boolean;
  readOnly?: boolean;
  showToggle?: boolean;
  onToggle: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
  move?: MoveProps;
};

export function CardToolbar({
  collapsed,
  readOnly,
  showToggle = true,
  onToggle,
  onEdit,
  onRemove,
  move,
}: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createCardToolbarStyles(colors), [colors]);

  if (readOnly) {
    return null;
  }

  const showMove = move && (!showToggle || !collapsed);
  const showEditRemove = !collapsed || !showToggle;

  return (
    <View style={styles.toolbar}>
      {showMove ? (
        <View style={styles.orderBtnGroup}>
          <TouchableOpacity
            onPress={move.index === 0 ? undefined : move.onMoveUp}
            activeOpacity={move.index === 0 ? 1 : 0.6}
            style={styles.actionBtn}
            hitSlop={4}>
            <Text style={[styles.arrowUpText, move.index === 0 && styles.arrowDisabled]}>▲</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={move.index >= move.total - 1 ? undefined : move.onMoveDown}
            activeOpacity={move.index >= move.total - 1 ? 1 : 0.6}
            style={styles.actionBtn}
            hitSlop={4}>
            <Text
              style={[
                styles.arrowDownText,
                move.index >= move.total - 1 && styles.arrowDisabled,
              ]}>
              ▼
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {showEditRemove && onRemove ? (
        <TouchableOpacity onPress={onRemove} hitSlop={8} style={styles.actionBtn}>
          <Text style={styles.removeText}>Usuń</Text>
        </TouchableOpacity>
      ) : null}
      {showEditRemove && onEdit ? (
        <TouchableOpacity onPress={onEdit} hitSlop={8} style={styles.actionBtn}>
          <Text style={styles.editText}>Edytuj</Text>
        </TouchableOpacity>
      ) : null}
      {showToggle ? (
        <TouchableOpacity onPress={onToggle} hitSlop={8} style={styles.actionBtn}>
          <Text style={styles.toggleText}>{collapsed ? 'Rozwiń' : 'Zwiń'}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

type CardTitleRowProps = {
  index: number;
  statusText?: string;
  statusStyle?: object;
  toolbar?: ReactNode;
};

export function CardTitleRow({ index, statusText, statusStyle, toolbar }: CardTitleRowProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createCardToolbarStyles(colors), [colors]);

  return (
    <View style={styles.cardHeader}>
      <View style={styles.cardTitleRow}>
        <View style={styles.cardTitleLeft}>
          <Text style={styles.cardIndex}>#{index + 1}</Text>
        </View>
        {toolbar}
      </View>
      {statusText ? <Text style={[styles.cardStatus, statusStyle]}>{statusText}</Text> : null}
    </View>
  );
}
