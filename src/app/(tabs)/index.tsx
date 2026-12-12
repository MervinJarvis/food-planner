import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { router } from 'expo-router';
import type { Ingredient } from '../../data/ingredients';
import type { MealType } from '../../data/recipes';
import { useAuth } from '../../context/AuthContext';
import { usePantry } from '../../context/PantryContext';
import { useProfile } from '../../context/ProfileContext';
import { getConflictingAllergies } from '../../lib/allergies';
import { LanguagePicker } from '../../components/LanguagePicker';
import { useThemedStyles } from '../../context/ThemeContext';
import type { ThemeColors } from '../../theme';
import { QuickGuide, type QuickGuideStep } from '../../components/QuickGuide';
import { ServingsStepper } from '../../components/ServingsStepper';
import { ChoiceChip } from '../../components/ChoiceChip';
import { IngredientPicker } from '../../components/IngredientPicker';

const MEALS: { id: MealType; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
];

const PLAN_GUIDE: QuickGuideStep[] = [
  { title: 'Choose your ingredients', message: 'Search for an ingredient, then select it to add it to this plan.' },
  { title: 'Set servings', message: 'Choose how many people you are cooking for.' },
  { title: 'Find your dishes', message: 'Tap “Find dishes” to see matching South Indian recipes.' },
];

type PlanningWarning = {
  title: string;
  message: string;
  canContinue: boolean;
};

