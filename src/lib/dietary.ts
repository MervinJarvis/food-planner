import type { DietType } from '../context/ProfileContext';
import { normalizeAllergyKey } from './allergies';

const MEAT_IDS = new Set(['beef', 'chicken', 'mutton']);
const FISH_IDS = new Set(['fish']);
const EGG_IDS = new Set(['egg']);
const DAIRY_IDS = new Set([
  'butter', 'cheese_slices', 'curd', 'fresh_cream', 'ghee', 'milk', 'paneer', 'health_drinks',
]);
const OTHER_ANIMAL_IDS = new Set(['organic_honey']);

export function isDietAllowed(
  ingredients: readonly { id: string }[],
  dietType: DietType,
): boolean {
  const ids = ingredients.map((ingredient) => ingredient.id);
  const has = (set: ReadonlySet<string>) => ids.some((id) => set.has(id));

  switch (dietType) {
    case 'vegetarian':
      return !has(MEAT_IDS) && !has(FISH_IDS) && !has(EGG_IDS);
    case 'vegan':
      return !has(MEAT_IDS) && !has(FISH_IDS) && !has(EGG_IDS) &&
        !has(DAIRY_IDS) && !has(OTHER_ANIMAL_IDS);
    case 'pescatarian':
      return !has(MEAT_IDS);
    default:
      return true;
  }
}

// Serving suggestions are plain strings in recipes.ts, so tag the risky ones here.
const ACCOMPANIMENT_TRAITS: Record<string, { allergies?: string[]; vegan?: false }> = {
  chapati: { allergies: ['wheatgluten'] },
  parotta: { allergies: ['wheatgluten', 'eggs', 'dairy'], vegan: false },
  raita: { allergies: ['dairy'], vegan: false },
  ghee: { allergies: ['dairy'], vegan: false },
  butter: { allergies: ['dairy'], vegan: false },
};

export function filterAccompaniments(
  accompaniments: readonly string[],
  allergies: readonly string[],
  dietType: DietType,
): string[] {
  const allergyKeys = new Set(allergies.map(normalizeAllergyKey));
  return accompaniments.filter((name) => {
    const traits = ACCOMPANIMENT_TRAITS[name.toLowerCase()];
    if (!traits) return true;
    if (dietType === 'vegan' && traits.vegan === false) return false;
    return !(traits.allergies ?? []).some((key) => allergyKeys.has(key));
  });
}