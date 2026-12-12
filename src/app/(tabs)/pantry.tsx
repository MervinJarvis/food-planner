import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { CATEGORIES, INGREDIENTS } from '../../data/ingredients';
import {
  getCategoryName,
  getIngredientName,
  getIngredientSearchNames,
} from '../../data/ingredientTranslations';
import type { Ingredient } from '../../data/ingredients';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePantry } from '../../context/PantryContext';
import { formatPantryQuantity, getPantryUnit } from '../../lib/pantry';
import { LanguagePicker } from '../../components/LanguagePicker';
import { useThemedStyles } from '../../context/ThemeContext';
import type { ThemeColors } from '../../theme';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { SwipeToRemove } from '../../components/SwipeToRemove';
import { UndoToast } from '../../components/UndoToast';
import { playHaptic } from '../../lib/haptics';
import { QuickGuide, type QuickGuideStep } from '../../components/QuickGuide';

const PANTRY_GUIDE: QuickGuideStep[] = [
  { title: 'Find an ingredient', message: 'Search for an ingredient, then tap a suggestion to select it.' },
  { title: 'Add an amount', message: 'Enter the amount in the ingredient’s unit and tap Add stock.' },
  { title: 'Manage your stock', message: 'Use plus or minus to adjust quantities, or swipe a row to remove it. Cooking updates stock.' },
];

function QuantityButton({
  label,
  accessibilityLabel,
  onPress,
  disabled = false,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        void playHaptic('light');
        onPress();
      }}
      style={[styles.quantityButton, disabled && styles.quantityButtonDisabled]}
    >
      <Text style={styles.quantityButtonText}>{label}</Text>
    </Pressable>
  );
}

