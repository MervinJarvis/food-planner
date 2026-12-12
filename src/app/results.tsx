import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { router, useLocalSearchParams } from 'expo-router';
import { INGREDIENT_BY_ID } from '../data/ingredients';
import type { MealType } from '../data/recipes';
import { getIngredientName } from '../data/ingredientTranslations';
import type { AppLanguage } from '../data/ingredientTranslations';
import { hasWeakMatch, isMealType, findDishes, type MatchedRecipe } from '../lib/matchRecipes';
import { formatQuantityAmount } from '../lib/formatSteps';
import { useLanguage } from '../context/LanguageContext';
import { usePantry } from '../context/PantryContext';
import { useProfile } from '../context/ProfileContext';
import {
  convertQuantity,
  formatPantryQuantity,
  getPantryUnit,
  getRecipeDeductionPreview,
} from '../lib/pantry';
import { LanguagePicker } from '../components/LanguagePicker';
import { getAllergyIngredientIds } from '../lib/allergies';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { playHaptic } from '../lib/haptics';
import { useSavedData } from '../context/SavedDataContext';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

const PLAN_MEALS: { id: MealType; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
];

function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseList(value: string | string[] | undefined): string[] {
  const text = Array.isArray(value) ? value[0] : value;
  return text ? text.split(',').filter(Boolean) : [];
}

function formatAccompaniments(items: string[]): string {
  const names = items.map((item) => item.toLowerCase());
  if (names.length < 2) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} or ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

function formatMacro(value: number): string {
  return `${Math.round(value)} g`;
}