export default function PlanScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { guest, signOut, prepareGuestAccountSignup } = useAuth();
  const { preferences, loading: profileLoading, error: profileError } = useProfile();
  const {
    pantry,
    loading: pantryLoading,
    error: pantryError,
    addStock,
    retryLoad,
  } = usePantry();
  const [meals, setMeals] = useState<MealType[]>(['breakfast']);
  const [selectedIngredients, setSelectedIngredients] = useState<string[] | null>(null);
  const [people, setPeople] = useState(3);
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [ingredientToAdd, setIngredientToAdd] = useState<Ingredient | null>(null);
  const [stockAmount, setStockAmount] = useState('1');
  const [stockError, setStockError] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [savingStock, setSavingStock] = useState(false);
  const [planningWarning, setPlanningWarning] = useState<PlanningWarning | null>(null);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [ingredientSectionY, setIngredientSectionY] = useState(0);
  const [peopleSectionY, setPeopleSectionY] = useState(0);
  const [findDishesY, setFindDishesY] = useState(0);
  const scrollViewRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!refreshing || pantryLoading) return undefined;
    const timeout = setTimeout(() => setRefreshing(false), 0);
    return () => clearTimeout(timeout);
  }, [pantryLoading, refreshing]);

  const ingredientSearchRef = useRef<TextInputInstance>(null);
  const pantryById = useMemo(
    () => new Map(pantry.map((item) => [item.ingredientId, item])),
    [pantry],
  );
  const pantryIngredientIds = pantry.map((item) => item.ingredientId);

  const handleAccountAction = async () => {
    setAccountError(null);
    try {
      if (guest) {
        await prepareGuestAccountSignup();
      } else {
        await signOut();
      }
    } catch (accountError) {
      setAccountError(
        accountError instanceof Error
          ? accountError.message
          : guest
            ? 'Could not open account sign-up.'
            : 'Could not log out.',
      );
    }
  };

  const toggleMeal = (id: MealType) => {
    setMeals((current) =>
      current.includes(id) ? current.filter((meal) => meal !== id) : [...current, id],
    );
  };

  const toggleIngredient = (id: string) => {
    setSelectedIngredients((current) => {
      const selected = current ?? pantryIngredientIds;
      return selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id];
    });
  };

  const openResults = () => {
    const ingredientsToUse = (selectedIngredients ?? pantryIngredientIds)
      .filter((ingredientId) => pantryById.has(ingredientId));
    router.push({
      pathname: '/results',
      params: {
        meals: meals.join(','),
        ingredients: ingredientsToUse.join(','),
        people: String(people),
      },
    });
  };

  const findDishes = () => {
    const selectedIds = selectedIngredients ?? pantryIngredientIds;
    const ingredientsToUse = selectedIds.filter((ingredientId) => pantryById.has(ingredientId));

    if (ingredientsToUse.length === 0) {
      setPlanningWarning({
        title: 'Ingredients needed',
        message: 'Please select ingredients before finding dishes, or add ingredients to your pantry.',
        canContinue: false,
      });
      return;
    }

    const conflictingAllergies = getConflictingAllergies(selectedIds, preferences.allergies);

    if (profileError) {
      setPlanningWarning({
        title: 'Profile preferences unavailable',
        message: 'Saved allergy preferences could not be verified. Review and save your preferences before planning.',
        canContinue: false,
      });
      return;
    }

    if (conflictingAllergies.length > 0) {
      setPlanningWarning({
        title: 'Allergy warning',
        message: `Your profile lists an allergy to ${conflictingAllergies.join(', ')}. Recipes containing those ingredients will be hidden.`,
        canContinue: true,
      });
      return;
    }

    openResults();
  };

  const openQuickGuide = () => {
    setTourStep(0);
    scrollViewRef.current?.scrollTo({
      y: Math.max(0, ingredientSectionY - 16),
      animated: true,
    });
    setTimeout(() => ingredientSearchRef.current?.focus(), 350);
  };

  const moveTourToStep = (step: number) => {
    setTourStep(step);
    const targetY = step === 0
      ? ingredientSectionY
      : step === 1
        ? peopleSectionY
        : findDishesY;
    scrollViewRef.current?.scrollTo({ y: Math.max(0, targetY - 16), animated: true });
  };

  const previousTourStep = () => {
    if (tourStep === null || tourStep === 0) return;
    moveTourToStep(tourStep - 1);
  };

  const nextTourStep = () => {
    if (tourStep === null) return;
    if (tourStep === 2) {
      setTourStep(null);
      return;
    }
    moveTourToStep(tourStep + 1);
  };

  const addSearchIngredientToStock = async () => {
    if (!ingredientToAdd) return;
    const quantity = Number(stockAmount);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setStockError('Enter an amount greater than zero.');
      return;
    }

    setSavingStock(true);
    setStockError(null);
    try {
      await addStock(ingredientToAdd.id, quantity);
      setSelectedIngredients((current) =>
        current === null || current.includes(ingredientToAdd.id)
          ? current
          : [...current, ingredientToAdd.id],
      );
      setIngredientToAdd(null);
      setStockAmount('1');
    } catch (saveError) {
      setStockError(
        saveError instanceof Error ? saveError.message : 'Pantry stock could not be saved.',
      );
    } finally {
      setSavingStock(false);
    }
  };

  return (
    <>
    <ScrollView
      ref={scrollViewRef}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            retryLoad();
          }}
          tintColor={colors.secondary}
        />
      }
    >
      <View style={styles.hero}>
        <View style={styles.heroTopRow}>
          <Text style={styles.eyebrow}>YOUR PANTRY, YOUR PLAN</Text>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open quick guide"
              onPress={openQuickGuide}
              style={styles.quickGuideButton}
            >
              <Text style={styles.quickGuideButtonText}>Quick guide</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={guest ? 'Create account to sync' : 'Log out'}
              onPress={handleAccountAction}
              style={styles.loginButton}
            >
              <Text style={styles.loginButtonText}>
                {guest ? 'Create account' : 'Log out'}
              </Text>
            </Pressable>
          </View>
        </View>
        <Text style={styles.title}>What shall we cook?</Text>
        <Text style={styles.subtitle}>
          Choose a meal and ingredients. We’ll find real recipes from our South Indian collection.
        </Text>
        {accountError ? <Text style={styles.errorText}>{accountError}</Text> : null}
      </View>
      <LanguagePicker />

      <View>
        <Text style={styles.section}>1. Choose a meal</Text>
        <View style={styles.row}>
          {MEALS.map((meal) => (
            <ChoiceChip
              key={meal.id}
              label={meal.label}
              selected={meals.includes(meal.id)}
              onPress={() => toggleMeal(meal.id)}
            />
          ))}
        </View>
      </View>

      <IngredientPicker
        pantry={pantry}
        loading={pantryLoading}
        error={pantryError}
        selectedIngredientIds={selectedIngredients ?? pantryIngredientIds}
        search={ingredientSearch}
        onSearchChange={(text) => {
          setIngredientSearch(text);
          setIngredientToAdd(null);
          setStockError(null);
        }}
        searchRef={ingredientSearchRef}
        ingredientToAdd={ingredientToAdd}
        onSelectToAdd={(ingredient) => {
          setIngredientToAdd(ingredient);
          setStockAmount('1');
          setStockError(null);
        }}
        onCancelAdd={() => {
          setIngredientToAdd(null);
          setStockError(null);
        }}
        amount={stockAmount}
        onAmountChange={setStockAmount}
        saving={savingStock}
        stockError={stockError}
        onAddStock={() => void addSearchIngredientToStock()}
        onRetry={retryLoad}
        onToggleIngredient={toggleIngredient}
        onSectionLayout={setIngredientSectionY}
        highlighted={tourStep === 0}
      />

      <View
        onLayout={(event) => setPeopleSectionY(event.nativeEvent.layout.y)}
        style={tourStep === 1 ? styles.tourHighlight : undefined}
      >
      <Text style={styles.section}>3. How many people?</Text>
      <ServingsStepper value={people} onChange={setPeople} />
      </View>

      <View
        onLayout={(event) => setFindDishesY(event.nativeEvent.layout.y)}
        style={tourStep === 2 ? styles.tourHighlight : undefined}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find dishes"
          disabled={meals.length === 0 || pantryLoading || profileLoading || Boolean(pantryError)}
          style={[styles.button, (meals.length === 0 || pantryLoading || profileLoading || Boolean(pantryError)) && styles.buttonDisabled]}
          onPress={findDishes}
        >
          <Text style={styles.buttonText}>Find dishes</Text>
          <Text style={styles.buttonArrow}>→</Text>
        </Pressable>
      </View>
      <Text style={styles.note}>No AI-generated recipes. Just pantry matches and clear steps.</Text>
    </ScrollView>
    <Modal
      visible={planningWarning !== null}
      transparent
      animationType="fade"
      onRequestClose={() => setPlanningWarning(null)}
    >
      <View style={styles.warningBackdrop}>
        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>{planningWarning?.title}</Text>
          <Text style={styles.warningMessage}>{planningWarning?.message}</Text>
          <View style={styles.warningActions}>
            {planningWarning?.canContinue ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setPlanningWarning(null)}
                style={styles.warningCancelButton}
              >
                <Text style={styles.warningCancelText}>Go back</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const canContinue = planningWarning?.canContinue;
                setPlanningWarning(null);
                if (canContinue) openResults();
              }}
              style={styles.warningContinueButton}
            >
              <Text style={styles.warningContinueText}>
                {planningWarning?.canContinue ? 'Show safe dishes' : 'OK'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
    {tourStep !== null ? (
      <QuickGuide
        step={tourStep}
        steps={PLAN_GUIDE}
        onClose={() => setTourStep(null)}
        onPrevious={previousTourStep}
        onNext={nextTourStep}
      />
    ) : null}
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
  hero: {
    paddingTop: 16,
    paddingBottom: 8,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  loginButton: {
    minHeight: 44,
    minWidth: 76,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginButtonText: {
    color: colors.primaryText,
    fontSize: 15,
    fontWeight: '800',
  },
  title: {
    marginTop: 8,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    color: colors.heading,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 16,
    lineHeight: 24,
    color: colors.textSecondary,
  },
  quickGuideButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickGuideButtonText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: '800',
  },
  tourHighlight: {
    padding: 8,
    marginHorizontal: -8,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 14,
  },
  tourTip: {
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
    backgroundColor: colors.background,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  tourTipHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tourTipStep: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  tourTipClose: {
    color: colors.muted,
    fontSize: 24,
    lineHeight: 24,
  },
  tourTipTitle: {
    marginTop: 4,
    color: colors.heading,
    fontSize: 17,
    fontWeight: '800',
  },
  tourTipMessage: {
    marginTop: 6,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  tourTipActions: {
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  tourTipPrevButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tourTipPrevButtonText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  tourTipPrevButtonDisabled: {
    opacity: 0.45,
  },
  tourTipNextButton: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tourTipNextButtonText: {
    color: colors.secondaryText,
    fontSize: 13,
    fontWeight: '800',
  },
  section: {
    marginTop: 24,
    marginBottom: 12,
    fontSize: 18,
    fontWeight: '700',
    color: colors.secondary,
  },
  categoryBlock: {
    marginBottom: 14,
  },
  category: {
    marginBottom: 8,
    fontSize: 14,
    fontWeight: '700',
    color: colors.heading,
  },
  searchBox: {
    minHeight: 50,
    marginBottom: 16,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  searchIcon: {
    marginRight: 10,
    color: colors.muted,
    fontSize: 24,
  },
  searchInput: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 8,
    color: colors.text,
    fontSize: 16,
  },
  stockAddCard: {
    marginBottom: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  stockAddHeading: {
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stockAddTitle: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '800',
  },
  stockAddCancel: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  stockAddCancelText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: '700',
  },
  stockAddLabel: {
    marginBottom: 5,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  stockAddRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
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
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stockAddButtonDisabled: {
    opacity: 0.55,
  },
  stockAddButtonText: {
    color: colors.primaryText,
    fontSize: 15,
    fontWeight: '800',
  },
  stockAddError: {
    marginTop: 8,
    color: colors.error,
    fontSize: 14,
  },
  clearSearch: {
    width: 32,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearSearchText: {
    color: colors.muted,
    fontSize: 24,
  },
  noSearchResults: {
    marginBottom: 16,
    color: colors.muted,
    fontSize: 15,
  },
  pantryPrompt: {
    marginBottom: 10,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.successSurface,
  },
  managePantryButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
  },
  managePantryText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
  errorBox: {
    marginBottom: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.errorSurface,
  },
  errorText: {
    marginBottom: 6,
    color: colors.error,
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 42,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderAccent,
    backgroundColor: colors.surface,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.text,
    fontSize: 15,
  },
  chipTextSelected: {
    color: colors.primaryText,
    fontWeight: '700',
  },
  peopleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  stepper: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperDisabled: {
    backgroundColor: colors.secondaryMuted,
  },
  stepperText: {
    color: colors.secondaryText,
    fontSize: 24,
    fontWeight: '700',
  },
  peopleCount: {
    minWidth: 24,
    textAlign: 'center',
    color: colors.heading,
    fontSize: 24,
    fontWeight: '800',
  },
  peopleLabel: {
    color: colors.textSecondary,
    fontSize: 16,
  },
  button: {
    minHeight: 56,
    marginTop: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  buttonDisabled: {
    backgroundColor: colors.accentSurface,
  },
  buttonText: {
    color: colors.primaryText,
    fontSize: 17,
    fontWeight: '800',
  },
  buttonArrow: {
    color: colors.primaryText,
    fontSize: 20,
    fontWeight: '700',
  },
  note: {
    marginTop: 14,
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
  },
  warningBackdrop: {
    flex: 1,
    padding: 20,
    backgroundColor: 'rgba(25, 20, 15, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningCard: {
    width: '100%',
    maxWidth: 440,
    padding: 20,
    borderRadius: 18,
    backgroundColor: colors.background,
  },
  warningTitle: {
    color: colors.heading,
    fontSize: 22,
    fontWeight: '800',
  },
  warningMessage: {
    marginTop: 8,
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  warningActions: {
    marginTop: 18,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
  },
  warningCancelButton: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningCancelText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  warningContinueButton: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningContinueText: {
    color: colors.secondaryText,
    fontSize: 14,
    fontWeight: '800',
  },
});