export default function PantryScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { language } = useLanguage();
  const {
    guest,
    signOut,
    prepareGuestAccountSignup,
  } = useAuth();
  const {
    pantry,
    loading,
    error,
    addStock,
    setStock,
    removeStock,
    retryLoad,
  } = usePantry();
  const [search, setSearch] = useState('');
  const [selectedIngredient, setSelectedIngredient] = useState<Ingredient | null>(null);
  const [amount, setAmount] = useState('1');
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [undoAction, setUndoAction] = useState<{
    ingredientId: string;
    quantity: number | null;
    label: string;
  } | null>(null);
  const [addSectionY, setAddSectionY] = useState(0);
  const [stockSectionY, setStockSectionY] = useState(0);
  const scrollViewRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!undoAction) return undefined;
    const timeout = setTimeout(() => setUndoAction(null), 5000);
    return () => clearTimeout(timeout);
  }, [undoAction]);

  useEffect(() => {
    if (!refreshing || loading) return undefined;
    const timeout = setTimeout(() => setRefreshing(false), 0);
    return () => clearTimeout(timeout);
  }, [loading, refreshing]);

  const openQuickGuide = () => {
    setTourStep(0);
    scrollViewRef.current?.scrollTo({ y: Math.max(0, addSectionY - 16), animated: true });
  };

  const advanceTour = () => {
    if (tourStep === null) return;
    if (tourStep < 2) {
      const nextStep = tourStep + 1;
      setTourStep(nextStep);
      const nextY = nextStep === 2 ? stockSectionY : addSectionY;
      scrollViewRef.current?.scrollTo({ y: Math.max(0, nextY - 16), animated: true });
    } else {
      setTourStep(null);
    }
  };

  const previousTour = () => {
    if (tourStep === null || tourStep === 0) return;
    const previousStep = tourStep - 1;
    setTourStep(previousStep);
    const previousY = previousStep === 2 ? stockSectionY : addSectionY;
    scrollViewRef.current?.scrollTo({ y: Math.max(0, previousY - 16), animated: true });
  };

  const handleAccountAction = async (action: () => Promise<void>) => {
    setActionError(null);
    try {
      await action();
    } catch (actionFailure) {
      setActionError(
        actionFailure instanceof Error ? actionFailure.message : 'Account action could not be completed.',
      );
    }
  };

  const matches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return INGREDIENTS.filter((ingredient) =>
      getIngredientSearchNames(ingredient.id, language).some((name) =>
        name.toLocaleLowerCase().includes(query),
      ),
    ).slice(0, 8);
  }, [language, search]);

  const pantryByCategory = useMemo(() => {
    const stockById = new Map(pantry.map((item) => [item.ingredientId, item]));
    return CATEGORIES.map((category) => ({
      category,
      items: INGREDIENTS.flatMap((ingredient) => {
        if (ingredient.category !== category.id) return [];
        const stock = stockById.get(ingredient.id);
        return stock ? [{ ingredient, stock }] : [];
      }),
    })).filter((group) => group.items.length > 0);
  }, [pantry]);

  const addIngredient = async () => {
    if (!selectedIngredient) {
      setActionError('Choose an ingredient to add.');
      return;
    }
    const quantity = Number(amount);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setActionError('Enter an amount greater than zero.');
      return;
    }

    const previousQuantity = pantry.find((item) => item.ingredientId === selectedIngredient.id)?.quantity ?? null;
    setSaving(true);
    setActionError(null);
    try {
      await addStock(selectedIngredient.id, quantity);
      setUndoAction({
        ingredientId: selectedIngredient.id,
        quantity: previousQuantity,
        label: `Added ${formatPantryQuantity(quantity, getPantryUnit(selectedIngredient.id), selectedIngredient.id)}`,
      });
      setSelectedIngredient(null);
      setSearch('');
      setAmount('1');
    } catch (saveError) {
      void playHaptic('error');
      setActionError(saveError instanceof Error ? saveError.message : 'Pantry stock could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const adjustStock = async (ingredientId: string, quantity: number) => {
    const previousQuantity = pantry.find((item) => item.ingredientId === ingredientId)?.quantity ?? null;
    setActionError(null);
    try {
      await setStock(ingredientId, quantity);
      setUndoAction({
        ingredientId,
        quantity: previousQuantity,
        label: `Updated ${getIngredientName(ingredientId, language)}`,
      });
    } catch (saveError) {
      void playHaptic('error');
      setActionError(saveError instanceof Error ? saveError.message : 'Pantry stock could not be saved.');
    }
  };

  const deleteStock = async (ingredientId: string) => {
    const previousQuantity = pantry.find((item) => item.ingredientId === ingredientId)?.quantity ?? null;
    setActionError(null);
    try {
      await removeStock(ingredientId);
      setUndoAction({
        ingredientId,
        quantity: previousQuantity,
        label: `Removed ${getIngredientName(ingredientId, language)}`,
      });
    } catch (saveError) {
      void playHaptic('error');
      setActionError(saveError instanceof Error ? saveError.message : 'Pantry item could not be removed.');
    }
  };

  const undoPantryChange = async () => {
    if (!undoAction) return;
    setActionError(null);
    try {
      if (undoAction.quantity === null) await removeStock(undoAction.ingredientId);
      else await setStock(undoAction.ingredientId, undoAction.quantity);
      setUndoAction(null);
      void playHaptic('success');
    } catch (undoError) {
      void playHaptic('error');
      setActionError(undoError instanceof Error ? undoError.message : 'Pantry change could not be undone.');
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
          <Text style={styles.eyebrow}>YOUR KITCHEN STOCK</Text>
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
              onPress={() => handleAccountAction(
                guest ? prepareGuestAccountSignup : signOut,
              )}
              style={styles.loginButton}
            >
              <Text style={styles.loginButtonText}>
                {guest ? 'Create account' : 'Log out'}
              </Text>
            </Pressable>
          </View>
        </View>
        <Text style={styles.title}>Pantry</Text>
        <Text style={styles.subtitle}>
          Keep track of what you have. Cooking a recipe will subtract its ingredients from here.
        </Text>
        {guest ? (
          <Text style={styles.guestNotice}>Guest mode · saved only on this device</Text>
        ) : null}
      </View>
      <LanguagePicker />

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={retryLoad}>
            <Text style={styles.retryText}>Try loading again</Text>
          </Pressable>
        </View>
      ) : null}
      {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}

      <View
        onLayout={(event) => setAddSectionY(event.nativeEvent.layout.y)}
        style={tourStep === 0 || tourStep === 1 ? styles.tourHighlight : undefined}
      >
      <Text style={styles.section}>Add ingredients</Text>
      <TextInput
        accessibilityLabel="Search pantry ingredients"
        placeholder="Search ingredients"
        placeholderTextColor={colors.muted}
        value={search}
        onChangeText={(text) => {
          setSearch(text);
          setSelectedIngredient(null);
        }}
        style={styles.input}
      />
      {search.trim().length > 0 && !selectedIngredient ? (
        <View style={styles.suggestions}>
          {matches.length > 0 ? matches.map((ingredient) => (
            <Pressable
              key={ingredient.id}
              accessibilityRole="button"
              onPress={() => {
                setSelectedIngredient(ingredient);
              setSearch(getIngredientName(ingredient.id, language));
              }}
              style={styles.suggestion}
            >
              <Text style={styles.suggestionText}>{getIngredientName(ingredient.id, language)}</Text>
              <Text style={styles.suggestionUnit}>{getPantryUnit(ingredient.id)}</Text>
            </Pressable>
          )) : (
            <Text style={styles.noMatches}>No ingredients found.</Text>
          )}
        </View>
      ) : null}

      {selectedIngredient ? (
        <View style={styles.addRow}>
          <View style={styles.amountField}>
            <Text style={styles.fieldLabel}>Amount ({getPantryUnit(selectedIngredient.id)})</Text>
            <TextInput
              accessibilityLabel={`Amount in ${getPantryUnit(selectedIngredient.id)}`}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
              style={styles.amountInput}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={saving || loading || Boolean(error)}
            onPress={addIngredient}
            style={[styles.addButton, (saving || loading || Boolean(error)) && styles.buttonDisabled]}
          >
            <Text style={styles.addButtonText}>{saving ? 'Saving…' : 'Add stock'}</Text>
          </Pressable>
        </View>
      ) : null}
      </View>

      <View
        onLayout={(event) => setStockSectionY(event.nativeEvent.layout.y)}
        style={[styles.inventoryHeading, tourStep === 2 && styles.tourHighlight]}
      >
        <Text style={styles.section}>Your stock</Text>
        <Text style={styles.itemCount}>{pantry.length} {pantry.length === 1 ? 'item' : 'items'}</Text>
      </View>
      {loading ? (
        <LoadingSkeleton count={2} />
      ) : pantry.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Nothing in your pantry yet</Text>
          <Text style={styles.empty}>Search above to add your first ingredient.</Text>
        </View>
      ) : pantryByCategory.map(({ category, items }) => (
        <View key={category.id} style={styles.categoryBlock}>
          <Text style={styles.category}>{getCategoryName(category.id, language)}</Text>
          {items.map(({ ingredient, stock }) => {
            const step = stock.unit === 'piece' || stock.unit === 'clove' || stock.unit === 'leaf'
              ? 1
              : stock.unit === 'g'
                ? 100
                : stock.unit === 'kg'
                  ? 0.1
                  : stock.unit === 'oz'
                    ? 0.25
                    : 0.5;

            return (
              <SwipeToRemove
                key={stock.ingredientId}
                onRemove={() => void deleteStock(stock.ingredientId)}
              >
                <View style={styles.stockCard}>
                  <View style={styles.stockInfo}>
                    <Text style={styles.stockName}>{getIngredientName(ingredient.id, language)}</Text>
                    <Text style={styles.stockAmount}>
                      {formatPantryQuantity(stock.quantity, stock.unit, stock.ingredientId)}
                    </Text>
                  </View>
                  <View style={styles.stockActions}>
                    <QuantityButton
                      label="−"
                      accessibilityLabel={`Remove ${step} ${stock.unit} of ${getIngredientName(ingredient.id, language)}`}
                      disabled={stock.quantity < step}
                      onPress={() => adjustStock(
                        stock.ingredientId,
                        Math.max(0, stock.quantity - step),
                      )}
                    />
                    <QuantityButton
                      label="+"
                      accessibilityLabel={`Add ${step} ${stock.unit} of ${getIngredientName(ingredient.id, language)}`}
                      onPress={() => adjustStock(stock.ingredientId, stock.quantity + step)}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${getIngredientName(ingredient.id, language)} from pantry`}
                      onPress={() => void deleteStock(stock.ingredientId)}
                      style={styles.removeButton}
                    >
                      <Text style={styles.removeText}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              </SwipeToRemove>
            );
          })}
        </View>
      ))}
    </ScrollView>
    {tourStep !== null ? (
      <QuickGuide
        step={tourStep}
        steps={PANTRY_GUIDE}
        onClose={() => setTourStep(null)}
        onPrevious={previousTour}
        onNext={advanceTour}
      />
    ) : null}
    {undoAction ? (
      <UndoToast
        message={undoAction.label}
        onUndo={() => void undoPantryChange()}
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
    paddingBottom: 36,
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
  title: {
    marginTop: 8,
    color: colors.heading,
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 8,
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
  },
  section: {
    marginTop: 24,
    marginBottom: 12,
    color: colors.secondary,
    fontSize: 18,
    fontWeight: '800',
  },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
  },
  suggestions: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  suggestion: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceRaised,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  suggestionText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  suggestionUnit: {
    color: colors.muted,
    fontSize: 13,
  },
  noMatches: {
    padding: 14,
    color: colors.muted,
  },
  addRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  amountField: {
    flex: 1,
  },
  fieldLabel: {
    marginBottom: 5,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  amountInput: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
  },
  addButton: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {
    color: colors.primaryText,
    fontSize: 15,
    fontWeight: '800',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  inventoryHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryBlock: {
    marginBottom: 8,
  },
  category: {
    marginBottom: 8,
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  itemCount: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 14,
  },
  stockCard: {
    minHeight: 76,
    marginBottom: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stockInfo: {
    flex: 1,
  },
  stockName: {
    color: colors.heading,
    fontSize: 16,
    fontWeight: '800',
  },
  stockAmount: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 14,
  },
  stockActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quantityButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.successSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantityButtonDisabled: {
    opacity: 0.4,
  },
  quantityButtonText: {
    color: colors.secondary,
    fontSize: 20,
    fontWeight: '800',
  },
  removeButton: {
    minHeight: 36,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  removeText: {
    color: colors.error,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.successSurface,
  },
  emptyTitle: {
    color: colors.secondary,
    fontSize: 16,
    fontWeight: '800',
  },
  empty: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 14,
  },
  errorBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.errorSurface,
  },
  errorText: {
    color: colors.error,
    fontSize: 14,
  },
  retryText: {
    marginTop: 8,
    color: colors.secondary,
    fontWeight: '800',
  },
  guestNotice: {
    marginTop: 10,
    color: colors.muted,
    fontSize: 14,
    fontWeight: '700',
  },
  actionError: {
    marginTop: 10,
    color: colors.error,
    fontSize: 14,
  },
});