function RecipeCard({
  recipe,
  index,
  cooked,
  onCook,
  onAddMissing,
  onStartCooking,
  favorite,
  onToggleFavorite,
  onAddToPlan,
  language,
}: {
  recipe: MatchedRecipe;
  index: number;
  cooked: boolean;
  onCook: () => void;
  onAddMissing: (ingredientId: string) => void;
  onStartCooking: () => void;
  favorite: boolean;
  onToggleFavorite: () => void;
  onAddToPlan: () => void;
  language: AppLanguage;
}) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <Animated.View
      entering={FadeInDown.delay(index * 90).duration(260)}
      style={styles.card}
    >
      <Text style={styles.kicker}>DISH {index + 1}</Text>
      <Text style={styles.dishName}>{recipe.name}</Text>
      <View style={styles.recipeActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: favorite }}
          onPress={onToggleFavorite}
          style={styles.favoriteButton}
        >
          <Text style={styles.favoriteButtonText}>{favorite ? '★ Saved' : '☆ Save'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onAddToPlan}
          style={styles.planButton}
        >
          <Text style={styles.planButtonText}>Add to weekly plan</Text>
        </Pressable>
      </View>
      {recipe.tags.length > 0 ? (
        <View style={styles.tagsRow}>
          {recipe.tags.map((tag) => (
            <View key={tag} style={styles.tag}>
              <Text style={styles.tagText}>{tag}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.dishNutrition}>
        <Text style={styles.dishNutritionTitle}>DISH {index + 1} nutrition per person</Text>
        <Text style={styles.dishNutritionValues}>
          {formatMacro(recipe.nutritionPerServing.carbs)} carbs ·{' '}
          {formatMacro(recipe.nutritionPerServing.protein)} protein ·{' '}
          {formatMacro(recipe.nutritionPerServing.fat)} fat
        </Text>
      </View>
      <View style={styles.matchSummary}>
        <Text style={styles.matchLabel}>You have {Math.round(recipe.matchRatio * 100)}% of the ingredients</Text>
        <View style={styles.matchTrack}>
          <View style={[styles.matchFill, { width: `${Math.round(recipe.matchRatio * 100)}%` }]} />
        </View>
      </View>
      {recipe.missing.length > 0 ? (
        <View style={styles.missingBox}>
          <Text style={styles.missingTitle}>Missing for this recipe</Text>
          <View style={styles.missingChips}>
            {recipe.missing.map((id) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                onPress={() => onAddMissing(id)}
                style={styles.missingChip}
              >
                <Text style={styles.missingChipText}>+ {getIngredientName(id, language)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <Text style={styles.heading}>Ingredients for your servings</Text>
      {recipe.ingredients.map((item) => (
        <View key={item.id} style={styles.ingredientLine}>
          <Text style={[styles.bullet, item.missing && styles.missingBullet]}>
            {item.missing ? '!' : '•'}
          </Text>
          <Text style={[styles.line, item.missing && styles.missingIngredient]}>
            {item.name} - {formatQuantityAmount(item.quantity, item.unit)} · {item.missing
              ? `need more · have ${item.availableLabel}`
              : item.selected
                ? `in pantry · ${item.availableLabel}`
                : item.pantryStaple
                  ? 'pantry staple not tracked'
                  : item.required
                    ? `not selected · have ${item.availableLabel}`
                    : `optional · have ${item.availableLabel}`}
          </Text>
        </View>
      ))}

      <Text style={styles.heading}>How to make it</Text>
      {recipe.steps.map((step, stepIndex) => (
        <View key={`${recipe.id}-step-${stepIndex}`} style={styles.stepRow}>
          <Text style={styles.stepNumber}>{stepIndex + 1}</Text>
          <Text style={styles.step}>{step}</Text>
        </View>
      ))}

      <View style={styles.serveBox}>
        <Text style={styles.serveLabel}>GOOD WITH</Text>
        <Text style={styles.serve}>Serve with {formatAccompaniments(recipe.accompaniments)}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onStartCooking}
        style={styles.cookingModeButton}
      >
        <Text style={styles.cookingModeButtonText}>Start cooking mode</Text>
      </Pressable>
      {cooked ? (
        <Text style={styles.cookedMessage}>Cooked — pantry stock has been updated.</Text>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            disabled={recipe.missing.length > 0}
            onPress={onCook}
            style={[styles.cookButton, recipe.missing.length > 0 && styles.cookButtonDisabled]}
          >
            <Text style={styles.cookButtonText}>
              {recipe.missing.length > 0 ? 'Add missing stock to cook' : 'Cooked this'}
            </Text>
          </Pressable>
          {recipe.missing.length > 0 ? (
            <Text style={styles.cookHint}>Required ingredients need to be in your pantry before stock can be deducted.</Text>
          ) : null}
        </>
      )}
    </Animated.View>
  );
}

export default function ResultsScreen() {
  const { styles } = useThemedStyles(createStyles);
  const { language } = useLanguage();
  const { preferences } = useProfile();
  const {
    pantry,
    loading: pantryLoading,
    error: pantryError,
    consumeRecipe,
    addStock,
    retryLoad,
  } = usePantry();
  const params = useLocalSearchParams<{
    meals?: string | string[];
    ingredients?: string | string[];
    people?: string | string[];
  }>();
  const meals = parseList(params.meals).filter(isMealType);
  const ingredientIds = parseList(params.ingredients).filter((id) => Boolean(INGREDIENT_BY_ID[id]));
  const parsedPeople = Number(Array.isArray(params.people) ? params.people[0] : params.people);
  const [people, setPeople] = useState(
    Number.isInteger(parsedPeople) ? Math.min(12, Math.max(1, parsedPeople)) : 3,
  );
  const [selectedIngredientIds, setSelectedIngredientIds] = useState(ingredientIds);

  const initialDishes = findDishes({
    meals,
    ingredientIds: selectedIngredientIds,
    people,
    pantry,
    allergies: preferences.allergies,
    dietType: preferences.dietType,
    cookingTimeMinutes: preferences.cookingTimeMinutes,
    language,
  });
  const [plannedRecipeIds] = useState(() => initialDishes.map((dish) => dish.id));
  const dishes = findDishes({
    meals,
    ingredientIds: selectedIngredientIds,
    people,
    pantry,
    recipeIds: plannedRecipeIds,
    allergies: preferences.allergies,
    dietType: preferences.dietType,
    cookingTimeMinutes: preferences.cookingTimeMinutes,
    language,
  });
  const hasAllergyFilters = getAllergyIngredientIds(preferences.allergies).size > 0;
  const weakMatch = hasWeakMatch(dishes);
  const [pendingRecipe, setPendingRecipe] = useState<MatchedRecipe | null>(null);
  const [cookedRecipeIds, setCookedRecipeIds] = useState<string[]>([]);
  const [savingCook, setSavingCook] = useState(false);
  const [cookError, setCookError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [selectedPlanDate, setSelectedPlanDate] = useState(() => getLocalDateKey(new Date()));
  const [selectedPlanMeal, setSelectedPlanMeal] = useState<MealType>(
    meals[0] ?? 'dinner',
  );
  const {
    favorites,
    toggleFavorite,
    addPlannedMeal,
  } = useSavedData();
  const planDates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index);
    return {
      key: getLocalDateKey(date),
      label: date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
    };
  });

  const confirmCooked = async () => {
    if (!pendingRecipe) return;
    setSavingCook(true);
    setCookError(null);
    try {
      await consumeRecipe(pendingRecipe.usage);
      void playHaptic('success');
      setCookedRecipeIds((current) => [...current, pendingRecipe.id]);
      setPendingRecipe(null);
    } catch (error) {
      void playHaptic('error');
      setCookError(error instanceof Error ? error.message : 'Pantry stock could not be updated.');
    } finally {
      setSavingCook(false);
    }
  };

  const addMissingIngredient = async (recipe: MatchedRecipe, ingredientId: string) => {
    const usage = recipe.usage.find((item) => item.id === ingredientId);
    if (!usage) return;
    const stock = pantry.find((item) => item.ingredientId === ingredientId);
    const currentInRecipeUnit = stock
      ? convertQuantity(stock.quantity, stock.unit, usage.unit, ingredientId)
      : 0;
    if (currentInRecipeUnit === null) {
      setActionError(`Could not convert the pantry amount for ${getIngredientName(ingredientId, language)}.`);
      return;
    }
    const missingInRecipeUnit = Math.max(0, usage.quantity - currentInRecipeUnit);
    const missingInPantryUnit = convertQuantity(
      missingInRecipeUnit,
      usage.unit,
      getPantryUnit(ingredientId),
      ingredientId,
    );
    if (missingInPantryUnit === null) {
      setActionError(`Could not convert the required amount for ${getIngredientName(ingredientId, language)}.`);
      return;
    }
    if (missingInPantryUnit <= 0) return;

    setActionError(null);
    try {
      await addStock(ingredientId, missingInPantryUnit);
      setSelectedIngredientIds((current) =>
        current.includes(ingredientId) ? current : [...current, ingredientId],
      );
      void playHaptic('success');
    } catch (error) {
      void playHaptic('error');
      setActionError(error instanceof Error ? error.message : 'Missing ingredient could not be added.');
    }
  };

  const saveFavorite = async (recipeId: string) => {
    setActionError(null);
    setSavedMessage(null);
    try {
      await toggleFavorite(recipeId);
      void playHaptic('success');
    } catch (saveError) {
      void playHaptic('error');
      setActionError(saveError instanceof Error ? saveError.message : 'Favorite could not be saved.');
    }
  };

  const addRecipeToPlan = async (recipe: MatchedRecipe) => {
    setActionError(null);
    setSavedMessage(null);
    try {
      await addPlannedMeal({
        recipeId: recipe.id,
        plannedDate: selectedPlanDate,
        mealType: selectedPlanMeal,
        servings: people,
      });
      setSavedMessage(`${recipe.name} added to your weekly plan.`);
      void playHaptic('success');
    } catch (saveError) {
      void playHaptic('error');
      setActionError(saveError instanceof Error ? saveError.message : 'Recipe could not be planned.');
    }
  };

  return (
    <>
    <ScrollView contentContainerStyle={styles.content}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back to meal planner"
        style={styles.back}
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)');
        }}
      >
        <Text style={styles.backText}>←  Edit your ingredients</Text>
      </Pressable>
      <LanguagePicker />

      <Text style={styles.title}>Your meal plan</Text>
      <Text style={styles.subtitle}>
        {meals.length > 0 ? meals.join(' · ') : 'Meal'} · {people} {people === 1 ? 'person' : 'people'}
      </Text>
      <View style={styles.servingsControl}>
        <Text style={styles.servingsLabel}>Servings</Text>
        <View style={styles.servingsStepper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Decrease servings"
            disabled={people <= 1}
            onPress={() => {
              void playHaptic('light');
              setPeople((count) => Math.max(1, count - 1));
            }}
            style={[styles.stepperButton, people <= 1 && styles.stepperButtonDisabled]}
          >
            <Text style={styles.stepperButtonText}>−</Text>
          </Pressable>
          <Text style={styles.servingsValue}>{people}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Increase servings"
            disabled={people >= 12}
            onPress={() => {
              void playHaptic('light');
              setPeople((count) => Math.min(12, count + 1));
            }}
            style={[styles.stepperButton, people >= 12 && styles.stepperButtonDisabled]}
          >
            <Text style={styles.stepperButtonText}>+</Text>
          </Pressable>
        </View>
        <View style={styles.planDateControl}>
          <Text style={styles.servingsLabel}>Plan for</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.planDateRow}>
            {planDates.map((date) => (
              <Pressable
                key={date.key}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedPlanDate === date.key }}
                onPress={() => setSelectedPlanDate(date.key)}
                style={[styles.planDateChip, selectedPlanDate === date.key && styles.planDateChipSelected]}
              >
                <Text style={[styles.planDateChipText, selectedPlanDate === date.key && styles.planDateChipTextSelected]}>
                  {date.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.planMealRow}>
            {PLAN_MEALS.map((meal) => (
              <Pressable
                key={meal.id}
                accessibilityRole="button"
                accessibilityState={{ selected: selectedPlanMeal === meal.id }}
                onPress={() => setSelectedPlanMeal(meal.id)}
                style={[styles.planDateChip, selectedPlanMeal === meal.id && styles.planDateChipSelected]}
              >
                <Text style={[styles.planDateChipText, selectedPlanMeal === meal.id && styles.planDateChipTextSelected]}>
                  {meal.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        {actionError ? <Text style={styles.modalError}>{actionError}</Text> : null}
        {savedMessage ? <Text style={styles.savedMessage}>{savedMessage}</Text> : null}
      </View>
      {actionError ? <Text style={styles.modalError}>{actionError}</Text> : null}
      {hasAllergyFilters ? (
        <Text style={styles.allergyNotice}>
          Recipes containing ingredients in your saved allergy preferences are hidden. Check
          ingredient labels before cooking.
        </Text>
      ) : null}

      {weakMatch ? (
        <View style={styles.weakBox}>
          <Text style={styles.weakTitle}>Not many pantry matches yet</Text>
          <Text style={styles.weakText}>
            These are the closest recipes in our catalog. Missing ingredients are highlighted, so you can decide what to add.
          </Text>
        </View>
      ) : (
        <Text style={styles.intro}>Best matches from the recipes in our collection.</Text>
      )}

      {pantryLoading ? (
        <LoadingSkeleton count={2} />
      ) : null}
      {pantryError ? (
        <View style={styles.pantryError}>
          <Text style={styles.pantryErrorText}>{pantryError}</Text>
          <Pressable accessibilityRole="button" onPress={retryLoad}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
      {!pantryLoading && dishes.length === 0 ? (
        <Text style={styles.empty}>
          {hasAllergyFilters
            ? 'No recipes matched this meal selection after applying your saved allergy preferences.'
            : 'We couldn’t find recipes for that meal selection. Go back and choose breakfast, lunch, or dinner.'}
        </Text>
      ) : null}
      {!pantryLoading ? dishes.map((dish, index) => (
        <RecipeCard
          key={dish.id}
          recipe={dish}
          index={index}
          cooked={cookedRecipeIds.includes(dish.id)}
          onCook={() => setPendingRecipe(dish)}
          onAddMissing={(ingredientId) => void addMissingIngredient(dish, ingredientId)}
          onStartCooking={() => router.push({
            pathname: '/cooking',
            params: { recipe: dish.id, servings: String(people) },
          })}
          favorite={favorites.includes(dish.id)}
          onToggleFavorite={() => void saveFavorite(dish.id)}
          onAddToPlan={() => void addRecipeToPlan(dish)}
          language={language}
        />
      )) : null}

      <Pressable
        accessibilityRole="button"
        style={styles.button}
        onPress={() => router.replace('/(tabs)')}
      >
        <Text style={styles.buttonText}>Plan another meal</Text>
      </Pressable>
    </ScrollView>
    <Modal
      visible={pendingRecipe !== null}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!savingCook) setPendingRecipe(null);
      }}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Update your pantry?</Text>
          <Text style={styles.modalSubtitle}>
            Marking {pendingRecipe?.name ?? 'this recipe'} as cooked will use:
          </Text>
          <ScrollView style={styles.modalList}>
            {pendingRecipe ? getRecipeDeductionPreview(pendingRecipe.usage, pantry).map((item) => {
              const ingredientName = getIngredientName(item.ingredientId, language);
              return (
                <Text key={item.ingredientId} style={styles.modalLine}>
                  {ingredientName}: use {formatPantryQuantity(item.quantity, item.unit, item.ingredientId)} ·{' '}
                  {formatPantryQuantity(item.remaining, item.unit, item.ingredientId)} remaining
                </Text>
              );
            }) : null}
          </ScrollView>
          {cookError ? <Text style={styles.modalError}>{cookError}</Text> : null}
          <View style={styles.modalActions}>
            <Pressable
              accessibilityRole="button"
              disabled={savingCook}
              onPress={() => setPendingRecipe(null)}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={savingCook || pantryLoading}
              onPress={confirmCooked}
              style={[styles.confirmButton, (savingCook || pantryLoading) && styles.cookButtonDisabled]}
            >
              <Text style={styles.confirmButtonText}>{savingCook ? 'Saving…' : 'Confirm cooked'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
    </>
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
  back: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingRight: 12,
  },
  backText: {
    color: colors.secondary,
    fontSize: 15,
    fontWeight: '700',
  },
  title: {
    marginTop: 8,
    color: colors.heading,
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 6,
    color: colors.textSecondary,
    fontSize: 15,
    textTransform: 'capitalize',
  },
  servingsControl: {
    marginTop: 16,
    marginBottom: 8,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  servingsLabel: { color: colors.textSecondary, fontWeight: '700' },
  servingsStepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepperButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  stepperButtonDisabled: { opacity: 0.5 },
  stepperButtonText: { color: colors.primaryText, fontSize: 22, fontWeight: '800' },
  servingsValue: {
    minWidth: 24,
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  intro: {
    marginTop: 12,
    marginBottom: 16,
    color: colors.textSecondary,
    fontSize: 15,
  },
  allergyNotice: {
    marginTop: 12,
    marginBottom: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.errorSurface,
    color: colors.error,
    fontSize: 14,
    lineHeight: 20,
  },
  weakBox: {
    marginTop: 16,
    marginBottom: 16,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningSurface,
  },
  weakTitle: {
    color: colors.warning,
    fontSize: 16,
    fontWeight: '800',
  },
  weakText: {
    marginTop: 4,
    color: colors.earth,
    fontSize: 14,
    lineHeight: 21,
  },
  empty: {
    marginTop: 20,
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
  },
  pantryError: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.errorSurface,
  },
  pantryErrorText: {
    color: colors.error,
    fontSize: 14,
  },
  retryText: {
    marginTop: 8,
    color: colors.secondary,
    fontWeight: '800',
  },
  card: {
    marginBottom: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  kicker: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  dishName: {
    marginTop: 4,
    color: colors.heading,
    fontSize: 23,
    fontWeight: '800',
  },
  recipeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  favoriteButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.warningSurfaceStrong,
  },
  favoriteButtonText: { color: colors.heading, fontWeight: '800' },
  planButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.successSurface,
  },
  planButtonText: { color: colors.secondary, fontWeight: '800' },
  planDateControl: {
    marginBottom: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  planDateRow: { flexDirection: 'row', gap: 8, paddingVertical: 8 },
  planMealRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  planDateChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
  },
  planDateChipSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  planDateChipText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  planDateChipTextSelected: { color: colors.primaryText },
  savedMessage: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.successSurface,
    color: colors.secondary,
  },
  tagsRow: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tag: {
    borderRadius: 999,
    backgroundColor: colors.warningSurfaceStrong,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  tagText: {
    color: colors.heading,
    fontSize: 12,
    fontWeight: '700',
  },
  dishNutrition: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.successSurfaceSubtle,
  },
  dishNutritionTitle: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '800',
  },
  dishNutritionValues: {
    marginTop: 3,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  matchSummary: { marginTop: 12 },
  matchLabel: { color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  matchTrack: {
    height: 8,
    marginTop: 6,
    overflow: 'hidden',
    borderRadius: 4,
    backgroundColor: colors.surfaceMuted,
  },
  matchFill: { height: '100%', borderRadius: 4, backgroundColor: colors.secondary },
  missingBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.errorSurface,
  },
  missingTitle: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '800',
  },
  missingText: {
    marginTop: 2,
    color: colors.error,
    fontSize: 14,
  },
  missingChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  missingChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: 999,
  },
  missingChipText: { color: colors.error, fontSize: 13, fontWeight: '700' },
  heading: {
    marginTop: 18,
    marginBottom: 8,
    color: colors.secondary,
    fontSize: 16,
    fontWeight: '800',
  },
  ingredientLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bullet: {
    width: 14,
    color: colors.secondary,
    fontSize: 16,
    fontWeight: '700',
  },
  missingBullet: {
    color: colors.errorStrong,
  },
  line: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    lineHeight: 23,
  },
  missingIngredient: {
    color: colors.error,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 9,
  },
  stepNumber: {
    width: 24,
    height: 24,
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: colors.successSurface,
    color: colors.secondary,
    textAlign: 'center',
    lineHeight: 24,
    fontSize: 13,
    fontWeight: '800',
  },
  step: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    lineHeight: 23,
  },
  serveBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.warningSurfaceSoft,
  },
  serveLabel: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  serve: {
    marginTop: 3,
    color: colors.accentText,
    fontSize: 15,
    fontWeight: '700',
  },
  cookingModeButton: {
    minHeight: 46,
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: 12,
    backgroundColor: colors.successSurfaceSubtle,
  },
  cookingModeButtonText: { color: colors.secondary, fontSize: 15, fontWeight: '800' },
  cookButton: {
    minHeight: 48,
    marginTop: 14,
    borderRadius: 12,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cookButtonDisabled: {
    backgroundColor: colors.secondaryMuted,
  },
  cookButtonText: {
    color: colors.secondaryText,
    fontSize: 15,
    fontWeight: '800',
  },
  cookHint: {
    marginTop: 6,
    color: colors.error,
    fontSize: 13,
    lineHeight: 18,
  },
  cookedMessage: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.successSurface,
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    padding: 20,
    backgroundColor: 'rgba(25, 20, 15, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '80%',
    padding: 20,
    borderRadius: 18,
    backgroundColor: colors.background,
  },
  modalTitle: {
    color: colors.heading,
    fontSize: 22,
    fontWeight: '800',
  },
  modalSubtitle: {
    marginTop: 8,
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  modalList: {
    marginTop: 12,
    marginBottom: 12,
  },
  modalLine: {
    paddingVertical: 6,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  modalError: {
    marginBottom: 8,
    color: colors.error,
    fontSize: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  cancelButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  confirmButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonText: {
    color: colors.secondaryText,
    fontSize: 14,
    fontWeight: '800',
  },
  button: {
    minHeight: 54,
    marginTop: 4,
    borderRadius: 14,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: colors.secondaryText,
    fontSize: 16,
    fontWeight: '800',
  },
});
