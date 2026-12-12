import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MealType } from '../data/recipes';
import { RECIPES } from '../data/recipes';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';

const GUEST_SAVED_DATA_KEY = '@food-planner/guest-saved-data';

export type PlannedMeal = {
  recipeId: string;
  plannedDate: string;
  mealType: MealType;
  servings: number;
};

type SavedData = {
  favorites: string[];
  plan: PlannedMeal[];
};

type SavedDataContextValue = SavedData & {
  loading: boolean;
  error: string | null;
  toggleFavorite: (recipeId: string) => Promise<void>;
  addPlannedMeal: (entry: PlannedMeal) => Promise<void>;
  removePlannedMeal: (entry: PlannedMeal) => Promise<void>;
};

const EMPTY_SAVED_DATA: SavedData = { favorites: [], plan: [] };
const VALID_RECIPE_IDS = new Set(RECIPES.map((recipe) => recipe.id));
const VALID_MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner']);
const SavedDataContext = createContext<SavedDataContextValue | null>(null);

function isPlannedMeal(value: unknown): value is PlannedMeal {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.recipeId === 'string' &&
    VALID_RECIPE_IDS.has(entry.recipeId) &&
    typeof entry.plannedDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.plannedDate) &&
    typeof entry.mealType === 'string' &&
    VALID_MEAL_TYPES.has(entry.mealType as MealType) &&
    typeof entry.servings === 'number' &&
    Number.isInteger(entry.servings) &&
    entry.servings >= 1 &&
    entry.servings <= 12;
}

function parseSavedData(value: string | null): SavedData {
  if (value === null) return EMPTY_SAVED_DATA;
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Saved favorites and meal plans are invalid.');
  }
  const data = parsed as Record<string, unknown>;
  if (!Array.isArray(data.favorites) || !Array.isArray(data.plan)) {
    throw new Error('Saved favorites and meal plans are invalid.');
  }
  return {
    favorites: [...new Set(data.favorites.filter(
      (id): id is string => typeof id === 'string' && VALID_RECIPE_IDS.has(id),
    ))],
    plan: data.plan.filter(isPlannedMeal),
  };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Saved data could not be updated.';
}

