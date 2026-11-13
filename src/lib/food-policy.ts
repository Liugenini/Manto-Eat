import { foodById } from '@/data/foods';
import type { Preferences, PurchaseSpec } from './types';

// 只有实际的畜禽肉、鱼和虾属于荤菜。鸡蛋和豆制品仍参与营养计算，但不占荤菜名额。
export const meatIds = new Set(['chicken-breast', 'chicken-thigh', 'pork', 'tenderloin', 'ground-pork', 'pork-belly', 'beef', 'beef-brisket', 'basa', 'sole', 'shrimp', 'salmon']);
export const pantryIds = new Set(['oil', 'salt', 'soy-sauce', 'black-pepper', 'curry', 'chili', 'vinegar']);
export const reserveIds = new Set(['rice', 'brown-rice', 'oats', 'noodles', 'pasta']);
const family: Record<string, string> = {
  'chicken-breast': 'poultry', 'chicken-thigh': 'poultry', pork: 'pork', tenderloin: 'pork',
  'ground-pork':'pork','pork-belly':'pork','beef-brisket':'beef', beef: 'beef', basa: 'fish', sole: 'fish', salmon: 'fish', shrimp: 'seafood',
  tofu: 'soy', 'silken-tofu': 'soy', 'dried-tofu': 'soy', soybeans: 'soy', egg: 'egg', yogurt: 'dairy',
};
export function proteinFamily(id: string) { return family[id] ?? id; }

// 可编辑的常见采购规格。单价仍按 foods 中的原计价单位保存，兼容已有用户价格。
const packSpecs: Record<string, [number, string]> = {
  'chicken-breast': [500, '袋（500g）'], 'chicken-thigh': [500, '盒（500g）'],
  egg: [500, '盒（10个）'], pork: [500, '盒（500g）'], tenderloin: [500, '盒（500g）'],
  beef: [500, '盒（500g）'], basa: [500, '袋（500g）'], sole: [500, '袋（500g）'],
  shrimp: [500, '袋（500g）'], salmon: [500, '盒（500g）'],
  rice: [1000, '袋（1kg）'], 'brown-rice': [1000, '袋（1kg）'],
  broccoli: [300, '份（300g）'], 'bok-choy': [250, '把（250g）'], lettuce: [250, '颗（约250g）'],
  pepper: [300, '袋（300g）'], mushroom: [150, '盒（150g）'], spinach: [250, '把（250g）'],
  coffee: [20, '盒（10条×2g）'], 'coffee-liquid': [150, '盒（5份×30ml）'],
  milk: [1000, '盒（1L）'], 'soy-milk': [1000, '盒（1L）'], oil: [500, '瓶（500g）'],
};
export function purchaseSpec(id: string, prefs: Pick<Preferences, 'packageSizes'> = {}): PurchaseSpec {
  const custom = prefs.packageSizes?.[id];
  if (custom) return custom;
  const food = foodById[id];
  if (id === 'garlic') return { mode: 'weight', grams: 500, label: '散称（每500g）' };
  const [grams, label] = packSpecs[id] ?? [food.unitGrams, food.unit.startsWith('500') ? '份（500g）' : food.unit];
  return { mode: 'pack', grams, label };
}
export function isPantry(id: string, prefs: Pick<Preferences, 'pantryStaples'> = {}) {
  return prefs.pantryStaples !== false && pantryIds.has(id);
}
export interface PortionRule { min: number; max: number; step: number }
export function portionRule(id: string): PortionRule {
  const food = foodById[id];
  if (meatIds.has(id)) return { min: 100, max: 200, step: 25 };
  if (id === 'egg') return { min: 50, max: 100, step: 50 };
  if (id === 'tofu' || id === 'silken-tofu') return { min: 100, max: 250, step: 50 };
  if (id === 'dried-tofu') return { min: 50, max: 150, step: 25 };
  if (id === 'soybeans') return { min: 25, max: 75, step: 25 };
  if (id === 'yogurt') return { min: 100, max: 250, step: 50 };
  if (id === 'coffee') return { min: 2, max: 2, step: 2 };
  if (id === 'coffee-liquid') return { min: 30, max: 30, step: 30 };
  if (id === 'latte-ready' || id === 'oat-latte') return { min: 250, max: 250, step: 250 };
  if (food.category === 'drink') return { min: 150, max: 350, step: 50 };
  if (['rice', 'brown-rice', 'noodles', 'pasta'].includes(id)) return { min: 40, max: 100, step: 5 };
  if (id === 'oats') return { min: 30, max: 70, step: 5 };
  if (id === 'bread' || id === 'toast') return { min: 30, max: 120, step: 30 };
  if (food.category === 'carb') return { min: 75, max: 250, step: 25 };
  if (food.category === 'vegetable') return { min: 50, max: 250, step: 25 };
  if (food.category === 'fruit') return { min: 100, max: 200, step: 25 };
  return { min: 1, max: id === 'oil' ? 15 : id === 'garlic' ? 10 : 15, step: 1 };
}
export function standardPortion(id: string, grams: number) {
  const rule = portionRule(id);
  return Math.min(rule.max, Math.max(rule.min, Math.round(grams / rule.step) * rule.step));
}
