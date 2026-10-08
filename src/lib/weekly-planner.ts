import { foods, foodById } from '@/data/foods';
import { recipes } from '@/data/recipes';
import { mealNames } from './defaults';
import { composeLunchRecipes, lunchMeatCount, mainProteinIds, portionDishes } from './lunch-recipes';
import { isPantry, meatIds, proteinFamily, purchaseSpec, standardPortion, portionRule } from './food-policy';
import { addNutrition, calculateMealNutritionTarget, calculateNutritionCoverage, calculateNutritionTargets, ingredientNutrition, mealDistribution, scaleNutrition, zeroNutrition } from './nutrition';
import type { DietaryExclusion, Food, Ingredient, Meal, MealBudget, Nutrition, Plan, Preferences, PriceMap, Profile, ProteinDiversity, Recipe, ShoppingItem } from './types';

export class PlanningError extends Error {}
export const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function foodPrice(food: Food, prices: PriceMap): number {
  const price = prices[food.id];
  return Number.isFinite(price) && price >= 0 ? price : food.referencePrice;
}
// 消耗成本仅用于营养性价比、调味料和剩余价值。预算使用采购成本。
export function calculateFoodCost(foodId: string, grams: number, prices: PriceMap = {}): number {
  const food = foodById[foodId];
  return money(grams / food.unitGrams * foodPrice(food, prices));
}
export function calculateProteinValueScore(food: Food, prices: PriceMap = {}): number {
  return food.protein / (Math.max(foodPrice(food, prices), .01) / food.unitGrams * 100);
}
const exclusionGroups:Record<string,string[]>={
  '奶制品':['milk','whole-milk','yogurt','latte-ready'],'乳制品':['milk','whole-milk','yogurt','latte-ready'],
  '海鲜':['basa','sole','shrimp','salmon'],'鱼类':['basa','sole','salmon'],'豆制品':['tofu','silken-tofu','dried-tofu','soybeans'],
};
export function normalizeExclusionTerm(value:string){return value.normalize('NFKC').trim().replace(/^(?:我)?(?:不吃|不要|忌口|过敏于?|不能吃|不喜欢)\s*/,'').replace(/\s+/g,'');}
export function excludedTokens(text: string): string[] {
  return text.split(/[、,，;；\n]/).map(normalizeExclusionTerm).filter(Boolean);
}
export function isExcluded(food: Food, tokens: string[]): boolean {
  return tokens.some(t => [food.name, ...food.aliases].some(name => {const n=normalizeExclusionTerm(name);return n.includes(t)||t.includes(n);}));
}
export function resolveExclusions(text:string,all:Record<string,Food>=foodById):{resolved:DietaryExclusion[];unknown:string[]}{
 const resolved:DietaryExclusion[]=[],unknown:string[]=[];
 for(const term of excludedTokens(text)){
  const group=exclusionGroups[term]?.filter(id=>all[id])??[];
  const ids=group.length?group:Object.values(all).filter(food=>isExcluded(food,[term])).map(food=>food.id);
  if(ids.length)resolved.push({label:term,foodIds:[...new Set(ids)]});else unknown.push(term);
 }
 return {resolved,unknown};
}
export function excludedFoodIds(prefs:Pick<Preferences,'excluded'|'exclusions'>,all:Record<string,Food>=foodById){
 const parsed=resolveExclusions(prefs.excluded??'',all);if(parsed.unknown.length)throw new PlanningError(`无法识别忌口：${parsed.unknown.join('、')}。请从食材标签中选择，或换一种写法。`);
 return new Set([...(prefs.exclusions??[]).flatMap(v=>v.foodIds),...parsed.resolved.flatMap(v=>v.foodIds)]);
}
export function validateInput(profile: Profile, prefs: Preferences, prices: PriceMap): void {
  const checks: [number, number, number, string][] = [[profile.age, 18, 85, '年龄'], [profile.height, 120, 220, '身高'], [profile.weight, 35, 250, '体重'], [profile.training, 0, 14, '每周训练次数'], [prefs.days, 1, 7, '规划天数']];
  if (prefs.budgetMode !== 'unlimited') checks.push([prefs.budget, 1, 10000, '预算']);
  for (const [value, min, max, label] of checks) if (!Number.isFinite(value) || value < min || value > max) throw new PlanningError(`${label}请填写 ${min}–${max} 之间的数值。`);
  if (![prefs.days, profile.age, profile.training].every(Number.isInteger)) throw new PlanningError('年龄、训练次数和天数需要填写整数。');
  if (!['female', 'male'].includes(profile.gender) || !['mostly_sitting','frequent_walking','standing_walking','physical'].includes(profile.dailyActivity) || !['fat_loss','maintenance','muscle_gain'].includes(profile.goal)) throw new PlanningError('身体资料选项无效，请重新设置。');
  if (!['recommended','bmr','custom'].includes(profile.calorieMode??'recommended')) throw new PlanningError('请选择有效的热量目标方式。');
  if (profile.calorieMode==='custom' && (!Number.isFinite(profile.customCalories)||profile.customCalories!<=0)) throw new PlanningError('自定义每日热量需要填写正数。');
  if (!(Object.values(prefs.mealStatuses??{}).some(status=>status!=='skipped'))) throw new PlanningError('三餐不能全部选择“不吃”。');
  if (!prefs.meals.length || new Set(prefs.meals).size !== prefs.meals.length || prefs.meals.some(m => !['breakfast', 'lunch', 'dinner'].includes(m))) throw new PlanningError('请至少选择一餐由系统规划，并避免重复餐次。');
  if (![1, 2, 3, 5, 7].includes(prefs.variety) || !['strict', 'balanced', 'nutrition', 'unlimited'].includes(prefs.budgetMode)) throw new PlanningError('请选择有效的预算模式与菜谱数量。');
  if (prefs.lunchComposition && !['single','double','alternate'].includes(prefs.lunchComposition)) throw new PlanningError('请选择有效的午餐荤素搭配。');
  if (prefs.meals.includes('breakfast') && prefs.breakfastFoods.includes('不吃早餐')) throw new PlanningError('已选择“不吃早餐”，请取消规划早餐，或修改早餐偏好。');
  for (const [id, price] of Object.entries(prices)) if (!foodById[id] || !Number.isFinite(price) || price < 0 || price > 10000) throw new PlanningError('食材价格需要是 0–10000 元之间的数值。');
  for (const [id, spec] of Object.entries(prefs.packageSizes ?? {})) {
    if (!foodById[id] || !['pack', 'weight'].includes(spec.mode) || !Number.isFinite(spec.grams) || spec.grams < 1 || spec.grams > 20000 || !spec.label.trim() || spec.label.length > 50) throw new PlanningError('采购规格需要有效的食材、单位和 1–20000g/ml 的净含量。');
    if (id === 'egg' && spec.grams % 50 !== 0) throw new PlanningError('鸡蛋包装请按整数个设置，每个按约50g换算。');
  }
  const tokens = excludedTokens(prefs.excluded), blocked = excludedFoodIds(prefs);
  for (const fixed of prefs.fixedFoods) {
    if (!fixed.ingredients.length || !['daily', 'once'].includes(fixed.frequency)) throw new PlanningError('请检查必选食物设置。');
    for (const i of fixed.ingredients) {
      if (!foodById[i.foodId] || !Number.isFinite(i.grams) || i.grams <= 0 || i.grams > 5000) throw new PlanningError('必选食物用量需要为 0–5000g/ml 范围内的正数。');
      if (blocked.has(i.foodId) || isExcluded(foodById[i.foodId], tokens)) throw new PlanningError(`必选食物“${fixed.label}”与忌口“${foodById[i.foodId].name}”冲突，请先调整。`);
    }
  }
}
export function selectFoodsWithinBudget(prefs: Preferences, prices: PriceMap = {}): Food[] {
  const tokens = excludedTokens(prefs.excluded);
  return foods.filter(f => !isExcluded(f, tokens)).sort((a, b) => calculateProteinValueScore(b, prices) - calculateProteinValueScore(a, prices));
}
function styleMatch(r: Recipe, style: string): boolean { return style === '随机' || r.cuisine.includes(style); }
function mealMatch(r: Recipe, p: Preferences, type: 'lunch' | 'dinner') { return (!r.forMeals || r.forMeals.includes(type)) && styleMatch(r, type === 'lunch' ? p.lunchStyle : p.dinnerStyle); }
function primaryProtein(r: Recipe): string | undefined {
  return r.ingredients.find(i => meatIds.has(i.foodId))?.foodId ?? r.ingredients.find(i => foodById[i.foodId].category === 'protein' && i.foodId !== 'egg')?.foodId ?? r.ingredients.find(i => i.foodId === 'egg')?.foodId;
}
function preferenceScore(r: Recipe, p: Preferences): number {
  const primary = primaryProtein(r), ids = r.ingredients.map(i => i.foodId);
  // 一道菜只给主要蛋白质一次偏好奖励，避免“豆腐+鸡蛋”叠加击败肉类。
  return (primary && p.proteins.includes(primary) ? 3 : 0) + Math.min(1.5, p.carbs.filter(id => ids.includes(id)).length * .75) + Math.min(2, p.flavors.filter(f => r.flavors.includes(f)).length);
}
function breakfastScore(r: Recipe, p: Preferences): number {
  return r.ingredients.reduce((s, i) => {
    const f = foodById[i.foodId];
    return s + (p.breakfastFoods.some(x => x === '随便' || [f.name, ...f.aliases].some(n => n.includes(x)) || x === '水果' && f.category === 'fruit') ? 2 : 0);
  }, 0);
}
const meatNames: Record<string, string> = { 'chicken-breast': '鸡胸', 'chicken-thigh': '鸡腿', pork: '瘦猪肉', tenderloin: '里脊', beef: '牛肉', basa: '巴沙鱼', sole: '龙利鱼', shrimp: '虾仁', salmon: '三文鱼' };
function recipeVariants(prefs: Preferences): Recipe[] {
  const tokens = excludedTokens(prefs.excluded);
  const selected = (prefs.proteins.length ? prefs.proteins : [...meatIds]).filter(id => meatIds.has(id) && !isExcluded(foodById[id], tokens));
  const all = [...recipes];
  for (const r of recipes.filter(r => r.mealType === 'main')) {
    const source = r.ingredients.find(i => meatIds.has(i.foodId));
    if (!source) continue;
    for (const id of selected) {
      if (id === source.foodId) continue;
      const pattern = new RegExp([meatNames[source.foodId], source.foodId.startsWith('chicken') ? '鸡肉' : '鱼排'].filter(Boolean).join('|'));
      const instructionPattern = new RegExp([meatNames[source.foodId], foodById[source.foodId].name, source.foodId.startsWith('chicken') ? '鸡肉' : '鱼排'].filter(Boolean).join('|'), 'g');
      all.push({ ...r, id: `${r.id}--${id}`, name: r.name.replace(pattern, meatNames[id]), instructions: r.instructions.map(step => step.replace(instructionPattern, meatNames[id])), emoji: proteinFamily(id) === 'fish' ? '🐟' : id === 'shrimp' ? '🍤' : id === 'beef' ? '🥩' : '🍱', ingredients: r.ingredients.map(i => i === source ? { foodId: id, grams: foodById[id].defaultPortion } : i) });
    }
  }
  return [...new Map(all.map(r => [r.id, r])).values()];
}
export function selectRecipes(prefs: Preferences, prices: PriceMap = {}): { main: Recipe[]; breakfast: Recipe[] } {
  const allowed = new Set(selectFoodsWithinBudget(prefs, prices).map(f => f.id));
  const lunches = composeLunchRecipes(prefs, allowed);
  const economy: Recipe[] = prefs.animalProteinPriority === false ? ['tofu','egg'].map(id => ({ id:`economy-${id}`,name:id==='tofu'?'白菜豆腐饭（预算简配）':'白菜鸡蛋饭（预算简配）',mealType:'main',cuisine:[prefs.lunchStyle,prefs.dinnerStyle],flavors:['清淡'],emoji:'🍚',cookTime:15,ingredients:[{foodId:id,grams:id==='egg'?50:150},{foodId:'rice',grams:55},{foodId:'cabbage',grams:150},{foodId:'oil',grams:3},{foodId:'salt',grams:1}],instructions:['米饭单独煮熟。','白菜与豆腐或鸡蛋用清单中的油盐充分炒熟，搭配米饭。'] })) : [];
  const safe = [...recipeVariants(prefs).map(r => r.mealType === 'main' && lunches.length ? {...r,forMeals:['dinner'] as const} : r), ...lunches, ...economy].filter(r => r.ingredients.every(i => allowed.has(i.foodId))) as Recipe[];
  let main = safe.filter(r => r.mealType === 'main' && ((prefs.meals.includes('lunch') && mealMatch(r, prefs, 'lunch')) || (prefs.meals.includes('dinner') && mealMatch(r, prefs, 'dinner'))));
  const preferred = main.filter(r => prefs.proteins.includes(primaryProtein(r) ?? ''));
  if (preferred.length && prefs.meals.filter(m => m !== 'breakfast').every(type => preferred.some(r => mealMatch(r, prefs, type as 'lunch' | 'dinner')))) main = preferred;
  main.sort((a, b) => preferenceScore(b, prefs) - preferenceScore(a, prefs) || recipeCost(a, prices) - recipeCost(b, prices));
  const breakfast = safe.filter(r => r.mealType === 'breakfast' && styleMatch(r, prefs.breakfastStyle)).sort((a, b) => breakfastScore(b, prefs) - breakfastScore(a, prefs) || recipeCost(a, prices) - recipeCost(b, prices));
  return { main, breakfast };
}
function recipeCost(r: Recipe, prices: PriceMap) { return r.ingredients.reduce((s, i) => s + calculateFoodCost(i.foodId, i.grams, prices), 0); }
function mergeIngredients(list: Ingredient[]): Ingredient[] {
  const map = new Map<string, number>();
  for (const i of list) map.set(i.foodId, (map.get(i.foodId) ?? 0) + i.grams);
  return [...map].map(([foodId, grams]) => ({ foodId, grams }));
}
export function generateShoppingList(meals: Meal[], prices: PriceMap = {}, fixed: Ingredient[] = [], prefs: Pick<Preferences, 'packageSizes' | 'pantryStaples'> = {}): ShoppingItem[] {
  return mergeIngredients(meals.flatMap(m => m.ingredients)).map(({ foodId, grams }) => {
    const food = foodById[foodId], spec = purchaseSpec(foodId, prefs), price = foodPrice(food, prices);
    const pantry = isPantry(foodId, prefs), packCount = pantry ? 0 : spec.mode === 'pack' ? Math.ceil((grams - 1e-8) / spec.grams) : 0;
    const purchasedGrams = pantry ? grams : spec.mode === 'pack' ? packCount * spec.grams : Math.ceil((grams - 1e-8) / 25) * 25;
    const purchasePrice = money(price / food.unitGrams * spec.grams);
    const consumedCost = calculateFoodCost(foodId, grams, prices);
    const cost = pantry ? consumedCost : spec.mode === 'pack' ? money(packCount * purchasePrice) : calculateFoodCost(foodId, purchasedGrams, prices);
    return { foodId, grams, price, cost, fixedGrams: fixed.filter(i => i.foodId === foodId).reduce((s, i) => s + i.grams, 0), purchaseMode: pantry ? 'pantry' as const : spec.mode, purchaseGrams: spec.grams, purchaseLabel: spec.label, purchasePrice, packCount, purchasedGrams, leftoverGrams: Math.max(0, purchasedGrams - grams), consumedCost };
  }).sort((a, b) => foodById[a.foodId].category.localeCompare(foodById[b.foodId].category));
}
function fixedForDay(p: Preferences, day: number) {
  const list = p.fixedFoods.filter(f => f.frequency === 'daily' || day === 0);
  return { ingredients: mergeIngredients(list.flatMap(f => f.ingredients)), labels: list.map(f => f.label) };
}
function idealPortions(r: Recipe, target: Nutrition, fixed: Ingredient[]): Ingredient[] {
  const fixedIds = new Set(fixed.map(i => i.foodId)), fixedN = ingredientNutrition(fixed);
  const hasFixedLatte = fixed.some(i=>['coffee','coffee-liquid','latte-ready','oat-latte'].includes(i.foodId));
  const base = r.ingredients.filter(i => !fixedIds.has(i.foodId) && !(hasFixedLatte && foodById[i.foodId].category==='drink'));
  const proteinBase = ingredientNutrition(base.filter(i => foodById[i.foodId].category === 'protein')).protein;
  const proteinNeed = Math.max(0, target.protein - fixedN.protein - ingredientNutrition(base.filter(i => foodById[i.foodId].category !== 'protein')).protein);
  const proteinAdjusted = base.map(i => ({ foodId: i.foodId, grams: standardPortion(i.foodId, i.grams * (foodById[i.foodId].category === 'protein' && proteinBase ? Math.max(.7, Math.min(1.4, proteinNeed / proteinBase)) : 1)) }));
  const carbBase = ingredientNutrition(proteinAdjusted.filter(i => foodById[i.foodId].category === 'carb')).carbs;
  const carbNeed = Math.max(0, target.carbs - fixedN.carbs - ingredientNutrition(proteinAdjusted.filter(i => foodById[i.foodId].category !== 'carb')).carbs);
  const adjusted = proteinAdjusted.map(i => ({ foodId: i.foodId, grams: standardPortion(i.foodId, i.grams * (foodById[i.foodId].category === 'carb' && carbBase ? Math.max(.7, Math.min(1.4, carbNeed / carbBase)) : 1)) }));
  const fatWithoutOil = ingredientNutrition(adjusted.filter(i => i.foodId !== 'oil')).fat + fixedN.fat;
  return adjusted.map(i => i.foodId === 'oil' ? { foodId: i.foodId, grams: Math.round(Math.max(2, Math.min(15, target.fat - fatWithoutOil))) } : i);
}
function buildMeals(p: Preferences, target: Nutrition, chosen: Recipe[], breakfast: Recipe[], scale: number): { meals: Meal[]; fixed: Ingredient[] } {
  const { weights } = mealDistribution(p.meals), meals: Meal[] = [], allFixed: Ingredient[] = [];
  const order = (['breakfast', 'lunch', 'dinner'] as const).filter(m => p.meals.includes(m));
  const cursors = { breakfast: 0, lunch: 0, dinner: 0 };
  const lunchCursors:Record<number,number> = {1:0,2:0};
  for (let day = 0; day < p.days; day++) for (const type of order) {
    const mandatory = type === order[0] ? fixedForDay(p, day) : { ingredients: [], labels: [] };
    allFixed.push(...mandatory.ingredients);
    let pool = type === 'breakfast' ? breakfast : chosen.filter(r => mealMatch(r, p, type));
    if (type === 'lunch' && pool.some(r => r.dishes)) pool = pool.filter(r => mainProteinIds(r).length === lunchMeatCount(p, day));
    if (!pool.length) return { meals: [], fixed: [] };
    const cursor = type === 'lunch' && pool.some(r=>r.dishes) ? lunchCursors[lunchMeatCount(p,day)]++ : cursors[type]++;
    const recipe = pool[(cursor + (type === 'dinner' && p.meals.includes('lunch') ? 1 : 0)) % pool.length];
    const base = idealPortions(recipe, scaleNutrition(target, weights[type] ?? 0), mandatory.ingredients);
    const variable = base.map(i => ({ foodId: i.foodId, grams: standardPortion(i.foodId, i.grams * (foodById[i.foodId].category === 'vegetable' ? Math.max(.8, scale) : foodById[i.foodId].category === 'other' ? Math.min(1, Math.max(.7, scale)) : scale)) }));
    const ingredients = mergeIngredients([...variable, ...mandatory.ingredients]);
    const actualName = type==='breakfast' && mandatory.labels.length ? [...mandatory.labels,...variable.filter(i=>foodById[i.foodId].category!=='other').map(i=>foodById[i.foodId].name)].join(' + ') : variable.length ? recipe.name : mandatory.labels.join(' + ') || recipe.name;
    meals.push({ day, type, recipeId: recipe.id, name: actualName, emoji: recipe.emoji, ingredients, nutrition: ingredientNutrition(ingredients), fixedLabels: mandatory.labels, fixedIngredients: mandatory.ingredients });
  }
  // 按每天的实际餐单收紧能量，优先减主食，再减油；保留蛋白质和必选食物。
  for (let day = 0; day < p.days; day++) {
    const dailyMeals = meals.filter(m => m.day === day);
    const fixedIds = new Set(fixedForDay(p, day).ingredients.map(i => i.foodId));
    let calories = dailyMeals.reduce((s, m) => s + m.nutrition.calories, 0);
    while (calories > target.calories + 1e-8) {
      const choices = dailyMeals.flatMap(meal => meal.ingredients.filter(i =>
        (foodById[i.foodId].category === 'carb' || i.foodId === 'oil') &&
        !(meal.type === order[0] && fixedIds.has(i.foodId)) &&
        i.grams - portionRule(i.foodId).step >= portionRule(i.foodId).min
      ).map(ingredient => ({ meal, ingredient, reduction: foodById[ingredient.foodId].calories / 100 * portionRule(ingredient.foodId).step })));
      choices.sort((a, b) => Number(a.ingredient.foodId === 'oil') - Number(b.ingredient.foodId === 'oil') || Math.abs(calories - target.calories - a.reduction) - Math.abs(calories - target.calories - b.reduction));
      const choice = choices[0];
      if (!choice) break;
      choice.ingredient.grams -= portionRule(choice.ingredient.foodId).step;
      choice.meal.nutrition = ingredientNutrition(choice.meal.ingredients);
      calories -= choice.reduction;
    }
  }
  for (const meal of meals) meal.dishes = portionDishes([...chosen,...breakfast].find(r => r.id === meal.recipeId)!, meal.ingredients, meal.fixedIngredients ?? []);
  return { meals, fixed: allFixed };
}
export function calculateProteinDiversity(meals: Meal[], prefs: Preferences): ProteinDiversity {
  const mains = meals.filter(m => m.type !== 'breakfast'), totals = new Map<string, number>();
  let meatProtein = 0, totalProtein = 0;
  for (const m of mains) for (const i of m.ingredients) {
    const protein = foodById[i.foodId].protein * i.grams / 100;
    totalProtein += protein;
    if (meatIds.has(i.foodId)) meatProtein += protein;
    if (foodById[i.foodId].category === 'protein') totals.set(i.foodId, (totals.get(i.foodId) ?? 0) + protein);
  }
  const sourceTotal = [...totals.values()].reduce((s, n) => s + n, 0);
  return { meatShare: totalProtein ? meatProtein / totalProtein * 100 : 0, usedProteinIds: [...totals.keys()], unusedPreferredIds: prefs.proteins.filter(id => !totals.has(id)), dominantSourceShare: sourceTotal ? Math.max(0, ...totals.values()) / sourceTotal * 100 : 0 };
}
function candidatePool(main: Recipe[], p: Preferences): Recipe[] {
  const groups = new Map<string, Recipe[]>();
  for (const r of main) { const id = `${r.forMeals?.join(',') ?? 'main'}:${mainProteinIds(r).join('+') || primaryProtein(r) || r.id}`; groups.set(id, [...(groups.get(id) ?? []), r]); }
  const styles = [...new Set(p.meals.filter(m => m !== 'breakfast').map(m => m === 'lunch' ? p.lunchStyle : p.dinnerStyle))];
  const selectedGroups = [...groups.values()].map(group => [...new Map(styles.flatMap(style => group.filter(r => styleMatch(r, style)).slice(0, 5)).map(r => [r.id, r])).values()]);
  // 交错来源，避免限宽搜索过早排除排在列表前面的蛋白质组合。
  return Array.from({ length: Math.max(0, ...selectedGroups.map(g => g.length)) }, (_, index) => selectedGroups.flatMap(group => group[index] ? [group[index]] : [])).flat();
}
// 限宽组合搜索，让 5–7 套菜式与多来源替换保持可交互速度。
function recipeSets(pool: Recipe[], count: number, p: Preferences, prices: PriceMap, maxCost: number): Recipe[][] {
  if (count === 1) return pool.map(r => [r]);
  let beam: { indices: number[]; score: number; cost: number }[] = [{ indices: [], score: 0, cost: 0 }];
  for (let depth = 0; depth < count; depth++) {
    const next: typeof beam = [];
    for (const entry of beam) for (let index = (entry.indices.at(-1) ?? -1) + 1; index <= pool.length - (count - depth); index++) {
      const indices = [...entry.indices, index], chosen = indices.map(i => pool[i]);
      // 午餐专用菜谱不能挤占另一种搭配的日期，避免选中却没有真正上桌。
      const lunchPatterns = chosen.filter(r=>r.dishes&&r.forMeals?.length===1&&r.forMeals[0]==='lunch');
      if([1,2].some(n=>lunchPatterns.filter(r=>mainProteinIds(r).length===n).length>Array.from({length:p.days},(_,day)=>lunchMeatCount(p,day)).filter(size=>size===n).length))continue;
      const proteins = chosen.flatMap(r => mainProteinIds(r).length ? mainProteinIds(r) : [primaryProtein(r) ?? 'none']), unique = new Set(proteins), families = new Set(proteins.map(proteinFamily));
      const minimalMeals = chosen.map(r => ({ ingredients: r.ingredients.map(i => ({ foodId: i.foodId, grams: standardPortion(i.foodId, i.grams * .6) })) } as Meal));
      const cost = money(generateShoppingList(minimalMeals, prices, [], p).reduce((s, i) => s + i.cost, 0));
      if (cost > maxCost) continue;
      const preferred = [...unique].filter(id => p.proteins.includes(id)).length;
      const animal = proteins.filter(id => meatIds.has(id)).length / proteins.length;
      const repeated = Math.max(...[...unique].map(id => proteins.filter(x => x === id).length)) / proteins.length;
      const dishes = new Set(chosen.map(r => r.id.split('--')[0])).size;
      const meatSources = [...unique].filter(id => meatIds.has(id));
      const meatFamilies = new Set(meatSources.map(proteinFamily)).size;
      const patterns = new Set(chosen.filter(r => r.dishes).map(r => mainProteinIds(r).length)).size;
      const sideCount = new Set(chosen.flatMap(r => r.dishes?.filter(d => d.kind === 'vegetable').map(d => d.id) ?? [])).size;
      const flavorCount = new Set(chosen.flatMap(r => r.flavors)).size;
      const score = preferred * 18 + unique.size * 4 + families.size * 8 + dishes * 3 + patterns * 15 + Math.min(3,sideCount) * 12 + Math.min(3,flavorCount) * 4 + (p.animalProteinPriority !== false ? animal * 40 + meatSources.length * 10 + meatFamilies * 8 : 0) + chosen.reduce((s, r) => s + preferenceScore(r, p), 0) / chosen.length - repeated * 15 - cost * .1;
      next.push({ indices, cost, score });
    }
    // 同时保留不同肉鱼来源数量的组合，低预算也有机会找到两三种来源。
    const tiers = new Map<number, typeof next>();
    for (const entry of next) {
      const sources = new Set(entry.indices.flatMap(i => mainProteinIds(pool[i]))).size;
      tiers.set(sources, [...(tiers.get(sources) ?? []), entry]);
    }
    const retained = [...tiers.values()].flatMap(tier => [
      ...[...tier].sort((a, b) => b.score - a.score).slice(0, 20),
      ...[...tier].sort((a, b) => a.cost - b.cost || b.score - a.score).slice(0, 12),
    ]);
    beam = [...new Map(retained.map(e => [e.indices.join(','), e])).values()];
    if (!beam.length) break;
  }
  return beam.filter(e => e.indices.length === count).map(e => e.indices.map(i => pool[i]));
}
export function calculateMealBudget(meals: Meal[], shopping: ShoppingItem[], prefs: Preferences): MealBudget {
  const totals = { breakfast: 0, lunch: 0, dinner: 0, fixedBreakfast: 0, breakfastLimit: prefs.budgetMode === 'unlimited' ? 0 : money(prefs.budget * .2) };
  for (const item of shopping) {
    for (const type of ['breakfast','lunch','dinner'] as const) {
      const used = meals.filter(m => m.type === type).flatMap(m => m.ingredients).filter(i => i.foodId === item.foodId).reduce((s, i) => s + i.grams, 0);
      totals[type] += item.cost * used / item.grams;
    }
    const fixed = meals.filter(m => m.type === 'breakfast').flatMap(m => m.fixedIngredients ?? []).filter(i => i.foodId === item.foodId).reduce((s, i) => s + i.grams, 0);
    totals.fixedBreakfast += item.cost * fixed / item.grams;
  }
  for (const key of ['breakfast','lunch','dinner','fixedBreakfast'] as const) totals[key] = money(totals[key]);
  const cost = money(shopping.reduce((s,i) => s + i.cost, 0));
  const last = meals.some(m => m.type === 'lunch') ? 'lunch' : meals.some(m => m.type === 'dinner') ? 'dinner' : 'breakfast';
  totals[last] = money(totals[last] + cost - money(totals.breakfast + totals.lunch + totals.dinner));
  return totals;
}
function planWarnings(plan: Plan): string[] {
  const warnings: string[] = [...(plan.adjustments ?? [])];
  const conflicted = (plan.requestedPreferences??plan.preferences).proteins.filter(id=>isExcluded(foodById[id],excludedTokens(plan.preferences.excluded)));
  if (conflicted.length) warnings.push(`你勾选的 ${conflicted.map(id=>foodById[id].name).join('、')}与忌口冲突，本次以忌口为准，没有安排这些食材。`);
  if (plan.dailyNutrition.protein < plan.mealTarget.protein * .9) warnings.push(`当前预算与正常份量下，已规划餐次的蛋白质完成度为 ${Math.round(plan.coverage.protein)}%，尚有缺口。不会通过堆高豆腐或鸡蛋份量来虚报达标。`);
  if (plan.dailyNutrition.calories < plan.mealTarget.calories * .85) warnings.push('已规划餐次热量低于分配目标，可增加预算或自行补充。');
  if (plan.dailyNutrition.calories > plan.mealTarget.calories * 1.15) warnings.push('已规划餐次热量高于分配目标，请结合其他餐次调整。');
  if (plan.preferences.budgetMode !== 'unlimited' && plan.cost > plan.preferences.budget) warnings.push(`当前采购价格下超出原预算 ¥${money(plan.cost - plan.preferences.budget).toFixed(2)}。可修改预算或重新生成。`);
  if (plan.preferences.budgetMode !== 'unlimited' && plan.mealBudget && plan.preferences.meals.length > 1 && plan.mealBudget.fixedBreakfast > 0 && plan.mealBudget.breakfast > plan.cost * .3) warnings.push(`早餐采购分摊 ¥${plan.mealBudget.breakfast.toFixed(2)}，其中必选食物约 ¥${plan.mealBudget.fixedBreakfast.toFixed(2)}。固定消费已保留，可减少拿铁等必选项，把更多预算留给午餐。`);
  const missing = (['breakfast', 'lunch', 'dinner'] as const).filter(m => !plan.preferences.meals.includes(m));
  if (missing.length) warnings.push(`${missing.map(m => mealNames[m]).join('、')}由你自行安排。每天还有约 ${Math.max(0, Math.round(plan.targets.protein - plan.dailyNutrition.protein))}g 蛋白质需从其他食物补充。`);
  if (plan.preferences.meals.some(m => m !== 'breakfast') && plan.diversity.unusedPreferredIds.length) warnings.push(`本次主餐已安排 ${plan.diversity.usedProteinIds.map(id => foodById[id].name).join('、')}；${plan.diversity.unusedPreferredIds.map(id => foodById[id].name).join('、')}暂未安排，${plan.preferences.budgetMode === 'unlimited' ? '受菜式、天数和正常份量共同影响' : '受预算、菜式、天数与整包采购费用共同限制'}。`);
  if (plan.preferences.animalProteinPriority !== false && plan.preferences.meals.some(m => m !== 'breakfast') && plan.diversity.meatShare < 65) warnings.push(`本次主餐蛋白质中肉鱼虾约占 ${Math.round(plan.diversity.meatShare)}%，低于优先目标；增加预算或减少菜式可改善。`);
  const multi = plan.shopping.filter(i => i.purchaseMode === 'pack' && i.packCount > 1 && ['protein', 'vegetable', 'fruit'].includes(foodById[i.foodId].category));
  if (multi.length) warnings.push(`${multi.map(i => `${foodById[i.foodId].name} ${i.packCount}份采购单位`).join('、')}因本周用量需要购买多份；购物清单会列出剩余量。`);
  return warnings;
}
interface Candidate { meals: Meal[]; fixed: Ingredient[]; shopping: ShoppingItem[]; cost: number; daily: Nutrition; chosen: Recipe[]; score: number; diversity: ProteinDiversity; mealBudget: MealBudget }
function optimizePlan(profile: Profile, prefs: Preferences, prices: PriceMap = {}, relaxBreakfast = false): Plan {
  validateInput(profile, prefs, prices);
  const targets = calculateNutritionTargets(profile), flexCalories = prefs.flexCalories ?? 250;
  if (flexCalories > targets.carbs * 4) throw new PlanningError('当前身体资料下，这个机动热量会挤占蛋白质和脂肪目标，请调低机动热量。');
  const mealTarget = calculateMealNutritionTarget(targets, prefs.meals, flexCalories);
  const { main, breakfast } = selectRecipes(prefs, prices), mainSlots = prefs.days * prefs.meals.filter(m => m !== 'breakfast').length;
  if (prefs.meals.includes('breakfast') && !breakfast.length) throw new PlanningError('当前早餐形式与忌口没有匹配菜谱，请换一种早餐形式。');
  for (const type of prefs.meals.filter(m => m !== 'breakfast')) if (!main.some(r => mealMatch(r, prefs, type as 'lunch' | 'dinner'))) throw new PlanningError(`${mealNames[type]}风格与忌口没有匹配菜谱，请调整风格或偏好。`);
  const patterns = prefs.meals.includes('lunch') && main.some(r => r.dishes) ? new Set(Array.from({length:prefs.days},(_,day)=>lunchMeatCount(prefs,day))).size : 1;
  const count = Math.min(Math.max(prefs.variety, patterns), mainSlots, main.length), pool = candidatePool(main, prefs);
  const maxCost = prefs.budgetMode === 'unlimited' ? Infinity : money(prefs.budget * (prefs.budgetMode === 'balanced' ? 1.05 : 1));
  const fixedOnly = Array.from({ length: prefs.days }, (_, day) => fixedForDay(prefs, day).ingredients).flat();
  const fixedCost = money(generateShoppingList([{ ingredients: fixedOnly } as Meal], prices, fixedOnly, prefs).reduce((s, i) => s + i.cost, 0));
  if (fixedCost > maxCost) throw new PlanningError(`必选食物按采购规格已需要 ¥${fixedCost.toFixed(2)}，超过可用预算。请提高预算或调整必选食物。`);
  const sets = mainSlots ? recipeSets(pool, Math.min(count, pool.length), prefs, prices, maxCost) : [[]];
  const availableSources = new Set(main.flatMap(r => mainProteinIds(r).length ? mainProteinIds(r) : [primaryProtein(r)]).filter((id): id is string => !!id));
  const preferredAvailable = prefs.proteins.filter(id => availableSources.has(id));
  const wantAnimal = prefs.animalProteinPriority !== false && [...availableSources].some(id => meatIds.has(id));
  const skuLimit = prefs.budgetMode === 'unlimited' ? 24 : prefs.budget < 75 ? 16 : prefs.budget < 150 ? 20 : 24;
  let best: Candidate | null = null, minimum = Infinity;
  for (const chosen of sets) {
    if (prefs.meals.includes('lunch') && !chosen.some(r => mealMatch(r,prefs,'lunch')) || prefs.meals.includes('dinner') && !chosen.some(r => mealMatch(r,prefs,'dinner'))) continue;
    const breakfastSets = prefs.meals.includes('breakfast') ? breakfast.map(r => [r]) : [[]];
    for (const breakfastSet of breakfastSets) {
      for (const scale of [.6, .75, .9, 1, 1.1, 1.2]) {
        const built = buildMeals(prefs, mealTarget, chosen, breakfastSet, scale);
        if (!built.meals.length) continue;
        const diversity = calculateProteinDiversity(built.meals, prefs);
        const mainMeals = built.meals.filter(m => m.type !== 'breakfast');
        const meatMealShare = mainMeals.length ? mainMeals.filter(m => m.ingredients.some(i => meatIds.has(i.foodId))).length / mainMeals.length : 0;
        if (wantAnimal && (meatMealShare < .8 || diversity.meatShare < 65)) continue;
        const shopping = generateShoppingList(built.meals, prices, built.fixed, prefs), cost = money(shopping.reduce((s, i) => s + i.cost, 0));
        if (shopping.length > skuLimit) continue;
        const daily = scaleNutrition(built.meals.reduce((s, m) => addNutrition(s, m.nutrition), zeroNutrition()), 1 / prefs.days);
        const dayCalories = Array.from({ length: prefs.days }, (_, day) => built.meals.filter(m => m.day === day).reduce((s, m) => s + m.nutrition.calories, 0));
        if (dayCalories.some(calories => calories > mealTarget.calories)) continue;
        minimum = Math.min(minimum, cost);
        if (cost > maxCost) continue;
        const mealBudget = calculateMealBudget(built.meals,shopping,prefs);
        const mainCost = mealBudget.lunch + mealBudget.dinner, variableBreakfast = Math.max(0,mealBudget.breakfast-mealBudget.fixedBreakfast);
        if (!relaxBreakfast && prefs.budgetMode !== 'unlimited' && mainSlots && prefs.meals.includes('breakfast') && variableBreakfast > mainCost / 3 + .01) continue;
        const proteinRatio = daily.protein / Math.max(1, mealTarget.protein), calRatio = daily.calories / Math.max(1, mealTarget.calories), fatRatio = daily.fat / Math.max(1, mealTarget.fat);
        const primaryIds = diversity.usedProteinIds;
        const matched = preferredAvailable.filter(id => primaryIds.includes(id)).length;
        const preferredCoverage = preferredAvailable.length ? matched / Math.max(1, Math.min(mainSlots * 2, preferredAvailable.length)) : 1;
        const families = new Set(primaryIds.map(proteinFamily)).size;
        const desiredFamilies = Math.max(1, Math.min(mainSlots * 2, new Set([...availableSources].map(proteinFamily)).size));
        const taste = chosen.reduce((s, r) => s + preferenceScore(r, prefs), 0) / Math.max(1, chosen.length) + breakfastSet.reduce((s, r) => s + breakfastScore(r, prefs), 0) / Math.max(1, breakfastSet.length);
        const perishable = shopping.filter(i => ['protein', 'vegetable', 'fruit'].includes(foodById[i.foodId].category));
        const multiPenalty = perishable.reduce((s, i) => s + Math.max(0, i.packCount - 1), 0);
        const leftoverCost = perishable.reduce((s, i) => s + calculateFoodCost(i.foodId, i.leftoverGrams, prices), 0);
        const sideDishes = mainMeals.flatMap(m=>m.dishes?.filter(d=>d.kind==='vegetable')??[]);
        const vegetables = new Set(sideDishes.length?sideDishes.map(d=>d.id):mainMeals.flatMap(m=>m.ingredients.filter(i=>foodById[i.foodId].category==='vegetable').map(i=>i.foodId))).size;
        const sideCounts = new Map<string,number>();
        for(const d of sideDishes)sideCounts.set(d.id,(sideCounts.get(d.id)??0)+1);
        const repeatedSide = sideDishes.length?Math.max(...sideCounts.values())/sideDishes.length:0;
        const breakfastPenalty = prefs.budgetMode==='unlimited'||!mainSlots?0:25*Math.max(0,variableBreakfast/Math.max(1,cost)-.2)+10*Math.max(0,variableBreakfast/Math.max(1,mealBudget.breakfastLimit)-1);
        const score = (prefs.budgetMode==='unlimited'?60:35) * Math.min(1, proteinRatio) + 25 * (1 - Math.min(1, Math.abs(1 - calRatio))) + (mainSlots ? 100 * Math.min(1, preferredCoverage) + 20 * Math.min(1, families / desiredFamilies) + 24*Math.min(1,vegetables/3) : 0) + (wantAnimal ? 25 * Math.min(1, diversity.meatShare / 70) : 0) + Math.min(10, taste) - 16 * Math.max(0,repeatedSide-.5) - 45 * Math.max(0, diversity.dominantSourceShare / 100 - .45) - multiPenalty * 2 - Math.min(8, leftoverCost / Math.max(1, cost) * 10) - breakfastPenalty - 25 * Math.max(0, calRatio - 1.08) - 8 * Math.max(0, proteinRatio - 1.15) - 8 * Math.max(0, fatRatio - 1.2);
        if (!best || score > best.score || score === best.score && cost < best.cost) best = { ...built, shopping, cost, daily, chosen: [...chosen, ...breakfastSet], score, diversity, mealBudget };
      }
    }
  }
  if (!best) throw new PlanningError(Number.isFinite(minimum) ? `按整包采购、正常份量和当前蛋白质偏好，候选方案至少需要约 ¥${minimum.toFixed(2)}。可提高预算、减少天数，或选择更少的菜式；不会自动用豆腐鸡蛋替代整周肉鱼虾。` : '没有找到同时满足预算、整包采购、每日热量和蛋白质偏好的方案。可减少菜式、调整必选食物、机动热量或采购规格后重试。');
  const usedIds = new Set(best.meals.map(m => m.recipeId));
  const planRecipes = best.chosen.filter(r => usedIds.has(r.id)).map(r=>{
    const occurrences=best!.meals.filter(m=>m.recipeId===r.id);
    return r.mealType==='breakfast' && occurrences.every(m=>m.name===occurrences[0].name) ? {...r,name:occurrences[0].name,ingredients:occurrences[0].ingredients,instructions:occurrences[0].ingredients.some(i=>['oat-latte','latte-ready','oat-milk'].includes(i.foodId))?['成品饮品按清单直接购买，营养按杯或盒中实际饮用量计算。',...r.instructions]:r.instructions} : r;
  });
  const plan: Plan = { id: `plan-${Date.now()}`, profile: { ...profile }, preferences: structuredClone(prefs), targets, mealTarget, coverageShare: mealDistribution(prefs.meals).share, meals: best.meals, recipes: planRecipes, shopping: best.shopping, cost: best.cost, fixedCost, dailyNutrition: best.daily, coverage: calculateNutritionCoverage(best.daily, mealTarget), warnings: [], createdAt: new Date().toISOString(), algorithmVersion: 3, diversity: best.diversity, mealBudget:best.mealBudget };
  plan.warnings = planWarnings(plan);
  return plan;
}
export function generateWeeklyMealPlan(profile: Profile, prefs: Preferences, prices: PriceMap = {}): Plan {
  validateInput(profile,prefs,prices);
  const targets = calculateNutritionTargets(profile);
  if ((prefs.flexCalories??250)>targets.carbs*4) throw new PlanningError('当前机动热量会挤占蛋白质和脂肪目标，请调低机动热量。');
  const requested = structuredClone(prefs);
  function attempt(actual: Preferences, notes: string[], relaxBreakfast=false): Plan | null {
    try {
      const plan = optimizePlan(profile,actual,prices,relaxBreakfast);
      plan.requestedPreferences = requested;
      plan.adjustments = notes;
      plan.warnings = planWarnings(plan);
      return plan;
    } catch (error) { if (!(error instanceof PlanningError)) throw error; return null; }
  }
  const exact = attempt(prefs,[]);
  if (exact) return exact;
  const one = {...prefs,lunchComposition:'single' as const,variety:3 as const};
  const simpler = attempt(one,['温馨提示：本次先用一荤一素和较少菜式安排，保留你勾选的肉类；双荤或全部偏好未能同时纳入当前预算与热量。'],true);
  if (simpler) return simpler;
  const basic = {...prefs,lunchComposition:'single' as const,variety:1 as const,animalProteinPriority:false,proteins:['tofu','egg']};
  const budgetNote = prefs.budgetMode==='unlimited'?'温馨提示：按当前忌口和热量，先提供可行的简配菜单。':'温馨提示：预算较紧，本次采用鸡蛋、豆腐等平价简配；肉类、双荤和营养目标可能无法全部满足。';
  const economical = attempt(basic,[budgetNote],true);
  if (economical) return economical;
  const noFixed = {...basic,fixedFoods:[]};
  const fixedNote = prefs.fixedFoods.length ? [`必选食物 ${prefs.fixedFoods.map(f=>f.label).join('、')}暂未纳入：采购费用或热量无法与当前计划同时满足。原设置已保留。`] : [];
  const withoutFixed = attempt(noFixed,[budgetNote,...fixedNote],true);
  if (withoutFixed) return withoutFixed;
  // 普通包装不可行时，明确采用散称鲜菜、豆腐和单个鸡蛋；用户实际规格覆盖这些参考值。
  const smallPacks = {...noFixed,packageSizes:{tofu:{mode:'weight' as const,grams:400,label:'散称（每400g）'},egg:{mode:'pack' as const,grams:50,label:'个（约50g）'},cabbage:{mode:'weight' as const,grams:500,label:'散称（每500g）'},...prefs.packageSizes}};
  for (let days=prefs.days;days>=1;days--) {
    const notes = [budgetNote,...fixedNote,'本次平价简配使用散称鲜菜、豆腐或单个鸡蛋的参考规格；若商超只整包售卖，请修改规格后重算。',...(days<prefs.days?[`原计划 ${prefs.days} 天，当前预算先安排 ${days} 天。其余餐次尚未纳入，避免虚报完整一周。`]:[])];
    const partial = attempt({...smallPacks,days},notes,true);
    if (partial) return partial;
  }
  // 极低预算也返回结果页；仅列出负担得起的简配，不把它当作完整营养餐。
  const tokens=excludedTokens(prefs.excluded), type=prefs.meals[0];
  const candidates = [
    {id:'tiny-egg',name:'水煮鸡蛋（简配）',ingredients:[{foodId:'egg',grams:50}]},
    {id:'tiny-cabbage',name:'清炒白菜（简配）',ingredients:[{foodId:'cabbage',grams:200},{foodId:'oil',grams:2},{foodId:'salt',grams:1}]},
  ];
  const actual={...smallPacks,days:1,meals:[type]};
  for (const candidate of candidates) {
    if (candidate.ingredients.some(i=>isExcluded(foodById[i.foodId],tokens))) continue;
    const recipe:Recipe={...candidate,mealType:type==='breakfast'?'breakfast':'main',cuisine:[prefs.lunchStyle,prefs.dinnerStyle,prefs.breakfastStyle],flavors:['清淡'],emoji:'🍽️',cookTime:10,instructions:['按清单用量处理食材并充分煮熟。']};
    const meal:Meal={day:0,type,recipeId:recipe.id,name:recipe.name,emoji:recipe.emoji,ingredients:recipe.ingredients,nutrition:ingredientNutrition(recipe.ingredients),fixedLabels:[],fixedIngredients:[]};
    const shopping=generateShoppingList([meal],prices,[],actual), cost=money(shopping.reduce((s,i)=>s+i.cost,0));
    if (prefs.budgetMode==='unlimited'||cost<=prefs.budget*(prefs.budgetMode==='balanced'?1.05:1)) return finishMinimal([meal],[recipe],actual,shopping,cost);
  }
  return finishMinimal([],[],{...prefs,fixedFoods:[]},[],0);
  function finishMinimal(meals:Meal[],recipes:Recipe[],actual:Preferences,shopping:ShoppingItem[],cost:number):Plan {
    const mealTarget=calculateMealNutritionTarget(targets,actual.meals,actual.flexCalories??250);
    const daily=scaleNutrition(meals.reduce((s,m)=>addNutrition(s,m.nutrition),zeroNutrition()),1/actual.days);
    const plan:Plan={id:`plan-${Date.now()}`,profile:{...profile},preferences:actual,requestedPreferences:requested,targets,mealTarget,coverageShare:mealDistribution(actual.meals).share,meals,recipes,shopping,cost,fixedCost:0,dailyNutrition:daily,coverage:calculateNutritionCoverage(daily,mealTarget),warnings:[],createdAt:new Date().toISOString(),algorithmVersion:3,diversity:calculateProteinDiversity(meals,actual),mealBudget:calculateMealBudget(meals,shopping,actual),adjustments:[`温馨提示：当前金额只能安排${meals.length?'少量简配':'参考规格下暂未买到合适食材'}，未完成原计划的 ${prefs.days*prefs.meals.length} 餐，也未满足完整营养需求。`,...fixedNote,'可以参考这些菜式，调整采购规格或金额后继续推荐。']};
    plan.warnings=planWarnings(plan);return plan;
  }
}
export function recalculatePlanPrices(plan: Plan, prices: PriceMap): Plan {
  const fixed = plan.algorithmVersion === 3 ? plan.meals.flatMap(m=>m.fixedIngredients??[]) : plan.preferences.fixedFoods.flatMap(f => f.ingredients.map(i => ({ ...i, grams: i.grams * (f.frequency === 'daily' ? plan.preferences.days : 1) })));
  const shopping = generateShoppingList(plan.meals, prices, fixed, plan.preferences), cost = money(shopping.reduce((s, i) => s + i.cost, 0));
  const fixedCost = money(generateShoppingList([{ ingredients: fixed } as Meal], prices, fixed, plan.preferences).reduce((s, i) => s + i.cost, 0));
  const updated = { ...plan, shopping, cost, fixedCost, diversity: calculateProteinDiversity(plan.meals, plan.preferences), mealBudget:calculateMealBudget(plan.meals,shopping,plan.preferences) };
  updated.warnings = planWarnings(updated);
  return updated;
}
