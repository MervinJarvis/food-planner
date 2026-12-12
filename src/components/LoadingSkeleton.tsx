import { StyleSheet, View } from 'react-native';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

export function LoadingSkeleton({ count = 2 }: { count?: number }) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View accessibilityLabel="Loading content" accessibilityState={{ busy: true }}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={styles.card}>
          <View style={styles.title} />
          <View style={styles.line} />
          <View style={[styles.line, styles.shortLine]} />
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    marginBottom: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  title: {
    width: '48%',
    height: 16,
    marginBottom: 14,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
  },
  line: {
    width: '100%',
    height: 12,
    marginBottom: 8,
    borderRadius: 6,
    backgroundColor: colors.surfaceMuted,
  },
  shortLine: { width: '70%', marginBottom: 0 },
});
