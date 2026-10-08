import { foodById } from '@/data/foods';
import { meatIds, proteinFamily } from './food-policy';
import type { Dish, Ingredient, Preferences, Recipe } from './types';

const names: Record<string, string> = { 'chicken-breast': '鸡胸肉', 'chicken-thigh': '鸡腿肉', pork: '猪肉', tenderloin: '里脊', beef: '牛肉', basa: '巴沙鱼', sole: '龙利鱼', shrimp: '虾仁', salmon: '三文鱼' };
const ingredients = (pairs: [string, number][]): Ingredient[] => pairs.map(([foodId, grams]) => ({ foodId, grams }));
function meatDish(id: string, flavor: string, grams: number): Dish {
  const seasonings: Record<string, [string, number][]> = {
    '黑椒': [['black-pepper', 1]], '番茄': [['tomato', 75]], '咖喱': [['curry', 2]],
    '酸辣': [['vinegar', 5], ['chili', 1]], '辣': [['chili', 1]], '蒜香': [['garlic', 5]],
    '日式': [['soy-sauce', 5]], '韩式': [['soy-sauce', 5], ['chili', 1]], '清淡': [],
  };
  const name = `${flavor === '清淡' ? '清炒' : flavor}${names[id]}`;
  return { id: `${flavor}-${id}`, name, kind: 'meat', ingredients: ingredients([[id, grams], ...(seasonings[flavor] ?? []), ['oil', 4], ['salt', 1]]), instructions: [`${foodById[id].name}按清单分量切块或切片，生熟砧板分开。`, `使用该菜分配的油盐${flavor === '清淡' ? '' : `及${flavor}调味料`}烹熟，分装备用。`] };
}
const sides: Dish[] = [
  { id: 'cabbage-side', name: '清炒白菜', kind: 'vegetable', ingredients: ingredients([['cabbage', 200], ['oil', 3], ['salt', 1]]), instructions: ['白菜洗净切段，用分配的油盐炒熟。'] },
  { id: 'bokchoy-side', name: '清炒上海青', kind: 'vegetable', ingredients: ingredients([['bok-choy', 200], ['oil', 3], ['salt', 1]]), instructions: ['上海青洗净沥干，分批炒熟。'] },
  { id: 'broccoli-side', name: '清炒西兰花', kind: 'vegetable', ingredients: ingredients([['broccoli', 200], ['oil', 3], ['salt', 1]]), instructions: ['西兰花洗净分小朵，焯水后用分配的油盐炒匀。'] },
  { id: 'carrot-side', name: '胡萝卜炒白菜', kind: 'vegetable', ingredients: ingredients([['carrot', 75], ['cabbage', 125], ['oil', 3], ['salt', 1]]), instructions: ['胡萝卜切丝、白菜切段，先炒胡萝卜再加入白菜。'] },
  { id: 'cucumber-side', name: '凉拌黄瓜', kind: 'vegetable', ingredients: ingredients([['cucumber', 200], ['soy-sauce', 5], ['vinegar', 5]]), instructions: ['黄瓜洗净拍碎，用分配的生抽和醋拌匀，和热菜分开保存。'] },
];
export function lunchMeatCount(p: Preferences, day: number): number {
  return p.lunchComposition === 'double' ? 2 : p.lunchComposition === 'single' ? 1 : day % 2 === 0 ? 1 : 2;
}
export function mainProteinIds(r: Recipe): string[] {
  return [...new Set(r.ingredients.filter(i => meatIds.has(i.foodId)).map(i => i.foodId))];
}
export function composeLunchRecipes(p: Preferences, allowed: Set<string>): Recipe[] {
  const sources = (p.proteins.length ? p.proteins : [...meatIds]).filter(id => meatIds.has(id) && allowed.has(id));
  if (!sources.length || !p.meals.includes('lunch')) return [];
  const flavors = [...new Set([...p.flavors, '清淡'])];
  const validFlavors = flavors.filter(f => ['清淡','黑椒','番茄','咖喱','酸辣','辣','蒜香','日式','韩式'].includes(f));
  const selectedSides = sides.filter(d => d.ingredients.every(i => allowed.has(i.foodId)));
  const carbId = p.lunchStyle === '面食' ? 'noodles' : p.lunchStyle.startsWith('西式') && p.carbs.includes('pasta') ? 'pasta' : p.carbs.find(id => allowed.has(id)) ?? (allowed.has('rice') ? 'rice' : undefined);
  if (!selectedSides.length || !carbId) return [];
  const dry = ['rice','brown-rice','noodles','pasta','oats'].includes(carbId);
  const staple: Dish = { id: `staple-${carbId}`, name: carbId === 'rice' ? '米饭' : foodById[carbId].name, kind: 'staple', ingredients: [{ foodId: carbId, grams: dry ? 65 : 175 }], instructions: [`${foodById[carbId].name}按清单${dry ? '干重' : '生重'}称取，单独煮熟。`] };
  const combinations: string[][] = p.lunchComposition === 'double' && sources.length >= 2 ? [] : sources.map(id => [id]);
  if (p.lunchComposition !== 'single' && sources.length >= 2) {
    for (let a = 0; a < sources.length; a++) for (let b = a + 1; b < sources.length; b++) combinations.push([sources[a], sources[b]]);
  }
  const result: Recipe[] = [];
  for (const pair of combinations) for (let v = 0; v < Math.max(validFlavors.length, selectedSides.length); v++) {
    const dishes = [...pair.map((id, index) => meatDish(id, validFlavors[(v + index) % validFlavors.length] ?? '清淡', pair.length === 2 ? 100 : 175)), selectedSides[v % selectedSides.length], staple];
    const totals = new Map<string, number>();
    for (const i of dishes.flatMap(d => d.ingredients)) totals.set(i.foodId, (totals.get(i.foodId) ?? 0) + i.grams);
    if (![...totals.keys()].every(id => allowed.has(id))) continue;
    const dishNames = dishes.filter(d => d.kind !== 'staple').map(d => d.name);
    result.push({ id: `lunch-${pair.join('+')}-${v}`, name: dishNames.join(' + '), mealType: 'main', forMeals: ['lunch'], cuisine: [p.lunchStyle === '随机' ? '中式家常' : p.lunchStyle], flavors: dishes.filter(d => d.kind === 'meat').map((_, index) => validFlavors[(v + index) % validFlavors.length] ?? '清淡'), ingredients: [...totals].map(([foodId, grams]) => ({ foodId, grams })), dishes, emoji: pair.some(id => proteinFamily(id) === 'beef') ? '🥩' : pair.some(id => proteinFamily(id) === 'fish') ? '🐟' : '🍱', cookTime: pair.length === 2 ? 25 : 18, instructions: dishes.flatMap(d => d.instructions) });
  }
  return result;
}
// 将最终份量分配回每道菜；同一食材在多道菜中的用量之和等于餐单聚合量。
export function portionDishes(recipe: Recipe, actual: Ingredient[], fixed: Ingredient[]): Dish[] | undefined {
  if (!recipe.dishes) return undefined;
  const totals = new Map<string, number>(), fixedMap = new Map(fixed.map(i => [i.foodId, i.grams]));
  for (const i of recipe.dishes.flatMap(d => d.ingredients)) totals.set(i.foodId, (totals.get(i.foodId) ?? 0) + i.grams);
  return recipe.dishes.map(d => ({ ...d, ingredients: d.ingredients.map(i => ({ foodId: i.foodId, grams: Math.max(0, (actual.find(a => a.foodId === i.foodId)?.grams ?? 0) - (fixedMap.get(i.foodId) ?? 0)) * i.grams / (totals.get(i.foodId) ?? 1) })).filter(i => i.grams > 0) }));
}
