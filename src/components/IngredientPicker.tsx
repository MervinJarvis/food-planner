import { useMemo } from 'react';
import type { RefObject } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { router } from 'expo-router';
import { CATEGORIES, INGREDIENTS } from '../data/ingredients';
import {
  getCategoryName,
  getIngredientName,
  getIngredientSearchNames,
} from '../data/ingredientTranslations';
import type { Ingredient } from '../data/ingredients';
import { useLanguage } from '../context/LanguageContext';
import type { PantryStock } from '../lib/pantry';
import { formatPantryAmount, getPantryUnit } from '../lib/pantry';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { ChoiceChip } from './ChoiceChip';
import { LoadingSkeleton } from './LoadingSkeleton';

export function IngredientPicker({
  pantry,
  loading,
  error,
  selectedIngredientIds,
  search,
  onSearchChange,
  searchRef,
  ingredientToAdd,
  onSelectToAdd,
  onCancelAdd,
  amount,
  onAmountChange,
  saving,
  stockError,
  onAddStock,
  onRetry,
  onToggleIngredient,
  onSectionLayout,
  highlighted,
}: {
  pantry: PantryStock[];
  loading: boolean;
  error: string | null;
  selectedIngredientIds: readonly string[];
  search: string;
  onSearchChange: (value: string) => void;
  searchRef: RefObject<TextInputInstance | null>;
  ingredientToAdd: Ingredient | null;
  onSelectToAdd: (ingredient: Ingredient) => void;
  onCancelAdd: () => void;
  amount: string;
  onAmountChange: (value: string) => void;
  saving: boolean;
  stockError: string | null;
  onAddStock: () => void;
  onRetry: () => void;
  onToggleIngredient: (ingredientId: string) => void;
  onSectionLayout: (y: number) => void;
  highlighted: boolean;
}) {
  const { language } = useLanguage();
  const { styles, colors } = useThemedStyles(createStyles);
  const pantryById = useMemo(
    () => new Map(pantry.map((item) => [item.ingredientId, item])),
    [pantry],
  );
  const byCategory = useMemo(() => {
    const groups = new Map(CATEGORIES.map((category) => [category.id, [] as typeof INGREDIENTS]));
    const query = search.trim().toLocaleLowerCase();
    for (const ingredient of INGREDIENTS) {
      if ((pantryById.has(ingredient.id) || query.length > 0) &&
          (!query || getIngredientSearchNames(ingredient.id, language).some((name) =>
            name.toLocaleLowerCase().includes(query),
          ))) {
        groups.get(ingredient.category)?.push(ingredient);
      }
    }
    return CATEGORIES.map((category) => ({
      category,
      items: groups.get(category.id) ?? [],
    })).filter((group) => group.items.length > 0);
  }, [language, pantryById, search]);

  return (
    <View
      onLayout={(event) => onSectionLayout(event.nativeEvent.layout.y)}
      style={highlighted ? styles.tourHighlight : undefined}
    >
      <Text style={styles.section}>2. What ingredients do you have?</Text>
      {loading ? (
        <LoadingSkeleton count={1} />
      ) : error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={onRetry}>
            <Text style={styles.managePantryText}>Try again</Text>
          </Pressable>
        </View>
      ) : pantry.length === 0 ? (
        <View style={styles.pantryPrompt}>
          <Text style={styles.noSearchResults}>Your pantry is empty. Add ingredients to get started.</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.managePantryButton}
            onPress={() => router.push('/(tabs)/pantry')}
          >
            <Text style={styles.managePantryText}>Open pantry</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.searchBox}>
        <Text style={styles.searchIcon}>⌕</Text>
        <TextInput
          ref={searchRef}
          accessibilityLabel="Search ingredients"
          placeholder="Search ingredients"
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          value={search}
          onChangeText={onSearchChange}
          style={styles.searchInput}
        />
        {search.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear ingredient search"
            hitSlop={8}
            onPress={() => onSearchChange('')}
            style={styles.clearSearch}
          >
            <Text style={styles.clearSearchText}>×</Text>
          </Pressable>
        ) : null}
      </View>
      {ingredientToAdd ? (
        <View style={styles.stockAddCard}>
          <View style={styles.stockAddHeading}>
            <Text style={styles.stockAddTitle}>Add {getIngredientName(ingredientToAdd.id, language)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cancel adding ${getIngredientName(ingredientToAdd.id, language)}`}
              onPress={onCancelAdd}
              style={styles.stockAddCancel}
            >
              <Text style={styles.stockAddCancelText}>Cancel</Text>
            </Pressable>
          </View>
          <Text style={styles.stockAddLabel}>Amount ({getPantryUnit(ingredientToAdd.id)})</Text>
          <View style={styles.stockAddRow}>
            <TextInput
              accessibilityLabel={`Amount of ${getIngredientName(ingredientToAdd.id, language)} in ${getPantryUnit(ingredientToAdd.id)}`}
              keyboardType="decimal-pad"
              editable={!saving}
              value={amount}
              onChangeText={onAmountChange}
              style={styles.stockAddInput}
            />
            <Pressable
              accessibilityRole="button"
              disabled={saving || loading || Boolean(error)}
              onPress={onAddStock}
              style={[styles.stockAddButton, (saving || loading || Boolean(error)) && styles.stockAddButtonDisabled]}
            >
              <Text style={styles.stockAddButtonText}>{saving ? 'Saving…' : 'Add stock'}</Text>
            </Pressable>
          </View>
          {stockError ? <Text style={styles.stockAddError}>{stockError}</Text> : null}
        </View>
      ) : null}
      {byCategory.map(({ category, items }) => (
        <View key={category.id} style={styles.categoryBlock}>
          <Text style={styles.category}>{getCategoryName(category.id, language)}</Text>
          <View style={styles.row}>
            {items.map((ingredient) => {
              const stock = pantryById.get(ingredient.id);
              return (
                <ChoiceChip
                  key={ingredient.id}
                  label={stock
                    ? `${getIngredientName(ingredient.id, language)} - ${formatPantryAmount(stock.quantity, stock.unit)}`
                    : `${getIngredientName(ingredient.id, language)} · add to pantry`}
                  selected={Boolean(stock) && selectedIngredientIds.includes(ingredient.id)}
                  onPress={() => stock
                    ? onToggleIngredient(ingredient.id)
                    : onSelectToAdd(ingredient)}
                />
              );
            })}
          </View>
        </View>
      ))}
      {byCategory.length === 0 ? (
        <Text style={styles.noSearchResults}>
          {search.trim().length > 0
            ? 'No ingredients found. Try another name.'
            : pantry.length === 0
              ? 'Add ingredients in Pantry to plan with your stock.'
              : 'No pantry ingredients found. Try another name.'}
        </Text>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  tourHighlight: {
    padding: 8,
    marginHorizontal: -8,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 14,
  },
  section: { marginTop: 24, marginBottom: 10, color: colors.heading, fontSize: 18, fontWeight: '800' },
  errorBox: { marginVertical: 10, padding: 12, borderRadius: 10, backgroundColor: colors.errorSurface },
  errorText: { color: colors.error },
  managePantryText: { marginTop: 8, color: colors.secondary, fontWeight: '800' },
  pantryPrompt: { padding: 14, borderRadius: 12, backgroundColor: colors.warningSurface },
  noSearchResults: { marginVertical: 10, color: colors.muted, fontSize: 14 },
  managePantryButton: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' },
  searchBox: {
    minHeight: 48,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  searchIcon: { marginRight: 8, color: colors.secondary, fontSize: 20 },
  searchInput: { minHeight: 46, flex: 1, color: colors.text, fontSize: 15 },
  clearSearch: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  clearSearchText: { color: colors.muted, fontSize: 22 },
  stockAddCard: {
    marginTop: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  stockAddHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stockAddTitle: { color: colors.heading, fontWeight: '800' },
  stockAddCancel: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 8 },
  stockAddCancelText: { color: colors.error, fontWeight: '700' },
  stockAddLabel: { marginTop: 8, marginBottom: 6, color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  stockAddRow: { flexDirection: 'row', gap: 10 },
  stockAddInput: {
    minHeight: 48,
    flex: 1,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
  },
  stockAddButton: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  stockAddButtonDisabled: { opacity: 0.55 },
  stockAddButtonText: { color: colors.primaryText, fontSize: 15, fontWeight: '800' },
  stockAddError: { marginTop: 8, color: colors.error, fontSize: 13 },
  categoryBlock: { marginTop: 14 },
  category: { marginBottom: 8, color: colors.secondary, fontSize: 14, fontWeight: '800' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