export function SavedDataProvider({ children }: PropsWithChildren) {
  const { user, guest, loading: authLoading, accountSetupPending } = useAuth();
  const [data, setData] = useState<SavedData>(EMPTY_SAVED_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dataRef = useRef(data);
  const ownerRef = useRef<string | null>(null);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const ownerId = user?.id ?? (guest ? 'guest' : null);

  const replaceData = useCallback((next: SavedData) => {
    dataRef.current = next;
    setData(next);
  }, []);

  useEffect(() => {
    let active = true;
    ownerRef.current = ownerId;
    if (authLoading || accountSetupPending) return () => { active = false; };

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        let next = EMPTY_SAVED_DATA;
        if (user) {
          if (!supabase) throw new Error('Supabase is not configured.');
          const [favoriteResult, planResult] = await Promise.all([
            supabase.from('recipe_favorites').select('recipe_id'),
            supabase.from('weekly_meal_plan').select('recipe_id, planned_date, meal_type, servings'),
          ]);
          if (favoriteResult.error) throw favoriteResult.error;
          if (planResult.error) throw planResult.error;
          next = {
            favorites: (favoriteResult.data ?? [])
              .map((row) => row.recipe_id)
              .filter((id) => VALID_RECIPE_IDS.has(id)),
            plan: (planResult.data ?? []).flatMap((row) => {
              const entry = {
                recipeId: row.recipe_id,
                plannedDate: row.planned_date,
                mealType: row.meal_type,
                servings: row.servings,
              };
              return isPlannedMeal(entry) ? [entry] : [];
            }),
          };
        } else if (guest) {
          next = parseSavedData(await AsyncStorage.getItem(GUEST_SAVED_DATA_KEY));
        }
        if (active && ownerRef.current === ownerId) replaceData(next);
      } catch (loadError) {
        if (active) setError(getErrorMessage(loadError));
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [accountSetupPending, authLoading, guest, ownerId, replaceData, user]);

  const enqueueWrite = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const result = writeQueue.current.then(operation);
    writeQueue.current = result.then(() => undefined, () => undefined);
    return result;
  }, []);

  const persist = useCallback((next: SavedData) => {
    if (!ownerId) throw new Error('Sign in or continue as a guest to save recipes.');
    if (ownerRef.current !== ownerId) throw new Error('Your account changed. Please try again.');
    if (guest) {
      return AsyncStorage.setItem(GUEST_SAVED_DATA_KEY, JSON.stringify(next));
    }
    if (!user || !supabase) throw new Error('Supabase is not configured.');
    return Promise.resolve();
  }, [guest, ownerId, user]);

  const toggleFavorite = useCallback(async (recipeId: string) => {
    if (!VALID_RECIPE_IDS.has(recipeId)) throw new Error('Choose a valid recipe.');
    await enqueueWrite(async () => {
      const current = dataRef.current;
      const removing = current.favorites.includes(recipeId);
      const next = {
        ...current,
        favorites: removing
          ? current.favorites.filter((id) => id !== recipeId)
          : [...current.favorites, recipeId],
      };
      setError(null);
      try {
        await persist(next);
        if (!guest && user && supabase) {
          const result = removing
            ? await supabase.from('recipe_favorites').delete().eq('recipe_id', recipeId)
            : await supabase.from('recipe_favorites').upsert(
              { user_id: user.id, recipe_id: recipeId },
              { onConflict: 'user_id,recipe_id' },
            );
          if (result.error) throw result.error;
        }
        replaceData(next);
      } catch (writeError) {
        setError(getErrorMessage(writeError));
        throw writeError instanceof Error ? writeError : new Error(getErrorMessage(writeError));
      }
    });
  }, [enqueueWrite, guest, persist, replaceData, user]);

  const addPlannedMeal = useCallback(async (entry: PlannedMeal) => {
    if (!isPlannedMeal(entry)) throw new Error('Choose a valid recipe, date, and serving count.');
    await enqueueWrite(async () => {
      const current = dataRef.current;
      const next = {
        ...current,
        plan: [
          ...current.plan.filter((item) =>
            !(item.recipeId === entry.recipeId &&
              item.plannedDate === entry.plannedDate &&
              item.mealType === entry.mealType),
          ),
          entry,
        ].sort((a, b) => a.plannedDate.localeCompare(b.plannedDate)),
      };
      setError(null);
      try {
        await persist(next);
        if (!guest && user && supabase) {
          const { error: writeError } = await supabase.from('weekly_meal_plan').upsert(
            {
              user_id: user.id,
              recipe_id: entry.recipeId,
              planned_date: entry.plannedDate,
              meal_type: entry.mealType,
              servings: entry.servings,
            },
            { onConflict: 'user_id,recipe_id,planned_date,meal_type' },
          );
          if (writeError) throw writeError;
        }
        replaceData(next);
      } catch (writeError) {
        setError(getErrorMessage(writeError));
        throw writeError instanceof Error ? writeError : new Error(getErrorMessage(writeError));
      }
    });
  }, [enqueueWrite, guest, persist, replaceData, user]);

  const removePlannedMeal = useCallback(async (entry: PlannedMeal) => {
    await enqueueWrite(async () => {
      const current = dataRef.current;
      const next = {
        ...current,
        plan: current.plan.filter((item) =>
          !(item.recipeId === entry.recipeId &&
            item.plannedDate === entry.plannedDate &&
            item.mealType === entry.mealType),
        ),
      };
      setError(null);
      try {
        await persist(next);
        if (!guest && user && supabase) {
          const { error: writeError } = await supabase.from('weekly_meal_plan')
            .delete()
            .eq('recipe_id', entry.recipeId)
            .eq('planned_date', entry.plannedDate)
            .eq('meal_type', entry.mealType);
          if (writeError) throw writeError;
        }
        replaceData(next);
      } catch (writeError) {
        setError(getErrorMessage(writeError));
        throw writeError instanceof Error ? writeError : new Error(getErrorMessage(writeError));
      }
    });
  }, [enqueueWrite, guest, persist, replaceData, user]);

  const value = useMemo(
    () => ({
      ...data,
      loading: loading || authLoading || accountSetupPending,
      error,
      toggleFavorite,
      addPlannedMeal,
      removePlannedMeal,
    }),
    [accountSetupPending, addPlannedMeal, authLoading, data, error, loading, removePlannedMeal, toggleFavorite],
  );
  return <SavedDataContext.Provider value={value}>{children}</SavedDataContext.Provider>;
}

export function useSavedData(): SavedDataContextValue {
  const context = useContext(SavedDataContext);
  if (!context) throw new Error('useSavedData must be used within a SavedDataProvider.');
  return context;
}
