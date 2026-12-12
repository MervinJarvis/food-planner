import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { RECIPES, type MealType } from '../../data/recipes';
import { getIngredientName } from '../../data/ingredientTranslations';
import { useLanguage } from '../../context/LanguageContext';
import { usePantry } from '../../context/PantryContext';
import { useSavedData, type PlannedMeal } from '../../context/SavedDataContext';
import { useThemedStyles } from '../../context/ThemeContext';
import type { ThemeColors } from '../../theme';
import { convertQuantity, formatPantryQuantity, getPantryUnit } from '../../lib/pantry';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';

const MEALS: { id: MealType; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
];

function getDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getMealKey(entry: PlannedMeal): string {
  return `${entry.plannedDate}:${entry.mealType}:${entry.recipeId}`;
}

export default function SavedScreen() {
  const { styles } = useThemedStyles(createStyles);
  const { language } = useLanguage();
  const { pantry } = usePantry();
  const {
    favorites,
    plan,
    loading,
    error,
    toggleFavorite,
    addPlannedMeal,
    removePlannedMeal,
  } = useSavedData();
  const [selectedDate, setSelectedDate] = useState(() => getDateKey(new Date()));
  const [selectedMeal, setSelectedMeal] = useState<MealType>('dinner');
  const [actionError, setActionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const dates = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index);
    return { key: getDateKey(date), label: date.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }) };
  }), []);
  const weekDateKeys = useMemo(() => new Set(dates.map((date) => date.key)), [dates]);
  const favoriteRecipes = useMemo(
    () => RECIPES.filter((recipe) => favorites.includes(recipe.id)),
    [favorites],
  );
  const sortedPlan = useMemo(
    () => [...plan].sort((a, b) =>
      a.plannedDate.localeCompare(b.plannedDate) ||
      MEALS.findIndex((meal) => meal.id === a.mealType) -
        MEALS.findIndex((meal) => meal.id === b.mealType),
    ),
    [plan],
  );
  const shopping = (() => {
    const totals = new Map<string, { quantity: number; unit: ReturnType<typeof getPantryUnit> }>();
    for (const entry of plan) {
      if (!weekDateKeys.has(entry.plannedDate)) continue;
      const recipe = RECIPES.find((item) => item.id === entry.recipeId);
      if (!recipe) continue;
      for (const ingredient of recipe.ingredients) {
        if (!ingredient.required || ingredient.pantryStaple) continue;
        const unit = getPantryUnit(ingredient.id);
        const quantity = convertQuantity(
          ingredient.qtyPerServing * entry.servings,
          ingredient.unit,
          unit,
          ingredient.id,
        );
        if (quantity === null) {
          return { items: [], error: `Could not convert the planned amount for ${ingredient.id}.` };
        }
        const current = totals.get(ingredient.id);
        totals.set(ingredient.id, { quantity: (current?.quantity ?? 0) + quantity, unit });
      }
    }

    const items: { ingredientId: string; quantity: number; unit: ReturnType<typeof getPantryUnit> }[] = [];
    let shoppingError: string | null = null;
    for (const [ingredientId, total] of totals) {
      const stock = pantry.find((item) => item.ingredientId === ingredientId);
      const available = stock
        ? convertQuantity(stock.quantity, stock.unit, total.unit, ingredientId)
        : 0;
      if (available === null) {
        shoppingError = `Could not convert the pantry amount for ${ingredientId}.`;
        break;
      }
      const quantity = Math.max(0, total.quantity - available);
      if (quantity > 0) items.push({ ingredientId, quantity, unit: total.unit });
    }
    return { items: shoppingError ? [] : items, error: shoppingError };
  })();

  const addFavoriteToPlan = async (recipeId: string) => {
    setActionError(null);
    setMessage(null);
    try {
      await addPlannedMeal({
        recipeId,
        plannedDate: selectedDate,
        mealType: selectedMeal,
        servings: 2,
      });
      setMessage(`Added ${RECIPES.find((recipe) => recipe.id === recipeId)?.name ?? 'recipe'} to your plan.`);
    } catch (saveError) {
      setActionError(saveError instanceof Error ? saveError.message : 'Recipe could not be planned.');
    }
  };

  const handleRemove = async (entry: PlannedMeal) => {
    setActionError(null);
    try {
      await removePlannedMeal(entry);
    } catch (removeError) {
      setActionError(removeError instanceof Error ? removeError.message : 'Planned recipe could not be removed.');
    }
  };

  const handleFavorite = async (recipeId: string) => {
    setActionError(null);
    try {
      await toggleFavorite(recipeId);
    } catch (favoriteError) {
      setActionError(favoriteError instanceof Error ? favoriteError.message : 'Favorite could not be updated.');
    }
  };

  if (loading) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Saved recipes & plans</Text>
        <LoadingSkeleton count={2} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Saved recipes & plans</Text>
      <Text style={styles.subtitle}>Favorites and your next seven days, all in one place.</Text>
      {error || actionError ? <Text style={styles.error}>{actionError ?? error}</Text> : null}
      {message ? <Text style={styles.success}>{message}</Text> : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Choose a day for a favorite</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {dates.map((date) => (
            <Pressable
              key={date.key}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedDate === date.key }}
              onPress={() => setSelectedDate(date.key)}
              style={[styles.chip, selectedDate === date.key && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selectedDate === date.key && styles.chipTextSelected]}>
                {date.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={styles.chipRow}>
          {MEALS.map((meal) => (
            <Pressable
              key={meal.id}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedMeal === meal.id }}
              onPress={() => setSelectedMeal(meal.id)}
              style={[styles.chip, selectedMeal === meal.id && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selectedMeal === meal.id && styles.chipTextSelected]}>
                {meal.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Text style={styles.sectionTitle}>Favorites</Text>
      {favoriteRecipes.length === 0 ? (
        <Text style={styles.empty}>Save a recipe from its results card to see it here.</Text>
      ) : favoriteRecipes.map((recipe) => (
        <View key={recipe.id} style={styles.card}>
          <Text style={styles.recipeName}>{recipe.name}</Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void addFavoriteToPlan(recipe.id)}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Add to plan</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({
                pathname: '/cooking',
                params: { recipe: recipe.id, servings: '2' },
              })}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Cook</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${recipe.name} from favorites`}
              onPress={() => void handleFavorite(recipe.id)}
              style={styles.removeButton}
            >
              <Text style={styles.removeText}>Unfavorite</Text>
            </Pressable>
          </View>
        </View>
      ))}

      <Text style={styles.sectionTitle}>Weekly plan</Text>
      {sortedPlan.length === 0 ? (
        <Text style={styles.empty}>Add recipes from results or favorites to build your week.</Text>
      ) : sortedPlan.map((entry) => {
        const recipe = RECIPES.find((item) => item.id === entry.recipeId);
        if (!recipe) return null;
        return (
          <View key={getMealKey(entry)} style={styles.card}>
            <Text style={styles.planDate}>
              {new Date(`${entry.plannedDate}T12:00:00`).toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              })} · {entry.mealType}
            </Text>
            <Text style={styles.recipeName}>{recipe.name}</Text>
            <Text style={styles.planMeta}>{entry.servings} servings</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleRemove(entry)}
              style={styles.removeButton}
            >
              <Text style={styles.removeText}>Remove from plan</Text>
            </Pressable>
          </View>
        );
      })}

      <Text style={styles.sectionTitle}>Shopping list</Text>
      {shopping.error ? <Text style={styles.error}>{shopping.error}</Text> : null}
      {shopping.items.length === 0 ? (
        <Text style={styles.empty}>No missing ingredients for your planned meals.</Text>
      ) : (
        <View style={styles.card}>
          {shopping.items.map((item) => (
            <Text key={item.ingredientId} style={styles.shoppingItem}>
              • {getIngredientName(item.ingredientId, language)} —{' '}
              {formatPantryQuantity(item.quantity, item.unit, item.ingredientId)}
            </Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 44,
    backgroundColor: colors.background,
  },
  title: { color: colors.heading, fontSize: 28, fontWeight: '800' },
  subtitle: { marginTop: 6, marginBottom: 18, color: colors.textSecondary, lineHeight: 21 },
  section: {
    marginBottom: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  sectionTitle: {
    marginTop: 14,
    marginBottom: 8,
    color: colors.heading,
    fontSize: 19,
    fontWeight: '800',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 6 },
  chip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  chipTextSelected: { color: colors.primaryText },
  card: {
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  recipeName: { color: colors.text, fontSize: 17, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 },
  primaryButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  primaryButtonText: { color: colors.primaryText, fontWeight: '800' },
  secondaryButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.successSurface,
  },
  secondaryButtonText: { color: colors.secondary, fontWeight: '800' },
  removeButton: { marginTop: 8, paddingVertical: 6, alignSelf: 'flex-start' },
  removeText: { color: colors.error, fontWeight: '700' },
  planDate: { color: colors.secondary, fontSize: 13, fontWeight: '800', textTransform: 'capitalize' },
  planMeta: { marginTop: 3, color: colors.muted },
  shoppingItem: { paddingVertical: 5, color: colors.text, lineHeight: 22 },
  empty: { marginBottom: 10, color: colors.textSecondary, lineHeight: 21 },
  error: {
    marginBottom: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.errorSurface,
    color: colors.error,
  },
  success: {
    marginBottom: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.successSurface,
    color: colors.secondary,
  },
});
