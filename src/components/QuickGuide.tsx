import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

export type QuickGuideStep = { title: string; message: string };

export function QuickGuide({
  step,
  steps,
  onClose,
  onPrevious,
  onNext,
}: {
  step: number;
  steps: readonly QuickGuideStep[];
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { styles } = useThemedStyles(createStyles);
  const current = steps[step];
  if (!current) return null;

  return (
    <View style={styles.tip}>
      <View style={styles.heading}>
        <Text style={styles.stepCount}>STEP {step + 1} OF {steps.length}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close quick guide"
          onPress={onClose}
          hitSlop={8}
        >
          <Text style={styles.close}>×</Text>
        </Pressable>
      </View>
      <Text style={styles.title}>{current.title}</Text>
      <Text style={styles.message}>{current.message}</Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: step === 0 }}
          disabled={step === 0}
          onPress={onPrevious}
          style={[styles.previousButton, step === 0 && styles.previousDisabled]}
        >
          <Text style={styles.previousText}>Prev</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onNext} style={styles.nextButton}>
          <Text style={styles.nextText}>{step === steps.length - 1 ? 'Finish' : 'Next'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  tip: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    zIndex: 20,
    maxWidth: 440,
    alignSelf: 'center',
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepCount: { color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  close: { color: colors.muted, fontSize: 24, lineHeight: 26 },
  title: { marginTop: 8, color: colors.heading, fontSize: 18, fontWeight: '800' },
  message: { marginTop: 6, color: colors.textSecondary, fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 14 },
  previousButton: {
    minWidth: 72,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
  },
  previousDisabled: { opacity: 0.45 },
  previousText: { color: colors.textSecondary, fontWeight: '700' },
  nextButton: {
    minWidth: 84,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.secondary,
  },
  nextText: { color: colors.secondaryText, fontWeight: '800' },
});
