import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

export function UndoToast({
  message,
  onUndo,
}: {
  message: string;
  onUndo: () => void;
}) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View accessibilityRole="alert" style={styles.toast}>
      <Text style={styles.message}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onUndo} hitSlop={8}>
        <Text style={styles.undo}>Undo</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    zIndex: 30,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.text,
  },
  message: { flex: 1, color: colors.background, fontWeight: '600' },
  undo: { color: colors.primary, fontWeight: '800' },
});
