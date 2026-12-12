import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LANGUAGE_OPTIONS } from '../data/ingredientTranslations';
import { useLanguage } from '../context/LanguageContext';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

export function LanguagePicker() {
  const { language, loading, error, setLanguage } = useLanguage();
  const { styles } = useThemedStyles(createStyles);
  const [selectionError, setSelectionError] = useState<string | null>(null);

  const selectLanguage = async (nextLanguage: typeof language) => {
    setSelectionError(null);
    try {
      await setLanguage(nextLanguage);
    } catch {
      setSelectionError('Could not save language choice. Please try again.');
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Ingredient language</Text>
      <View style={styles.options}>
        {LANGUAGE_OPTIONS.map((option) => (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: language === option.id, disabled: loading }}
            disabled={loading}
            onPress={() => void selectLanguage(option.id)}
            style={[styles.option, language === option.id && styles.optionSelected]}
          >
            <Text style={[styles.optionText, language === option.id && styles.optionTextSelected]}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {selectionError || error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {selectionError ?? error}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    marginTop: 16,
  },
  label: {
    marginBottom: 8,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  option: {
    minHeight: 40,
    minWidth: 62,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: {
    borderColor: colors.secondary,
    backgroundColor: colors.successSurface,
  },
  optionText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  optionTextSelected: {
    color: colors.secondary,
  },
  error: {
    marginTop: 6,
    color: colors.error,
    fontSize: 12,
  },
});
