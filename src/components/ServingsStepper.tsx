import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { playHaptic } from '../lib/haptics';

export function ServingsStepper({
  value,
  onChange,
  min = 1,
  max = 12,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const { styles } = useThemedStyles(createStyles);
  const update = (nextValue: number) => {
    if (nextValue < min || nextValue > max) return;
    void playHaptic('light');
    onChange(nextValue);
  };

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Decrease servings"
        accessibilityState={{ disabled: value <= min }}
        disabled={value <= min}
        onPress={() => update(value - 1)}
        style={[styles.button, value <= min && styles.disabled]}
      >
        <Text style={styles.buttonText}>−</Text>
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={styles.value}>
        {value} {value === 1 ? 'person' : 'people'}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Increase servings"
        accessibilityState={{ disabled: value >= max }}
        disabled={value >= max}
        onPress={() => update(value + 1)}
        style={[styles.button, value >= max && styles.disabled]}
      >
        <Text style={styles.buttonText}>+</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  button: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: colors.secondary,
  },
  disabled: { backgroundColor: colors.secondaryMuted },
  buttonText: { color: colors.secondaryText, fontSize: 24, fontWeight: '700' },
  value: { minWidth: 94, color: colors.heading, fontSize: 20, fontWeight: '800', textAlign: 'center' },
});
