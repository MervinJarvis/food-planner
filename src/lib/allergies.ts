import { INGREDIENTS } from '../data/ingredients';

// Ingredient ids that are (or usually contain) each allergen. Some ids are not in the
// catalog yet (crab, tofu, ...); they are harmless and ready for when you add them.
const ALLERGEN_INGREDIENT_IDS: Record<string, readonly string[]> = {
  dairy: [
    'butter', 'cheese_slices', 'curd', 'fresh_cream', 'ghee', 'milk', 'paneer', 'health_drinks',
  ],
  egg: ['egg'],
  eggs: ['egg'],
  eggproducts: ['egg'],
  fish: ['fish'],
  peanuts: ['peanuts'],
  sesame: ['gingelly_oil', 'sesame_seeds', 'idli_powder'],
  shellfish: ['crab', 'lobster', 'prawn', 'shrimp', 'shellfish'],
  soy: ['soy', 'soybean', 'soy_sauce', 'tofu'],
  treenuts: ['almonds_other_nuts', 'cashew_nuts'],
  wheatgluten: [
    'bread_packet', 'maida', 'macaroni', 'noodles', 'pasta', 'spaghetti', 'vermicelli',
    'wheat_flour', 'wheat_rava',
    // Semolina / rava is wheat. Oats and health drinks (malt) commonly carry gluten.
    'rava', 'bansi_rava', 'chiroti_rava', 'oats', 'health_drinks',
  ],
};

// Words people type that mean one of the options above.
const ALLERGY_SYNONYMS: Record<string, readonly string[]> = {
  gluten: ['wheatgluten'],
  wheat: ['wheatgluten'],
  milk: ['dairy'],
  lactose: ['dairy'],
  groundnut: ['peanuts'],
  groundnuts: ['peanuts'],
  peanut: ['peanuts'],
  nuts: ['treenuts', 'peanuts'],
  treenut: ['treenuts'],
  prawn: ['shellfish'],
  prawns: ['shellfish'],
  shrimp: ['shellfish'],
};

// Blended or packaged items whose contents vary by brand: never auto-flagged, but the
// UI should ask the person to read the label when they have any allergy saved.
export const LABEL_CHECK_INGREDIENT_IDS: ReadonlySet<string> = new Set([
  'sambar_powder', 'rasam_powder', 'vathakuzhambu_powder', 'curry_masala_powder',
  'biryani_masala_powder', 'biryani_spices_packet', 'chat_masala_powder', 'garam_masala',
  'idli_powder', 'ketchup_or_jam', 'papad', 'idli_dosa_batter', 'instant_rice_sevai', 'poha',
]);

export function normalizeAllergyKey(value: string): string {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
}

function resolveAllergy(allergy: string): Set<string> {
  const normalized = normalizeAllergyKey(allergy);
  const ids = new Set<string>();
  if (!normalized) return ids;

  const keys = [normalized, ...(ALLERGY_SYNONYMS[normalized] ?? [])];
  for (const key of keys) {
    ALLERGEN_INGREDIENT_IDS[key]?.forEach((id) => ids.add(id));
  }
  if (ids.size > 0) return ids;

  // Free text such as "mustard" or "coconut": match every ingredient whose id or name
  // contains it ("Mustard seeds", "Coconut oil"), so nothing is silently ignored.
  if (normalized.length >= 3) {
    for (const ingredient of INGREDIENTS) {
      if (
        normalizeAllergyKey(ingredient.id).includes(normalized) ||
        normalizeAllergyKey(ingredient.name).includes(normalized)
      ) {
        ids.add(ingredient.id);
      }
    }
  }
  return ids;
}

export function getAllergyIngredientIds(allergies: readonly string[]): Set<string> {
  const ingredientIds = new Set<string>();
  for (const allergy of allergies) {
    resolveAllergy(allergy).forEach((id) => ingredientIds.add(id));
  }
  return ingredientIds;
}

// Allergies that match no ingredient at all. Show these to the person: the planner
// cannot filter on them, so they are NOT protected.
export function getUnrecognizedAllergies(allergies: readonly string[]): string[] {
  return allergies.filter((allergy) => resolveAllergy(allergy).size === 0);
}

export function getConflictingAllergies(
  ingredientIds: readonly string[],
  allergies: readonly string[],
): string[] {
  return [...new Set(allergies.filter((allergy) => {
    const allergyIds = resolveAllergy(allergy);
    return ingredientIds.some((id) => allergyIds.has(id));
  }))];
}

export function getLabelCheckIngredientIds(
  ingredientIds: readonly string[],
  allergies: readonly string[],
): string[] {
  if (allergies.length === 0) return [];
  return ingredientIds.filter((id) => LABEL_CHECK_INGREDIENT_IDS.has(id));
}