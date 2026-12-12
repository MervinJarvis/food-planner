import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { RECIPES } from '../data/recipes';
import { useLanguage } from '../context/LanguageContext';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { formatSteps } from '../lib/formatSteps';
import { playHaptic } from '../lib/haptics';

function getExplicitTimer(step: string): { seconds: number; label: string } | null {
  const match = /\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s*(?:-|–|to)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten))?(?:\s+more)?\s*(minutes?|mins?|hours?|hrs?)\b/i.exec(step);
  if (!match) return null;
  const numberWords: Record<string, number> = {
    a: 1,
    an: 1,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  };
  const maximumText = match[2] ?? match[1];
  const maximum = Number(maximumText) || numberWords[maximumText.toLowerCase()];
  if (!Number.isInteger(maximum) || maximum <= 0) return null;
  const hours = /^(h|hr|hour)/i.test(match[3]);
  return {
    seconds: maximum * (hours ? 60 * 60 : 60),
    label: `${match[2] ? 'up to ' : ''}${maximum} ${hours ? 'hours' : 'minutes'}`,
  };
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export default function CookingScreen() {
  useKeepAwake();
  const { styles } = useThemedStyles(createStyles);
  const { language } = useLanguage();
  const params = useLocalSearchParams<{ recipe?: string | string[]; servings?: string | string[] }>();
  const recipeId = Array.isArray(params.recipe) ? params.recipe[0] : params.recipe;
  const recipe = RECIPES.find((item) => item.id === recipeId);
  const parsedServings = Number(Array.isArray(params.servings) ? params.servings[0] : params.servings);
  const servings = Number.isInteger(parsedServings) ? Math.min(12, Math.max(1, parsedServings)) : 2;
  const [stepIndex, setStepIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [timerRunning, setTimerRunning] = useState(false);
  const selectedIds = useMemo(
    () => new Set(recipe?.ingredients.map((item) => item.id) ?? []),
    [recipe],
  );
  const steps = recipe ? formatSteps(recipe, servings, selectedIds, language) : [];
  const step = steps[stepIndex] ?? '';
  const explicitDuration = getExplicitTimer(step);

  useEffect(() => {
    if (!timerRunning || secondsLeft === null) return undefined;
    const timeout = setTimeout(() => {
      if (secondsLeft <= 1) {
        setSecondsLeft(0);
        setTimerRunning(false);
        void playHaptic('success');
      } else {
        setSecondsLeft(secondsLeft - 1);
      }
    }, 1000);
    return () => clearTimeout(timeout);
  }, [secondsLeft, timerRunning]);

  const moveStep = (nextIndex: number) => {
    setStepIndex(nextIndex);
    const nextStep = steps[nextIndex] ?? '';
    setSecondsLeft(getExplicitTimer(nextStep)?.seconds ?? null);
    setTimerRunning(false);
    void playHaptic('light');
  };

  if (!recipe) {
    return (
      <View style={styles.content}>
        <Text style={styles.title}>Recipe not found</Text>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)');
        }}
        style={styles.backButton}
      >
        <Text style={styles.backText}>← Exit cooking mode</Text>
      </Pressable>
      <Text style={styles.eyebrow}>COOKING MODE</Text>
      <Text style={styles.title}>{recipe.name}</Text>
      <Text style={styles.subtitle}>Step {stepIndex + 1} of {steps.length} · {servings} servings</Text>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((stepIndex + 1) / steps.length) * 100}%` }]} />
      </View>

      <View style={styles.stepCard}>
        <Text style={styles.stepNumber}>{stepIndex + 1}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.stepText}>{step}</Text>
      </View>

      {explicitDuration !== null && secondsLeft !== null ? (
        <View style={styles.timerCard}>
          <Text style={styles.timerLabel}>Timer · {explicitDuration.label}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.timerValue}>{formatTime(secondsLeft)}</Text>
          <View style={styles.timerActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (secondsLeft === 0) {
                  setSecondsLeft(explicitDuration.seconds);
                  setTimerRunning(true);
                } else {
                  setTimerRunning((running) => !running);
                }
              }}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>
                {secondsLeft === 0 ? 'Restart timer' : timerRunning ? 'Pause' : 'Start timer'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setTimerRunning(false);
                setSecondsLeft(explicitDuration.seconds);
              }}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Reset</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.navigation}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: stepIndex === 0 }}
          disabled={stepIndex === 0}
          onPress={() => moveStep(Math.max(0, stepIndex - 1))}
          style={[styles.secondaryButton, stepIndex === 0 && styles.disabled]}
        >
          <Text style={styles.secondaryButtonText}>Previous</Text>
        </Pressable>
        {stepIndex < steps.length - 1 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => moveStep(stepIndex + 1)}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Next step</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void playHaptic('success');
              router.back();
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Finish cooking</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.keepAwakeNote}>Your screen stays awake while cooking mode is open.</Text>
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 40,
    backgroundColor: colors.background,
  },
  backButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { color: colors.secondary, fontSize: 15, fontWeight: '700' },
  eyebrow: { marginTop: 16, color: colors.secondary, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  title: { marginTop: 8, color: colors.heading, fontSize: 30, fontWeight: '800' },
  subtitle: { marginTop: 6, color: colors.textSecondary, fontSize: 15 },
  progressTrack: {
    height: 8,
    marginTop: 20,
    overflow: 'hidden',
    borderRadius: 4,
    backgroundColor: colors.surfaceMuted,
  },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: colors.secondary },
  stepCard: {
    marginTop: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.surface,
  },
  stepNumber: { color: colors.primary, fontSize: 14, fontWeight: '800' },
  stepText: { marginTop: 14, color: colors.text, fontSize: 24, fontWeight: '600', lineHeight: 36 },
  timerCard: {
    marginTop: 16,
    alignItems: 'center',
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.successSurfaceSubtle,
  },
  timerLabel: { color: colors.textSecondary, fontWeight: '700' },
  timerValue: { marginVertical: 8, color: colors.text, fontSize: 42, fontWeight: '800' },
  timerActions: { flexDirection: 'row', gap: 10 },
  navigation: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  primaryButton: {
    minHeight: 48,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  primaryButtonText: { color: colors.primaryText, fontSize: 15, fontWeight: '800' },
  secondaryButton: {
    minHeight: 48,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  secondaryButtonText: { color: colors.text, fontSize: 15, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  keepAwakeNote: { marginTop: 14, color: colors.muted, fontSize: 13, textAlign: 'center' },
});
