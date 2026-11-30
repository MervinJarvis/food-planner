import { INGREDIENT_BY_ID } from '../data/ingredients';
import { getIngredientName } from '../data/ingredientTranslations';
import type { AppLanguage } from '../data/ingredientTranslations';
import type { Recipe, RecipeIngredient } from '../data/recipes';

export type ScaledIngredient = RecipeIngredient & {
  name: string;
  quantity: number;
  selected: boolean;
  missing: boolean;
  availableLabel: string;
};

const FRACTION_GLYPHS: Record<number, string> = {
  0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.625: '⅝', 0.75: '¾', 0.875: '⅞',
};

// 0.5 -> "½", 1.25 -> "1¼", 150 -> "150".
function formatNumber(quantity: number): string {
  const whole = Math.floor(quantity);
  const fraction = Math.round((quantity - whole) * 8) / 8;
  if (fraction === 0) return String(whole);
  if (fraction === 1) return String(whole + 1);
  const glyph = FRACTION_GLYPHS[fraction];
  if (!glyph) return String(quantity);
  return whole > 0 ? `${whole}${glyph}` : glyph;
}

export function formatQuantityAmount(
  quantity: number,
  unit: Recipe['ingredients'][number]['unit'],
): string {
  const amount = roundRecipeQuantity(quantity, unit);

  if (unit === 'piece') {
    return `${formatNumber(amount)} ${amount > 1 ? 'pieces' : 'piece'}`;
  }
  if (unit === 'clove') {
    return `${formatNumber(amount)} ${amount === 1 ? 'clove' : 'cloves'}`;
  }
  if (unit === 'leaf') {
    return `${formatNumber(amount)} ${amount === 1 ? 'leaf' : 'leaves'}`;
  }
  return `${formatNumber(amount)} ${unit}`;
}

function pluralize(name: string): string {
  const lowerName = name.toLowerCase();
  const lastWord = lowerName.split(' ').pop() ?? lowerName;
  if (lastWord.endsWith('s')) return lowerName;
  const irregular: Record<string, string> = {
    tomato: 'tomatoes',
    potato: 'potatoes',
    chilli: 'chillies',
    leaf: 'leaves',
  };
  const pluralLastWord = irregular[lastWord] ??
    (lastWord.endsWith('y') ? `${lastWord.slice(0, -1)}ies` : `${lastWord}s`);
  return lowerName.slice(0, lowerName.length - lastWord.length) + pluralLastWord;
}

export function formatQuantity(
  quantity: number,
  unit: Recipe['ingredients'][number]['unit'],
  name: string,
  language: AppLanguage = 'en',
): string {
  const amount = roundRecipeQuantity(quantity, unit);

  if (unit === 'piece') {
    const pieceName = language === 'en' && amount > 1 ? pluralize(name) : name.toLowerCase();
    return `${formatNumber(amount)} ${pieceName}`;
  }
  if (unit === 'clove') {
    return `${formatNumber(amount)} ${amount === 1 ? 'clove' : 'cloves'} of ${name.toLowerCase()}`;
  }
  if (unit === 'leaf') {
    const leafName = language === 'en' && amount > 1 ? pluralize(name) : name.toLowerCase();
    return `${formatNumber(amount)} ${leafName}`;
  }
  if (unit === 'g') {
    return `${formatNumber(amount)} g ${name.toLowerCase()}`;
  }
  return `${formatNumber(amount)} ${unit} ${name.toLowerCase()}`;
}

export function roundRecipeQuantity(
  quantity: number,
  unit: Recipe['ingredients'][number]['unit'],
): number {
  if (unit === 'clove' || unit === 'leaf') return Math.max(1, Math.round(quantity));
  // Half an onion for one person is better than a whole one.
  if (unit === 'piece') return Math.max(0.5, Math.round(quantity * 2) / 2);
  if (unit === 'g') return Math.max(5, Math.round(quantity / 5) * 5);
  return Math.max(0.125, Math.round(quantity * 8) / 8);
}

export function formatSteps(
  recipe: Recipe,
  people: number,
  selectedIds: ReadonlySet<string>,
  language: AppLanguage = 'en',
): string[] {
  const amounts = Object.fromEntries(
    recipe.ingredients.map((ingredient) => {
      const name = getIngredientName(ingredient.id, language);
      return [
        ingredient.id,
        formatQuantity(
          ingredient.qtyPerServing * recipe.baseServings * (people / recipe.baseServings),
          ingredient.unit,
          name,
          language,
        ),
      ];
    }),
  );

  return recipe.steps.map((step) =>
    step.replace(/\{([a-z_]+)\}/g, (token, ingredientId: string) => {
      if (!amounts[ingredientId]) {
        return INGREDIENT_BY_ID[ingredientId]
          ? getIngredientName(ingredientId, language)
          : token;
      }
      if (!selectedIds.has(ingredientId)) {
        const recipeIngredient = recipe.ingredients.find(({ id }) => id === ingredientId);
        if (recipeIngredient && !recipeIngredient.required && !recipeIngredient.pantryStaple) {
          return getIngredientName(ingredientId, language).toLowerCase();
        }
      }
      return amounts[ingredientId];
    }),
  );
}