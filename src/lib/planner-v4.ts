import { foodById } from '@/data/foods';
import { breakfastCatalog, homeDishes, westernDishes, type CatalogDish } from '@/data/catalog';
import { mealNames } from './defaults';
import { addNutrition, assessNutritionCoverage, calculateMealNutritionTarget, calculateNutritionCoverage, calculateNutritionTargets, calorieWarnings, COMPACT_BREAKFAST_WEIGHTS, DEFAULT_MEAL_WEIGHTS, mealStatusDistribution, scaleNutrition, zeroNutrition } from './nutrition';
import { NUTRITION_CONFIG } from './nutrition-config';
import { calculateRecipe, customAsFood, recommendationIssues } from './recipe-calculator';
import { isPantry, proteinFamily, purchaseSpec, meatIds, reserveIds } from './food-policy';
import { portionLabel, solidFists } from './portion-display';
import { excludedFoodIds, excludedTokens, isExcluded, money, validateInput } from './weekly-planner';
import type { CandidateRejection, Dish, Food, Ingredient, Meal, OptimizationScoreBreakdown, Plan, PlanNotice, PlanNoticeCategory, Preferences, PriceMap, Profile, Recipe, ShoppingItem } from './types';

export function merge(list:Ingredient[]):Ingredient[]{const map=new Map<string,number>();for(const i of list)map.set(i.foodId,(map.get(i.foodId)??0)+i.grams);return [...map].map(([foodId,grams])=>({foodId,grams}));}
export function plannerFoods(p:Preferences):Record<string,Food>{const all={...foodById};for(const r of p.personalRecipes??[])for(const c of r.customFoods??[]){const f=customAsFood(c);if(f)all[f.id]=f;}return all;}
export function nutritionFor(items:Ingredient[],all:Record<string,Food>){return items.reduce((n,i)=>{const f=all[i.foodId];if(!f)throw Error(`缺少食材数据：${i.foodId}`);return addNutrition(n,scaleNutrition(f,i.grams/100));},zeroNutrition());}
function subtractIngredients(total:Ingredient[],removed:Ingredient[]):Ingredient[]{const left=new Map(total.map(i=>[i.foodId,i.grams]));for(const item of removed)left.set(item.foodId,Math.max(0,(left.get(item.foodId)??0)-item.grams));return [...left].filter(([,grams])=>grams>1e-8).map(([foodId,grams])=>({foodId,grams}));}
function scaleIngredients(items:Ingredient[],factor:number):Ingredient[]{return items.map(i=>({...i,grams:i.grams*factor}));}
const GRAIN_STAPLES=new Set(['rice','brown-rice','pasta','noodles']);
const LUNCH_STAPLES=['rice','brown-rice'];
const DINNER_STAPLES=['sweet-potato','potato','yam'];
const AFFORDABLE_PROTEINS=['chicken-breast','chicken-thigh','ground-pork','pork','basa','egg','tofu','dried-tofu','silken-tofu'];
function canCookStaple(id:string,equipment:string[]){
 if(['rice','brown-rice'].includes(id))return equipment.includes('电饭煲')||equipment.includes('煮锅');
 if(['noodles','pasta'].includes(id))return equipment.includes('煮锅');
 if(['potato','sweet-potato','yam'].includes(id))return ['煮锅','蒸锅','烤箱','空气炸锅'].some(value=>equipment.includes(value));
 return true;
}
function preferredStaples(type:'lunch'|'dinner',selected:string[]){return [...new Set([...(type==='lunch'?LUNCH_STAPLES:DINNER_STAPLES),...selected])];}
function breakfastEffort(recipe:Recipe,all:Record<string,Food>){
 const heated=new Set(['egg','oats','rice','potato','sweet-potato','yam','corn']);
 const heatCount=recipe.ingredients.filter(item=>heated.has(item.foodId)).length;
 const noCook=heatCount===0&&recipe.ingredients.every(item=>['drink','fruit','carb','protein'].includes(all[item.foodId]?.category));
 return (noCook?-8:0)+(recipe.cuisine.includes('简单快手')?-4:0)+recipe.cookTime+heatCount*2;
}
function breakfastServingParts(recipe:Recipe,ingredients:Ingredient[]){
 const groups=recipe.servingItems?.length?recipe.servingItems:[{id:'prepared',label:recipe.name,foodIds:[...new Set(ingredients.map(i=>i.foodId))]}],used=new Set<string>();
 const parts=groups.map(group=>{const items=ingredients.filter(item=>group.foodIds.includes(item.foodId));for(const item of items)used.add(item.foodId);return {id:group.id,label:group.label,ingredients:items};}).filter(part=>part.ingredients.length);
 const leftovers=ingredients.filter(item=>!used.has(item.foodId));if(leftovers.length){if(parts.length)parts[0].ingredients=merge([...parts[0].ingredients,...leftovers]);else parts.push({id:'prepared',label:recipe.name,ingredients:leftovers});}
 return parts;
}
function fitPracticalDishes(dishes:Dish[],fixed:Ingredient[],cap:number,all:Record<string,Food>){
 let kept=[...dishes],removed:Dish[]=[];const available=Math.max(0,cap-nutritionFor(fixed,all).calories);
 const versions=()=>kept.map(dish=>{const fists=solidFists(dish.ingredients,all),floorFactor=fists>0?.5/fists:1,lowFactor=Math.min(1,floorFactor),highFactor=Math.max(1,floorFactor);return {dish,low:scaleIngredients(dish.ingredients,lowFactor),high:scaleIngredients(dish.ingredients,highFactor)};});
 let rows=versions(),minimum=rows.reduce((sum,row)=>sum+nutritionFor(row.low,all).calories,0);
 while(kept.length&&minimum>available+.01){
  const meats=kept.filter(d=>d.kind==='meat');const candidate=meats.length>1?meats[meats.length-1]:kept.find(d=>d.kind==='vegetable')??kept.find(d=>d.kind==='meat')??kept[kept.length-1];
  removed.push(candidate);kept=kept.filter(d=>d!==candidate);rows=versions();minimum=rows.reduce((sum,row)=>sum+nutritionFor(row.low,all).calories,0);
 }
 if(!kept.length)return {dishes:kept,removed};
 const maximum=rows.reduce((sum,row)=>sum+nutritionFor(row.high,all).calories,0),factor=maximum>minimum?Math.min(1,Math.max(0,(available-minimum)/(maximum-minimum))):0;
 for(const row of rows){row.dish.ingredients=row.low.map((item,index)=>({...item,grams:item.grams+(row.high[index].grams-item.grams)*factor}));const fists=solidFists(row.dish.ingredients,all);if(fists>0&&fists<.5)row.dish.ingredients=scaleIngredients(row.dish.ingredients,.5/fists);}
 return {dishes:kept,removed};
}
function fitMealToCap(meal:Meal,cap:number,all:Record<string,Food>){
 const fixed=meal.fixedIngredients??[],fixedCalories=nutritionFor(fixed,all).calories,removed:Dish[]=[];
 if(meal.dishes?.length){const result=fitPracticalDishes(meal.dishes,fixed,cap,all);meal.dishes=result.dishes;removed.push(...result.removed);meal.ingredients=merge([...meal.dishes.flatMap(d=>d.ingredients),...fixed]);}
 else{const body=subtractIngredients(meal.ingredients,fixed),bodyCalories=nutritionFor(body,all).calories,factor=bodyCalories>0?Math.min(1,Math.max(0,(cap-fixedCalories)/bodyCalories)):0;meal.ingredients=merge([...scaleIngredients(body,factor),...fixed]);}
 meal.nutrition=nutritionFor(meal.ingredients,all);return removed;
}
export type PackageOptimization = Map<string,{original:number;optimized:number;note:string}>;
export function optimizePackedQuantities(meals:Meal[],p:Preferences,all=plannerFoods(p)):PackageOptimization{
 const totals=merge(meals.flatMap(m=>m.ingredients)),changes:PackageOptimization=new Map();
 for(const {foodId,grams} of totals){
  if(!foodById[foodId]||isPantry(foodId,p)||reserveIds.has(foodId))continue;
  const spec=p.packageSizes?.[foodId]??purchaseSpec(foodId,p);if(spec.mode!=='pack')continue;
  const inventory=Math.max(0,p.inventory?.[foodId]??0),inventoryUsed=Math.min(grams,inventory),need=Math.max(0,grams-inventoryUsed),packCount=Math.ceil((need-1e-8)/spec.grams);
  if(packCount<=1)continue;
  const targetNeed=(packCount-1)*spec.grams,reduction=need-targetNeed,fixed=meals.flatMap(m=>m.fixedIngredients??[]).filter(i=>i.foodId===foodId).reduce((s,i)=>s+i.grams,0),adjustable=Math.max(0,grams-fixed);
  if(reduction<=1e-8||adjustable<=0||reduction/adjustable>.100001)continue;
  const factor=(adjustable-reduction)/adjustable,target=grams-reduction;
  const makesTiny=meals.some(meal=>(meal.dishes??[]).some(dish=>dish.ingredients.some(i=>i.foodId===foodId)&&solidFists(dish.ingredients,all)>=.5&&solidFists(dish.ingredients.map(i=>i.foodId===foodId?{...i,grams:i.grams*factor}:i),all)<.5));
  if(makesTiny)continue;
  for(const meal of meals){
   const fixedHere=(meal.fixedIngredients??[]).filter(i=>i.foodId===foodId).reduce((s,i)=>s+i.grams,0),item=meal.ingredients.find(i=>i.foodId===foodId);
   if(item)item.grams=fixedHere+Math.max(0,item.grams-fixedHere)*factor;
   for(const dish of meal.dishes??[])for(const ingredient of dish.ingredients)if(ingredient.foodId===foodId)ingredient.grams*=factor;
  }
  changes.set(foodId,{original:grams,optimized:target,note:`用量由 ${Math.round(grams)}g 优化为 ${Math.round(target)}g，避免多开一${spec.label.replace(/（.*$/,'')||'包'}。`});
 }
 return changes;
}
export function shoppingFor(meals:Meal[],p:Preferences,prices:PriceMap,all=plannerFoods(p),optimizations:PackageOptimization=new Map()):ShoppingItem[]{
 return merge(meals.flatMap(m=>m.ingredients)).map(({foodId,grams})=>{
  const f=all[foodId],price=prices[foodId]??f.referencePrice;if(!Number.isFinite(price)||price<0)throw Error('食材价格无效');
  const custom=p.packageSizes?.[foodId],spec=custom??(foodById[foodId]?purchaseSpec(foodId,p):{mode:'pack' as const,grams:f.unitGrams,label:`包（${f.unitGrams}${f.unit}）`});
  const pantry=foodById[foodId]?isPantry(foodId,p)||['oyster-sauce','bean-paste','sugar'].includes(foodId)&&p.pantryStaples!==false:false;
  const inventory=p.inventory?.[foodId]??0;if(!Number.isFinite(inventory)||inventory<0)throw Error('已有库存必须为非负数');
  const inventoryUsed=pantry?grams:Math.min(grams,inventory),need=Math.max(0,grams-inventoryUsed),packCount=pantry?0:spec.mode==='pack'?Math.ceil((need-1e-8)/spec.grams):0;
  const purchasedGrams=pantry?0:spec.mode==='pack'?packCount*spec.grams:Math.ceil((need-1e-8)/25)*25,purchasePrice=money(price/f.unitGrams*spec.grams),purchaseCost=money(purchasedGrams/f.unitGrams*price),consumedCost=money(grams/f.unitGrams*price),optimization=optimizations.get(foodId);
  return {foodId,grams,price,cost:purchaseCost,purchaseCost,consumedCost,inventoryUsed,fixedGrams:meals.flatMap(m=>m.fixedIngredients??[]).filter(i=>i.foodId===foodId).reduce((s,i)=>s+i.grams,0),purchaseMode:pantry?'pantry' as const:spec.mode,purchaseGrams:spec.grams,purchaseLabel:spec.label,purchasePrice,packCount,purchasedGrams,leftoverGrams:pantry?0:Math.max(0,inventory+purchasedGrams-grams),budgetCategory:pantry?'pantry':reserveIds.has(foodId)?'reserve':'weekly',originalQuantity:optimization?.original??grams,optimizedQuantity:grams,packageUtilization:purchasedGrams>0?Math.min(1,need/purchasedGrams):1,optimizationNote:optimization?.note};
 });
}
function purchaseTotal(shopping:ShoppingItem[]){return money(shopping.reduce((sum,item)=>sum+item.cost,0));}
function budgetedPurchaseTotal(shopping:ShoppingItem[]){return money(shopping.filter(item=>item.budgetCategory==='weekly').reduce((sum,item)=>sum+item.cost,0));}

function desiredDishCounts(p:Preferences,economy:boolean,preserveComposition=false){
 const convenience=p.prepMode==='convenience',mainMeals=p.days*p.meals.filter(type=>type!=='breakfast').length,repeatLimit=Math.max(1,Math.min(4,p.repeatLimit??(economy?4:3)));let meat:number,vegetable:number;
 if(economy){meat=Math.max(1,Math.ceil(mainMeals/repeatLimit));vegetable=Math.max(1,Math.ceil(mainMeals/repeatLimit));}
 else if(convenience){meat=p.days<=2?1:p.days===3?1:2;vegetable=p.days<=2?1:p.days===3?1:2;}
 else if(p.days<=2){meat=2;vegetable=2;}else if(p.days===3){meat=3;vegetable=2;}else{meat=4;vegetable=3;}
 const maxPerMeal=economy&&!preserveComposition?1:Math.max(p.lunchComposition==='double'?2:1,p.dinnerComposition==='double'?2:1);
 return {meat:Math.max(meat,maxPerMeal),vegetable};
}
function mainProtein(d:CatalogDish,all:Record<string,Food>){return d.ingredients.find(i=>all[i.foodId]?.category==='protein')?.foodId??'';}
function mainVegetable(d:CatalogDish,all:Record<string,Food>){return d.ingredients.filter(i=>all[i.foodId]?.category==='vegetable').sort((a,b)=>b.grams-a.grams)[0]?.foodId??'';}
const CONTROLLED_PROTEIN_SWAPS:Record<string,string[]>={beef:['chicken-breast','chicken-thigh','pork'],'beef-brisket':['chicken-thigh','pork'],salmon:['basa','chicken-breast'],shrimp:['basa','chicken-breast'],'chicken-thigh':['chicken-breast'],tenderloin:['chicken-breast']};
function controlledDishVariants(dishes:CatalogDish[],all:Record<string,Food>){
 const result=[...dishes];
 for(const dish of dishes){const source=dish.ingredients.find(item=>CONTROLLED_PROTEIN_SWAPS[item.foodId]?.length);if(!source)continue;for(const replacement of CONTROLLED_PROTEIN_SWAPS[source.foodId]){const from=all[source.foodId],to=all[replacement];if(!from||!to)continue;const grams=Math.max(100,Math.min(200,Math.round(source.grams*from.protein/Math.max(1,to.protein)/5)*5)),replaceText=(value:string)=>value.replaceAll(from.name,to.name).replaceAll(source.foodId==='beef-brisket'?'牛腩':from.name,to.name);result.push({...dish,id:`${dish.id}--swap-${replacement}`,name:replaceText(dish.name),category:replacement.startsWith('chicken')?'chicken':replacement==='pork'?'pork':'seafood',ingredients:dish.ingredients.map(item=>item===source?{foodId:replacement,grams}: {...item}),instructions:dish.instructions.map(replaceText)});}}
 return result;
}
function batchPrepTime(dishes:CatalogDish[],uses:Map<string,number>){const base=dishes.reduce((s,d)=>s+d.cookTime,0),longest=Math.max(0,...dishes.map(d=>d.cookTime)),portionWork=dishes.reduce((s,d)=>s+Math.max(0,(uses.get(d.id)??1)-1)*.75,0);return Math.ceil(longest+base*.22+portionWork+12);}
export interface GenerationOptions {seed?:number;lockedCoreIngredients?:{proteins:string[];vegetables:string[]};weekStart?:string;portionFactor?:number;preserveComposition?:boolean}
function seeded(seed:number){let value=seed>>>0;return()=>{value=(value*1664525+1013904223)>>>0;return value/4294967296;};}
function stableSeed(value:unknown){
 const normalize=(item:unknown):unknown=>Array.isArray(item)?item.map(normalize):item&&typeof item==='object'?Object.fromEntries(Object.entries(item).filter(([,child])=>child!==undefined).sort(([left],[right])=>left.localeCompare(right)).map(([key,child])=>[key,normalize(child)])):item;
 const text=JSON.stringify(normalize(value));let hash=2166136261;for(let index=0;index<text.length;index++){hash^=text.charCodeAt(index);hash=Math.imul(hash,16777619);}return hash>>>0;
}
function monday(value=new Date()){const d=new Date(value),day=(d.getDay()+6)%7;d.setHours(0,0,0,0);d.setDate(d.getDate()-day);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function noticeId(category:PlanNoticeCategory,message:string){let hash=0;for(const char of message)hash=(hash*31+char.charCodeAt(0))>>>0;return `${category}-${hash.toString(36)}`;}
export function noticesForPlan(plan:Pick<Plan,'adjustments'|'warnings'|'preferences'|'cost'|'notices'>):PlanNotice[]{
 if(plan.notices?.length)return plan.notices;
 const notices:PlanNotice[]=(plan.adjustments??[]).map(message=>({id:noticeId('plan',message),category:'plan',severity:'info',message}));
 for(const message of plan.warnings){
  const category:PlanNoticeCategory=/硬性条件|未排满|无冷冻/.test(message)?'safety':/热量|蛋白质|脂肪|碳水|固定食物/.test(message)?'nutrition':/预算|采购|差 ¥/.test(message)?'budget':'plan';
  notices.push({id:noticeId(category,message),category,severity:category==='safety'?'critical':'warning',message});
 }
 if(plan.preferences.budgetMode!=='unlimited'&&plan.cost>plan.preferences.budget+.001&&!notices.some(notice=>notice.category==='budget'&&/超出预算/.test(notice.message))){const message=`最终采购校验失败：结账金额超出预算 ¥${money(plan.cost-plan.preferences.budget)}。`;notices.push({id:noticeId('budget',message),category:'budget',severity:'critical',message});}
 return [...new Map(notices.map(notice=>[notice.id,notice])).values()];
}

function isCompletePlan(plan:Plan,p:Preferences){
 const expected=p.days*p.meals.length;
 if(plan.meals.length!==expected)return false;
 for(let day=0;day<p.days;day++)for(const type of p.meals){
  const meal=plan.meals.find(item=>item.day===day&&item.type===type);
  if(!meal||meal.unavailableReason||!meal.ingredients.length)return false;
  if(type!=='breakfast'){
   const kinds=new Set((meal.dishes??[]).map(dish=>dish.kind));
   if(!kinds.has('meat')||!kinds.has('vegetable')||!kinds.has('staple'))return false;
  }
 }
 return true;
}

function fixedWeeklyPurchaseCost(p:Preferences,prices:PriceMap){
 if(!p.meals.length||!p.fixedFoods.length)return 0;
 const type=p.meals[0],all=plannerFoods(p),meals:Meal[]=Array.from({length:p.days},(_,day)=>{
   const fixed=p.fixedFoods.filter(food=>(!food.days?.length||food.days.includes(day))&&(food.frequency==='daily'||day===0)),ingredients=merge(fixed.flatMap(food=>food.ingredients));
  return {day,type,recipeId:`fixed-cost-${day}`,name:'固定食物',emoji:'',ingredients,nutrition:nutritionFor(ingredients,all),fixedLabels:fixed.map(food=>food.label),fixedIngredients:ingredients};
 });
 return budgetedPurchaseTotal(shoppingFor(meals,p,prices,all));
}

export function generatePlanVariants(profile:Profile,requested:Preferences,prices:PriceMap={},options:GenerationOptions={}):{request:{profile:Profile;preferences:Preferences;prices:PriceMap};plans:Plan[]}{
 const mealStatuses=requested.mealStatuses??{breakfast:requested.meals.includes('breakfast')?'planned' as const:'self_managed' as const,lunch:requested.meals.includes('lunch')?'planned' as const:'self_managed' as const,dinner:requested.meals.includes('dinner')?'planned' as const:'self_managed' as const};
 const normalized={...structuredClone(requested),mealStatuses,meals:(['breakfast','lunch','dinner'] as const).filter(type=>mealStatuses[type]==='planned'),budgetMode:requested.budgetMode==='unlimited'?'unlimited' as const:'strict' as const,budgetBasis:'purchase' as const};
 validateInput(profile,{...normalized,packageSizes:Object.fromEntries(Object.entries(normalized.packageSizes??{}).filter(([id])=>foodById[id]))},Object.fromEntries(Object.entries(prices).filter(([id])=>foodById[id])));
 if(!normalized.prepMode||!['convenience','quality'].includes(normalized.prepMode))throw Error('请先选择方便备餐或品质优先模式');
 normalized.priorityProteins=(normalized.priorityProteins??[]).filter(id=>normalized.proteins.includes(id));
 for(const spec of Object.values(normalized.packageSizes??{}))if(!Number.isFinite(spec.grams)||spec.grams<=0||spec.grams>20000||!['pack','weight'].includes(spec.mode)||!spec.label.trim())throw Error('采购规格无效');
 if(!Number.isFinite(normalized.prepMinutes??90)||(normalized.prepMinutes??90)<15)throw Error('备餐时间请填写至少15分钟');
 const original=structuredClone(normalized),seedPreferences={...original,budget:0,budgetMode:'strict' as const},seed=Number.isInteger(options.seed)?options.seed!>>>0:stableSeed({profile,preferences:seedPreferences,prices}),fixedCost=fixedWeeklyPurchaseCost(original,prices),budget=normalized.budgetMode==='unlimited'?null:normalized.budget;
  if(budget!==null&&fixedCost>budget+.001){console.info('[planner-v11]',{budget,fixedPurchaseCost:fixedCost,availableBudget:money(Math.max(0,budget-fixedCost)),rawCandidateCount:0,completeCandidateCount:0,feasibleCandidateCount:0,conflict:'固定食物采购成本已超过预算'});throw Error(`固定食物按真实采购规格需要 ¥${fixedCost.toFixed(2)}，已超过本次采购预算 ¥${budget.toFixed(2)}。请提高预算、补充库存或调整固定食物。`);}
 const exact=choose(profile,original,prices,false,false,seed,options);
 const economyFoods=plannerFoods(original),economyPreferences={...original,proteins:[...new Set([...original.proteins,...AFFORDABLE_PROTEINS])]};
 const proteinIds=[...new Set([...(options.lockedCoreIngredients?.proteins??[]),...(original.priorityProteins??[]),...original.proteins,...AFFORDABLE_PROTEINS])];
 const proteinCores:string[][]=[];
 if(options.lockedCoreIngredients?.proteins.length)proteinCores.push(options.lockedCoreIngredients.proteins);
 for(const protein of proteinIds)proteinCores.push([protein]);
 const pairIds=[...new Set([...(options.lockedCoreIngredients?.proteins??[]),...(original.priorityProteins??[]),...AFFORDABLE_PROTEINS,...original.proteins])].slice(0,10);for(let left=0;left<pairIds.length;left++)for(let right=left+1;right<pairIds.length;right++)proteinCores.push([pairIds[left],pairIds[right]]);
 const uniqueCores=options.lockedCoreIngredients?.proteins.length?[options.lockedCoreIngredients.proteins]:[...new Map(proteinCores.map(core=>[[...core].sort().join('|'),core])).values()];
 const candidateKey=(plan:Plan)=>plan.meals.map(meal=>`${meal.day}:${meal.type}:${(meal.dishes??[]).map(dish=>dish.id).join(',')}:${meal.ingredients.map(item=>`${item.foodId}-${Math.round(item.grams)}`).join(',')}`).join('|');
 const candidates=[...new Map([exact,...uniqueCores.flatMap((proteins,coreIndex)=>{
   const lockedCoreIngredients={proteins,vegetables:options.lockedCoreIngredients?.vegetables??[]},coreSeed=seed+(coreIndex+1)*104729;
   const preserving=Array.from({length:3},(_,index)=>choose(profile,economyPreferences,prices,true,true,coreSeed+index*7919,{...options,preserveComposition:true,portionFactor:1,lockedCoreIngredients}));
   const concentrated=Array.from({length:3},(_,index)=>choose(profile,{...economyPreferences,repeatLimit:4},prices,true,true,coreSeed+50021+index*130363,{...options,preserveComposition:true,portionFactor:1,lockedCoreIngredients}));
   const portions=[.9].map((portionFactor,index)=>choose(profile,{...economyPreferences,repeatLimit:4},prices,true,true,coreSeed+90001+index*161803,{...options,preserveComposition:true,portionFactor,lockedCoreIngredients}));
   const reduced=Array.from({length:3},(_,index)=>choose(profile,{...economyPreferences,repeatLimit:4},prices,true,true,coreSeed+140009+index*196613,{...options,preserveComposition:false,portionFactor:1,lockedCoreIngredients}));
   return [...preserving,...concentrated,...portions,...reduced];
 })].map(plan=>[candidateKey(plan),plan])).values()];
 const complete=candidates.filter(plan=>isCompletePlan(plan,economyPreferences));
 const nutritionFeasible=complete.filter(plan=>assessNutritionCoverage(profile,original.mealStatuses,plan.coverage).passed),eligible=budget===null?nutritionFeasible:nutritionFeasible.filter(plan=>plan.cost<=budget+.001),rejections:CandidateRejection[]=candidates.filter(plan=>!eligible.includes(plan)).map(plan=>{const completePlan=isCompletePlan(plan,economyPreferences),nutrition=assessNutritionCoverage(profile,original.mealStatuses,plan.coverage);return {seed:plan.generationSeed??0,proteinIds:plan.coreProteinIds??[],portionFactor:(plan as Plan&{candidatePortionFactor?:number}).candidatePortionFactor??1,reasons:[...(!completePlan?['餐次不完整或缺少荤菜、素菜、主食']:[]),...(completePlan&&!nutrition.passed?nutrition.issues:[]),...(budget!==null&&completePlan&&nutrition.passed&&plan.cost>budget+.001?[`计入预算的采购金额 ¥${plan.cost.toFixed(2)} 超过预算 ¥${budget.toFixed(2)}`]:[])],budgetCost:plan.cost,checkoutCost:plan.checkoutCost??plan.cost,nutritionCoverage:plan.coverage};});
 if(!complete.length){console.info('[planner-v11]',{budget:normalized.budget,fixedPurchaseCost:fixedCost,availableBudget:money(Math.max(0,normalized.budget-fixedCost)),rawCandidateCount:candidates.length,completeCandidateCount:0,feasibleCandidateCount:0,conflict:'当前硬性条件下没有完整餐次组合'});throw Error(`已检查 ${candidates.length} 个候选；当前忌口、厨具、冷冻、固定食物与菜式条件下，无法完整安排 ${normalized.days} 天全部餐次。请放宽所列硬性条件后重试。`);}
 if(!nutritionFeasible.length){console.info('[planner-v11]',{budget:normalized.budget,rawCandidateCount:candidates.length,completeCandidateCount:complete.length,nutritionFeasibleCandidateCount:0,conflict:'当前菜谱候选无法满足分模式营养保底'});throw Error(`已找到 ${complete.length} 个完整餐次候选，但都未达到当前${profile.goal==='fat_loss'?'减脂':profile.goal==='muscle_gain'?'增肌':'维持'}模式的营养保底。请调整餐次、可用食材或锁定内容；这不是预算不足。`);}
 if(!eligible.length&&budget!==null){const cheapest=Math.min(...nutritionFeasible.map(plan=>plan.cost));console.info('[planner-v11]',{budget,fixedPurchaseCost:fixedCost,availableBudget:money(Math.max(0,budget-fixedCost)),rawCandidateCount:candidates.length,completeCandidateCount:complete.length,nutritionFeasibleCandidateCount:nutritionFeasible.length,feasibleCandidateCount:0,bestKnownCost:cheapest,searchStatus:'search_exhausted'});throw Error(`目前尚未找到同时符合 ¥${budget.toFixed(2)} 预算、营养和饮食限制的菜单。已验证合格候选中最低采购金额为 ¥${cheapest.toFixed(2)}；当前使用有限搜索，不能据此断言预算必然不可行。请调整条件或使用更省钱的菜单搜索。`);}
 const animalMealCount=(plan:Plan)=>plan.meals.filter(meal=>meal.dishes?.some(dish=>dish.kind==='meat'&&dish.ingredients.some(item=>meatIds.has(item.foodId)||economyFoods[item.foodId]?.animalProtein))).length;
 const preferenceScore=(plan:Plan)=>(plan.coreProteinIds??[]).filter(id=>original.proteins.some(selected=>proteinFamily(selected)===proteinFamily(id))).length*30+(plan.coreProteinIds??[]).filter(id=>(original.priorityProteins??[]).some(selected=>proteinFamily(selected)===proteinFamily(id))).length*20;
 const structureScore=(plan:Plan)=>{const mains=plan.meals.filter(meal=>meal.type!=='breakfast');if(!mains.length)return 100;const matched=mains.filter(meal=>{const expected=meal.type==='lunch'?(original.lunchComposition==='double'?2:original.lunchComposition==='alternate'?(meal.day%2?1:2):1):(original.dinnerComposition==='double'?2:1),actual=(meal.dishes??[]).filter(dish=>dish.kind==='meat').length;return actual===expected;}).length;return matched/mains.length*100;};
 const requestedCounts=desiredDishCounts(original,false),varietyScore=(plan:Plan)=>{const meat=new Set(plan.meals.flatMap(meal=>meal.dishes??[]).filter(dish=>dish.kind==='meat').map(dish=>dish.id)).size,vegetable=new Set(plan.meals.flatMap(meal=>meal.dishes??[]).filter(dish=>dish.kind==='vegetable').map(dish=>dish.id)).size,match=(actual:number,target:number)=>Math.max(0,100-Math.abs(actual-target)/Math.max(1,target)*100);return (match(meat,requestedCounts.meat)+match(vegetable,requestedCounts.vegetable))/2;},requestFidelityScore=(plan:Plan)=>structureScore(plan)*.8+varietyScore(plan)*.2;
 const wasteCost=(plan:Plan)=>plan.shopping.reduce((sum,item)=>sum+Math.max(0,item.cost-item.consumedCost),0);
 const richnessScore=(plan:Plan)=>new Set(plan.meals.flatMap(meal=>meal.dishes??[]).filter(dish=>dish.kind!=='staple').map(dish=>dish.id)).size*4+plan.meals.flatMap(meal=>meal.dishes??[]).filter(dish=>dish.kind==='meat').length*2;
 const nutritionScore=(plan:Plan)=>Math.min(100,plan.coverage.protein)*4+Math.min(100,plan.coverage.calories)*2+Math.min(100,plan.coverage.fat)+Math.min(100,plan.coverage.carbs)+animalMealCount(plan)*2+preferenceScore(plan)+richnessScore(plan)-wasteCost(plan)*.5;
 const nutritionFit=(plan:Plan)=>Object.values(plan.coverage).reduce((sum,value)=>sum+Math.max(0,100-Math.abs(100-value)),0)/4;
 const efficiencyScore=(plan:Plan)=>{const weekly=plan.shopping.filter(item=>item.budgetCategory==='weekly'&&item.purchaseMode!=='pantry'),utilization=weekly.length?weekly.reduce((sum,item)=>sum+(item.packageUtilization??1),0)/weekly.length:1,occurrences=plan.meals.reduce((sum,meal)=>sum+new Set(meal.ingredients.map(item=>item.foodId)).size,0),reuse=occurrences?1-Math.min(1,weekly.length/occurrences):1;return utilization*60+reuse*40-wasteCost(plan);};
 const prepAndVarietyScore=(plan:Plan)=>richnessScore(plan)-Math.max(0,(plan.prepTime??0)-(original.prepMinutes??90))*.5;
 const normalize=(value:number,values:number[],inverse=false)=>{const min=Math.min(...values),max=Math.max(...values);if(max-min<.0001)return 100;const normalized=(value-min)/(max-min)*100;return inverse?100-normalized:normalized;};
 const costValues=eligible.map(plan=>plan.cost),minimumEligibleCost=Math.min(...costValues),nutritionValues=eligible.map(nutritionFit),preferenceValues=eligible.map(preferenceScore),efficiencyValues=eligible.map(efficiencyScore),prepValues=eligible.map(prepAndVarietyScore),costScore=(plan:Plan)=>budget!==null&&budget>minimumEligibleCost+.001?Math.max(0,100-(plan.cost-minimumEligibleCost)/(budget-minimumEligibleCost)*100):normalize(plan.cost,costValues,true);
 const scoreFor=(plan:Plan):OptimizationScoreBreakdown=>{const cost=costScore(plan),nutrition=normalize(nutritionFit(plan),nutritionValues),preference=normalize(preferenceScore(plan),preferenceValues),efficiency=normalize(efficiencyScore(plan),efficiencyValues),prepAndVariety=normalize(prepAndVarietyScore(plan),prepValues),total=cost*.3+nutrition*.3+preference*.2+efficiency*.15+prepAndVariety*.05;return {total:money(total),cost:money(cost),nutrition:money(nutrition),preference:money(preference),efficiency:money(efficiency),prepAndVariety:money(prepAndVariety)};};
 const fallback=[...eligible].sort((a,b)=>a.cost-b.cost||wasteCost(a)-wasteCost(b)||nutritionScore(b)-nutritionScore(a))[0],bestFidelity=Math.max(...eligible.map(requestFidelityScore)),qualityPool=eligible.filter(plan=>requestFidelityScore(plan)>=bestFidelity-.01),quality=[...qualityPool].sort((a,b)=>scoreFor(b).total-scoreFor(a).total||a.cost-b.cost||nutritionScore(b)-nutritionScore(a))[0]??fallback,selected=[quality,...(quality.id===fallback.id?[]:[fallback])];
 for(const [index,plan] of selected.entries()){const score=scoreFor(plan),extraCost=money(plan.cost-fallback.cost),structureReduced=structureScore(plan)<99.99;plan.requestedPreferences=original;plan.label=index===0?(budget===null?'营养、成本与偏好综合优选方案':'预算内综合优选方案'):(budget===null?'低采购成本保底方案':'预算内保底方案');const automatic=(plan.coreProteinIds??[]).filter(id=>!original.proteins.some(selectedId=>proteinFamily(selectedId)===proteinFamily(id))),avoided=original.proteins.filter(id=>['beef','beef-brisket','salmon','shrimp'].includes(id)&&!(plan.coreProteinIds??[]).some(used=>proteinFamily(used)===proteinFamily(id)));plan.adjustments=[...(plan.adjustments??[]),'已先保留通过餐次、营养、预算与购物清单校验的保底菜单，再按成本 30%、营养 30%、偏好 20%、食材利用 15%、备餐与丰富度 5% 综合比较。',...(structureReduced?['当前预算内尚未找到能完整保留两荤设置的合格方案，部分主餐已明确降为一荤一素；系统仍保留原始搭配偏好供更高预算重新搜索。']:[]),...(index===0&&extraCost>0?[`综合优选比最低采购成本保底多 ¥${extraCost.toFixed(2)}，综合评分 ${score.total.toFixed(2)}。`]:[]),...(automatic.length?[`为兼顾预算与蛋白质，已自动加入${automatic.map(id=>economyFoods[id]?.name??id).join('、')}。`]:[]),...(avoided.length&&budget!==null?[`预算较紧，本次未使用${avoided.map(id=>economyFoods[id]?.name??id).join('、')}等较高价食材。`]:[])];const verifiedShopping=shoppingFor(plan.meals,original,prices,plannerFoods(original)),verifiedBudgetCost=budgetedPurchaseTotal(verifiedShopping),verifiedCheckout=purchaseTotal(verifiedShopping);if(verifiedBudgetCost!==plan.cost||verifiedCheckout!==plan.checkoutCost||(budget!==null&&verifiedBudgetCost>budget+.001))throw Error('最终预算校验失败：菜单与购物清单金额不一致，请重新生成。');plan.generationAudit=buildGenerationAudit(plan,original,budget,fixedCost,candidates.length,complete.length,nutritionFeasible.length,eligible.length,rejections,fallback.cost,[index===0?'预算内综合评分最高':'已验证合格候选中采购成本最低','保底方案在后续优化失败时仍会保留'],score);plan.notices=noticesForPlan({...plan,notices:undefined});delete (plan as Plan&{candidatePortionFactor?:number}).candidatePortionFactor;}
 return {request:{profile,preferences:original,prices},plans:selected};
}

function buildGenerationAudit(plan:Plan,p:Preferences,budget:number|null,fixedCost:number,rawCandidateCount:number,completeCandidateCount:number,nutritionFeasibleCandidateCount:number,feasibleCandidateCount:number,rejectedCandidates:CandidateRejection[],bestKnownCost:number|null,selectedReason:string[],scoreBreakdown?:OptimizationScoreBreakdown){
 const nutrition=assessNutritionCoverage(plan.profile,p.mealStatuses,plan.coverage),nutritionWarnings=[...nutrition.issues,...plan.warnings.filter(message=>/热量|蛋白质|脂肪|碳水|营养/.test(message))];
 return {budget,fixedPurchaseCost:fixedCost,availableBudget:budget===null?null:money(Math.max(0,budget-fixedCost)),rawCandidateCount,completeCandidateCount,nutritionFeasibleCandidateCount,feasibleCandidateCount,bestKnownCost,provenMinimumCost:null,searchStatus:'feasible' as const,searchTerminationReason:'确定性多路径有限搜索完成；结果是已验证候选，不代表理论全局最优。',fallbackPreserved:true,selectedReason,scoreBreakdown,rejectedCandidates,purchases:plan.shopping.map(item=>({foodId:item.foodId,requiredGrams:item.grams,inventoryUsed:item.inventoryUsed??0,purchasedGrams:item.purchasedGrams,packCount:item.packCount,purchaseCost:item.cost,budgetCategory:item.budgetCategory??'weekly'})),nutritionCheck:{passed:nutrition.passed,coverage:plan.coverage,warnings:nutritionWarnings,minimumCoverage:nutrition.minimum},finalBudgetCheck:{passed:budget===null||plan.cost<=budget+.001,budgetCost:plan.cost,checkoutCost:plan.checkoutCost??plan.cost,budget}};
}

function choose(profile:Profile,p:Preferences,prices:PriceMap,economy:boolean,forceCheap=false,seed=1,options:GenerationOptions={}):Plan{
 const all=plannerFoods(p),tokens=excludedTokens(p.excluded),blocked=excludedFoodIds(p,all),feedback=p.feedback??{},equipment=p.equipment??['炒锅','煮锅','电饭煲'],random=seeded(seed+p.days*97+(economy?13:0)),portionFactor=Math.max(.75,Math.min(1,options.portionFactor??1)),preserveComposition=options.preserveComposition===true;
 const personal:CatalogDish[]=(p.personalRecipes??[]).filter(r=>r.recommend&&r.kind!=='complete'&&!recommendationIssues(r).length).map(r=>{const c=calculateRecipe(r),animal=c.standard.find(i=>meatIds.has(i.foodId)||all[i.foodId].animalProtein);return {id:r.id,name:r.name,kind:r.kind==='vegetable'?'vegetable':'meat',category:animal?'personal-animal':r.kind==='vegetable'?'vegetable':'tofu',ingredients:c.standard,instructions:r.instructions,cookTime:r.cookTime,equipment:r.equipment,cuisine:r.cuisine,storage:r.storage,freezerFriendly:r.freezerFriendly,flavors:[]};});
 const safe=(ingredients:Ingredient[])=>ingredients.every(i=>all[i.foodId]&&!blocked.has(i.foodId)&&!isExcluded(all[i.foodId],tokens));
 const styleFor=(type:'lunch'|'dinner')=>type==='lunch'?p.lunchStyle:p.dinnerStyle,flexible=(style:string)=>['随机','中西混搭','高蛋白','简单快手'].includes(style),matchesStyle=(d:CatalogDish,style:string)=>flexible(style)||d.cuisine===style||(style==='西式简餐'&&d.cuisine==='西式');
 const mainTypes=(['lunch','dinner'] as const).filter(type=>p.meals.includes(type)),activeStyles=[...new Set(mainTypes.map(styleFor))];
 const base=[...controlledDishVariants(homeDishes,all),...westernDishes,...personal].filter(d=>feedback[d.id]!=='never'&&safe(d.ingredients)&&d.equipment.every(e=>equipment.includes(e))&&(!p.freezer||p.days<=2||d.freezerFriendly)&&(d.kind==='vegetable'||d.kind==='meat')&&(!activeStyles.length||activeStyles.some(style=>matchesStyle(d,style))));
 const selectedFamilies=new Set(p.proteins.map(proteinFamily)),preferred=(d:CatalogDish)=>{const id=mainProtein(d,all);return d.kind!=='meat'||!id||selectedFamilies.has(proteinFamily(id));},animal=(d:CatalogDish)=>['pork','beef','chicken','seafood','personal-animal'].includes(d.category);
 const meatAll=base.filter(d=>d.kind==='meat'&&(forceCheap||animal(d))&&preferred(d)),vegAll=base.filter(d=>d.kind==='vegetable'),counts=desiredDishCounts(p,economy,preserveComposition),adjustments:string[]=[];
 const ingredientCost=(items:Ingredient[])=>items.reduce((s,i)=>s+i.grams/all[i.foodId].unitGrams*(prices[i.foodId]??all[i.foodId].referencePrice),0),purchaseCostFor=(items:Ingredient[])=>money(merge(items).reduce((sum,item)=>{if(isPantry(item.foodId,p)||reserveIds.has(item.foodId))return sum;const food=all[item.foodId],spec=p.packageSizes?.[item.foodId]??purchaseSpec(item.foodId,p),need=Math.max(0,item.grams-(p.inventory?.[item.foodId]??0)),purchased=spec.mode==='pack'?Math.ceil((need-1e-8)/spec.grams)*spec.grams:Math.ceil((need-1e-8)/25)*25;return sum+purchased/food.unitGrams*(prices[item.foodId]??food.referencePrice);},0)),priority=new Set(p.priorityProteins??[]);
 const proteinStats=new Map<string,{coverage:number;cost:number;priority:boolean;liked:boolean}>();for(const d of meatAll){const id=mainProtein(d,all);if(!id)continue;const old=proteinStats.get(id)??{coverage:0,cost:0,priority:priority.has(id)||[...priority].some(v=>proteinFamily(v)===proteinFamily(id)),liked:false};old.coverage++;old.cost+=ingredientCost(d.ingredients);old.liked ||= feedback[d.id]==='like';proteinStats.set(id,old);}
 const proteinLuck=new Map([...proteinStats].map(([id])=>[id,random()])),lockedProteins=(options.lockedCoreIngredients?.proteins??[]).filter(id=>proteinStats.has(id));
 const proteinEfficiency=(id:string)=>{const food=all[id],price=prices[id]??food?.referencePrice??Infinity;return food&&food.protein>0?price/food.unitGrams/(food.protein/100):Infinity;};
 const rankedProteins=[...proteinStats].sort((a,b)=>(forceCheap?proteinEfficiency(a[0])-proteinEfficiency(b[0]):0)||Number(b[1].priority)-Number(a[1].priority)||Number(b[1].liked)-Number(a[1].liked)||b[1].coverage-a[1].coverage||(proteinLuck.get(a[0])!-proteinLuck.get(b[0])!)).map(([id])=>id),styleProteins=activeStyles.filter(style=>!flexible(style)).map(style=>rankedProteins.find(id=>meatAll.some(d=>mainProtein(d,all)===id&&matchesStyle(d,style)))).filter((id):id is string=>!!id);
 const proteinCandidates=lockedProteins.length?lockedProteins:[...new Set([...styleProteins,...rankedProteins])],distinctProteinFamilies:string[]=[];for(const id of proteinCandidates)if(!distinctProteinFamilies.some(chosen=>proteinFamily(chosen)===proteinFamily(id)))distinctProteinFamilies.push(id);for(const id of proteinCandidates)if(!distinctProteinFamilies.includes(id))distinctProteinFamilies.push(id);const coreProteins=distinctProteinFamilies.slice(0,Math.min(2,proteinStats.size));
 const vegStats=new Map<string,{coverage:number;cost:number}>();for(const d of vegAll){const id=mainVegetable(d,all);if(!id)continue;const old=vegStats.get(id)??{coverage:0,cost:0};old.coverage++;old.cost+=ingredientCost(d.ingredients);vegStats.set(id,old);}
 const vegLuck=new Map([...vegStats].map(([id])=>[id,random()])),lockedVegetables=(options.lockedCoreIngredients?.vegetables??[]).filter(id=>vegStats.has(id));
 const rankedVegetables=[...vegStats].sort((a,b)=>(forceCheap?a[1].cost-b[1].cost:0)||b[1].coverage-a[1].coverage||a[1].cost-b[1].cost||(vegLuck.get(a[0])!-vegLuck.get(b[0])!)).map(([id])=>id),styleVegetables=activeStyles.filter(style=>!flexible(style)).map(style=>rankedVegetables.find(id=>vegAll.some(d=>mainVegetable(d,all)===id&&matchesStyle(d,style)))).filter((id):id is string=>!!id);
 const coreVegetables=(lockedVegetables.length?lockedVegetables:[...new Set([...styleVegetables,...rankedVegetables])]).slice(0,Math.min(2,vegStats.size));
 const dishLuck=new Map([...meatAll,...vegAll].map(d=>[d.id,random()])),dishScore=(d:CatalogDish)=>(forceCheap?purchaseCostFor(d.ingredients):ingredientCost(d.ingredients))+d.ingredients.filter(i=>all[i.foodId]?.category==='vegetable'&&!coreVegetables.includes(i.foodId)).length*6+(feedback[d.id]==='like'?-8:0)+d.cookTime*.08+(dishLuck.get(d.id)??0)*3;
 function selectPool(source:CatalogDish[],wanted:number,core:string[],key:(d:CatalogDish)=>string,style:string){const styled=source.filter(d=>core.includes(key(d))&&matchesStyle(d,style)&&feedback[d.id]!=='dislike').sort((a,b)=>dishScore(a)-dishScore(b)||a.id.localeCompare(b.id));let pool=styled;if(new Set(pool.map(d=>d.id)).size<wanted){pool=[...pool,...source.filter(d=>core.includes(key(d))&&matchesStyle(d,style)&&feedback[d.id]==='dislike')];if(pool.length>styled.length)adjustments.push('菜系内普通候选不足，已少量使用标记为“不喜欢”的菜。');}const chosen:CatalogDish[]=[];for(const id of core){const d=pool.find(v=>key(v)===id&&!chosen.some(c=>c.id===v.id));if(d&&chosen.length<wanted)chosen.push(d);}for(const d of pool)if(chosen.length<wanted&&!chosen.some(c=>c.id===d.id))chosen.push(d);if(chosen.length<wanted&&chosen.length)adjustments.push(`${style}候选不足，保持所选菜系并重复安全菜式。`);return chosen;}
 const groupStyles=activeStyles.length?activeStyles:['随机'],allocation=(wanted:number,index:number)=>groupStyles.length===1?wanted:Math.max(1,Math.floor(wanted/groupStyles.length)+(index<wanted%groupStyles.length?1:0));
 const meatPool=[...new Map(groupStyles.flatMap((style,index)=>selectPool(meatAll,allocation(counts.meat,index),coreProteins,d=>mainProtein(d,all),style)).map(d=>[d.id,d])).values()],vegetablePool=[...new Map(groupStyles.flatMap((style,index)=>selectPool(vegAll,allocation(counts.vegetable,index),coreVegetables,d=>mainVegetable(d,all),style)).map(d=>[d.id,d])).values()];
 const neutralChineseIds=new Set(['veg_002','veg_003','veg_004']),neutralChinese=homeDishes.filter(d=>neutralChineseIds.has(d.id)&&safe(d.ingredients)&&d.equipment.every(e=>equipment.includes(e))&&feedback[d.id]!=='never');
 const isWestern=(style:string)=>style==='西式'||style==='西式简餐';
 const meatPools=Object.fromEntries(mainTypes.map(type=>[type,meatPool.filter(d=>matchesStyle(d,styleFor(type)))])) as Record<'lunch'|'dinner',CatalogDish[]>,vegetablePools=Object.fromEntries(mainTypes.map(type=>[type,vegetablePool.filter(d=>matchesStyle(d,styleFor(type))) ])) as Record<'lunch'|'dinner',CatalogDish[]>,vegetableFallbackPools=Object.fromEntries(mainTypes.map(type=>[type,isWestern(styleFor(type))?neutralChinese:[]])) as Record<'lunch'|'dinner',CatalogDish[]>;
 const meals:Meal[]=[],usedRecipes:Recipe[]=[],uses=new Map<string,number>(),meatCursors={lunch:Math.floor(random()*Math.max(1,meatPools.lunch?.length??1)),dinner:Math.floor(random()*Math.max(1,meatPools.dinner?.length??1))},vegCursors={lunch:Math.floor(random()*Math.max(1,vegetablePools.lunch?.length??1)),dinner:Math.floor(random()*Math.max(1,vegetablePools.dinner?.length??1))};let missingMeat=0,missingVeg=0,missingBreakfast=0,missingCarb=0,duplicateSides=0;
 const sideKey=(id:string)=>['pepper','fresh-chili'].includes(id)?'pepper-family':id;
 const prominentSides=(dish:CatalogDish)=>new Set(dish.ingredients.filter(i=>all[i.foodId]?.category==='vegetable'&&!['onion','garlic','ginger'].includes(i.foodId)&&i.grams>=20).map(i=>sideKey(i.foodId)));
 const fixedForDay=(day:number)=>p.fixedFoods.filter(f=>(!f.days?.length||f.days.includes(day))&&(f.frequency==='daily'||day===0)),take=(pool:CatalogDish[],cursor:number,dayIds:Set<string>,usedSides=new Set<string>(),preferred?:(dish:CatalogDish)=>boolean)=>{const noSideRepeat=(d:CatalogDish)=>![...prominentSides(d)].some(id=>usedSides.has(id)),passes=[(d:CatalogDish)=>(!preferred||preferred(d))&&noSideRepeat(d),(d:CatalogDish)=>!preferred||preferred(d),noSideRepeat,()=>true];for(const pass of passes)for(let step=0;step<pool.length;step++){const d=pool[(cursor+step)%pool.length];if(dayIds.has(d.id)||!pass(d))continue;const duplicate=!noSideRepeat(d);return {d,next:(cursor+step+1)%pool.length,duplicate};}return {d:undefined,next:cursor,duplicate:false};};
 const targets=calculateNutritionTargets(profile),snackCalories=p.snackEnabled?NUTRITION_CONFIG.defaultSnackCalories:0,planningCalories=Math.max(0,targets.calories-snackCalories),baseMealTarget=calculateMealNutritionTarget(targets,p.mealStatuses,snackCalories),baseDistribution=mealStatusDistribution(p.mealStatuses);
 for(let day=0;day<p.days;day++){const dayIds=new Set<string>();for(const type of ['breakfast','lunch','dinner'] as const){if(!p.meals.includes(type))continue;if(type!=='breakfast'&&day>=2&&!p.freezer){meals.push({day,type,recipeId:`unavailable-${day}-${type}`,name:'暂未安排',emoji:'⚠',ingredients:[],nutrition:zeroNutrition(),fixedLabels:[],unavailableReason:'未启用冷冻，集中备餐后的主餐无法安全覆盖到这一天。'});continue;}
  const fixed=(type===(p.meals.includes('breakfast')?'breakfast':p.meals.includes('lunch')?'lunch':'dinner'))?fixedForDay(day):[],fixedIngredients=merge(fixed.flatMap(f=>f.ingredients)),fixedLabels=fixed.map(f=>f.label);let parts:Dish[]=[],ingredients:Ingredient[]=[],recipe:Recipe;
  if(type==='breakfast'){
   if(fixed.length>=2){ingredients=merge(fixedIngredients);recipe={id:`fixed-breakfast-${day}`,name:fixedLabels.join('＋'),mealType:'breakfast',cuisine:['简单快手'],flavors:['清淡'],ingredients,instructions:['按你的固定早餐安排食用。'],cookTime:0,emoji:'🥣',servingItems:[]};}
   else{
    const personalBreakfast:Recipe[]=(p.personalRecipes??[]).filter(r=>r.recommend&&r.kind==='complete'&&!recommendationIssues(r).length&&r.equipment.every(e=>equipment.includes(e))).map(r=>{const standard=calculateRecipe(r).standard;return {id:r.id,name:r.name,mealType:'breakfast',cuisine:[r.cuisine],flavors:[],ingredients:standard,instructions:r.instructions,cookTime:r.cookTime,emoji:'🥣',servingItems:[{id:'prepared',label:r.name,foodIds:[...new Set(standard.map(i=>i.foodId))]}]};});
    const milkId=p.milkPreference==='lowFat'?'milk':'whole-milk',systemBreakfasts=breakfastCatalog.map(r=>({...r,ingredients:r.ingredients.map(i=>['milk','whole-milk'].includes(i.foodId)?{...i,foodId:milkId}:{...i})}));
    const pool=[...systemBreakfasts,...personalBreakfast].filter(r=>safe(r.ingredients)&&feedback[r.id]!=='never'&&(r.equipment??[]).every(e=>equipment.includes(e))&&r.cookTime<=(p.prepMinutes??90)&&(r.id.startsWith('template-')||r.id.startsWith('public-')||r.ingredients.some(i=>['carb','fruit'].includes(all[i.foodId]?.category)||i.foodId==='egg')));
    const fixedHasDrink=fixedIngredients.some(i=>all[i.foodId]?.category==='drink'),withoutDuplicateDrink=fixedHasDrink?pool.filter(r=>!r.ingredients.some(i=>all[i.foodId]?.category==='drink')):pool,usablePool=withoutDuplicateDrink.length?withoutDuplicateDrink:pool,breakfastLuck=new Map(usablePool.map(r=>[r.id,random()]));
     const matchesBreakfastPreference=(r:Recipe,value:string)=>value==='随便'||value==='水果'&&r.ingredients.some(item=>all[item.foodId]?.category==='fruit')||value==='燕麦拿铁'&&(r.name.includes('燕麦拿铁')||r.ingredients.some(item=>['oat-latte','oat-milk'].includes(item.foodId)))||value==='拿铁'&&r.name.includes('拿铁')||r.ingredients.some(item=>{const food=all[item.foodId];return food&&[food.name,...food.aliases].some(name=>name.includes(value));}),breakfastPreference=(r:Recipe)=>(p.breakfastFoods??[]).filter(value=>matchesBreakfastPreference(r,value)).length*-4+(p.breakfastDislikes??[]).filter(value=>matchesBreakfastPreference(r,value)).length*8,filtered=usablePool.map(r=>({...r,ingredients:r.ingredients.filter(i=>!fixedIngredients.some(f=>f.foodId===i.foodId)&&!(fixedHasDrink&&all[i.foodId].category==='drink'))})).filter(r=>r.ingredients.length&&fixed.length+breakfastServingParts(r,r.ingredients).length<=2).sort((a,b)=>(economy?purchaseCostFor(a.ingredients)-purchaseCostFor(b.ingredients):breakfastEffort(a,all)-breakfastEffort(b,all))||breakfastPreference(a)-breakfastPreference(b)||breakfastEffort(a,all)-breakfastEffort(b,all)||(breakfastLuck.get(a.id)!-breakfastLuck.get(b.id)!)*2),nourishing=filtered.filter(r=>nutritionFor(r.ingredients,all).calories>=100),breakfasts=nourishing.length?nourishing:filtered,chosen=economy?breakfasts[0]:breakfasts[(day+Math.floor(random()*Math.max(1,Math.min(4,breakfasts.length))))%Math.max(1,Math.min(4,breakfasts.length))];
    if(!chosen){if(fixed.length){ingredients=merge(fixedIngredients);recipe={id:`fixed-breakfast-${day}`,name:fixedLabels.join('＋'),mealType:'breakfast',cuisine:['简单快手'],flavors:['清淡'],ingredients,instructions:['按你的固定早餐安排食用。'],cookTime:0,emoji:'🥣',servingItems:[]};}else{missingBreakfast++;continue;}}
    else{ingredients=merge([...chosen.ingredients,...fixedIngredients]);recipe={...chosen,ingredients,name:fixedLabels.length?[...fixedLabels,chosen.name].join('＋'):chosen.name};}
   }
   }else{const count=economy&&!preserveComposition?1:type==='lunch'?p.lunchComposition==='double'?2:p.lunchComposition==='alternate'?day%2?1:2:1:p.dinnerComposition==='double'?2:1,typedMeat=meatPools[type]??[],typedVegetables=vegetablePools[type]??[],usedSides=new Set<string>(),mealIds=new Set<string>();let firstMeatFamily='';for(let i=0;i<count;i++){const picked=take(typedMeat,meatCursors[type],mealIds,usedSides,i===1&&firstMeatFamily?(dish)=>proteinFamily(mainProtein(dish,all))!==firstMeatFamily:undefined);meatCursors[type]=picked.next;const selected=picked.d;if(!selected){missingMeat++;continue;}if(picked.duplicate)duplicateSides++;if(!firstMeatFamily)firstMeatFamily=proteinFamily(mainProtein(selected,all));for(const side of prominentSides(selected))usedSides.add(side);const animalIngredient=selected.ingredients.find(i=>meatIds.has(i.foodId)||all[i.foodId].animalProtein),targetGrams=(count===2?100:150)*portionFactor,factor=selected.category==='personal-animal'?1:animalIngredient?targetGrams/animalIngredient.grams:1;parts.push({...selected,ingredients:selected.ingredients.map(i=>({...i,grams:i.grams*factor}))});mealIds.add(selected.id);dayIds.add(selected.id);uses.set(selected.id,(uses.get(selected.id)??0)+1);}let pickedVeg=take(typedVegetables,vegCursors[type],mealIds,usedSides);if(!pickedVeg.d&&isWestern(styleFor(type))){pickedVeg=take(vegetableFallbackPools[type]??[],0,mealIds,usedSides);if(pickedVeg.d)adjustments.push('西式素菜候选不足，已搭配清淡中式蔬菜。');}vegCursors[type]=pickedVeg.next;if(pickedVeg.d){if(pickedVeg.duplicate)duplicateSides++;parts.push({...pickedVeg.d,ingredients:pickedVeg.d.ingredients.map(i=>({...i}))});mealIds.add(pickedVeg.d.id);dayIds.add(pickedVeg.d.id);uses.set(pickedVeg.d.id,(uses.get(pickedVeg.d.id)??0)+1);}else missingVeg++;
   const allowedCarbs=preferredStaples(type,p.carbs).filter(id=>all[id]&&all[id].category==='carb'&&!blocked.has(id)&&!isExcluded(all[id],tokens)&&canCookStaple(id,equipment)),preferred=type==='lunch'?allowedCarbs.filter(id=>LUNCH_STAPLES.includes(id)):allowedCarbs.filter(id=>DINNER_STAPLES.includes(id)),source=preferred.length?preferred:allowedCarbs,carb=source[(day+Math.floor(random()*Math.max(1,source.length)))%Math.max(1,source.length)];if(!carb)missingCarb++;if(carb){const remaining=Math.max(120,baseMealTarget.calories*(baseDistribution.weights[type]??.4)-nutritionFor(parts.flatMap(d=>d.ingredients),all).calories),grams=Math.max(GRAIN_STAPLES.has(carb)?40:75,Math.min(GRAIN_STAPLES.has(carb)?100:250,Math.round(remaining/all[carb].calories*100/5)*5));parts.push({id:`staple-${carb}`,name:all[carb].name,kind:'staple',ingredients:[{foodId:carb,grams}],instructions:['按清单称取生重；米面按包装说明煮熟，薯类切块蒸煮至熟。']});}ingredients=merge([...parts.flatMap(d=>d.ingredients),...fixedIngredients]);recipe={id:`meal-${day}-${type}`,name:parts.map(d=>d.name).join('＋'),mealType:'main',cuisine:[type==='lunch'?p.lunchStyle:p.dinnerStyle],flavors:[],ingredients,instructions:parts.flatMap(d=>d.instructions),cookTime:Math.max(0,...parts.map(d=>(d as CatalogDish).cookTime??10)),emoji:'🍱',dishes:parts};}
  usedRecipes.push(recipe);meals.push({day,type,name:recipe.name,recipeId:recipe.id,emoji:recipe.emoji,ingredients,nutrition:nutritionFor(ingredients,all),fixedLabels,fixedFoodIds:fixed.map(f=>f.id),fixedIngredients,dishes:parts});
 }}
 const breakfastAndLunchPlanned=p.mealStatuses.breakfast==='planned'&&p.mealStatuses.lunch==='planned',compactBreakfastPossible=meals.filter(m=>m.type==='breakfast').every(m=>nutritionFor(m.fixedIngredients??[],all).calories<=planningCalories*.15+.01),lunchNeedsMore=meals.filter(m=>m.type==='lunch').some(m=>m.nutrition.calories>planningCalories*(baseDistribution.weights.lunch??0)+.01),dynamicBreakfast=breakfastAndLunchPlanned&&compactBreakfastPossible&&lunchNeedsMore,effectiveWeights=dynamicBreakfast?COMPACT_BREAKFAST_WEIGHTS:DEFAULT_MEAL_WEIGHTS,distribution=mealStatusDistribution(p.mealStatuses,effectiveWeights),mealTarget=calculateMealNutritionTarget(targets,p.mealStatuses,snackCalories,effectiveWeights),capMultiplier=1;let calorieCapExceededByFixed=false;
 if(dynamicBreakfast)adjustments.push('早餐采用 1–2 样快手组合，已将 5% 热量从早餐调整到午餐；当前比例为 15% / 55% / 30%。');
 for(const meal of meals){
  const cap=planningCalories*(distribution.weights[meal.type]??0)*capMultiplier,fixed=meal.fixedIngredients??[],fixedCalories=nutritionFor(fixed,all).calories;
  if(fixedCalories>cap+.01){meal.dishes=[];meal.ingredients=merge(fixed);meal.nutrition=nutritionFor(meal.ingredients,all);continue;}
  if(meal.nutrition.calories<=cap+.01)continue;
  if(meal.dishes?.length){
   const staples=meal.dishes.filter(d=>d.kind==='staple');
   for(const staple of staples)for(const ingredient of staple.ingredients){const floor=['rice','brown-rice'].includes(ingredient.foodId)?30:['pasta','noodles'].includes(ingredient.foodId)?35:75;ingredient.grams=Math.min(ingredient.grams,Math.max(floor,ingredient.grams-(meal.nutrition.calories-cap)/(all[ingredient.foodId].calories/100)));}
   meal.ingredients=merge([...meal.dishes.flatMap(d=>d.ingredients),...fixed]);meal.nutrition=nutritionFor(meal.ingredients,all);
   const nonFixedCalories=Math.max(0,meal.nutrition.calories-fixedCalories),available=Math.max(0,cap-fixedCalories),meats=meal.dishes.filter(d=>d.kind==='meat');
   if(meats.length>1&&nonFixedCalories>0&&available/nonFixedCalories<.7){const removed=meats[meats.length-1];meal.dishes=meal.dishes.filter(d=>d!==removed);adjustments.push(`${mealNames[meal.type]}为满足热量目标，已由两荤调整为一荤一素。`);meal.ingredients=merge([...meal.dishes.flatMap(d=>d.ingredients),...fixed]);meal.nutrition=nutritionFor(meal.ingredients,all);}
   const adjustableCalories=Math.max(0,meal.nutrition.calories-fixedCalories),factor=adjustableCalories>0?Math.min(1,Math.max(0,(cap-fixedCalories)/adjustableCalories)):1;
   if(factor<1)for(const dish of meal.dishes)dish.ingredients=scaleIngredients(dish.ingredients,factor);
   const practical=fitPracticalDishes(meal.dishes,fixed,cap,all);meal.dishes=practical.dishes;
   if(practical.removed.length)adjustments.push(`${mealNames[meal.type]}为避免不足半拳的小份量，已取消${practical.removed.map(d=>d.name).join('、')}。`);
   meal.ingredients=merge([...meal.dishes.flatMap(d=>d.ingredients),...fixed]);
  }else{
   const body=subtractIngredients(meal.ingredients,fixed),bodyCalories=nutritionFor(body,all).calories,factor=bodyCalories>0?Math.min(1,Math.max(0,(cap-fixedCalories)/bodyCalories)):1;
   meal.ingredients=merge([...scaleIngredients(body,factor),...fixed]);
  }
  meal.nutrition=nutritionFor(meal.ingredients,all);
 }
 const packageOptimizations=optimizePackedQuantities(meals,p,all);
 for(const meal of meals){const cap=planningCalories*(distribution.weights[meal.type]??0)*capMultiplier,removed=fitMealToCap(meal,cap,all);if(removed.length)adjustments.push(`${mealNames[meal.type]}在采购优化后为保持至少半拳，已取消${removed.map(d=>d.name).join('、')}。`);}
 for(const change of packageOptimizations.values())adjustments.push(change.note);
 for(let day=0;day<p.days;day++){
  const daily=meals.filter(m=>m.day===day),dayCap=mealTarget.calories,fixedCalories=daily.reduce((sum,meal)=>sum+nutritionFor(meal.fixedIngredients??[],all).calories,0);
  if(fixedCalories>dayCap+.1){calorieCapExceededByFixed=true;for(const meal of daily)fitMealToCap(meal,nutritionFor(meal.fixedIngredients??[],all).calories,all);continue;}
  let overflow=daily.reduce((sum,meal)=>sum+meal.nutrition.calories,0)-dayCap;
  for(const type of ['breakfast','lunch','dinner'] as const){if(overflow<=.1)break;const meal=daily.find(item=>item.type===type);if(!meal)continue;const fixed=nutritionFor(meal.fixedIngredients??[],all).calories,cap=Math.max(fixed,meal.nutrition.calories-overflow),removed=fitMealToCap(meal,cap,all);if(removed.length)adjustments.push(`第 ${day+1} 天${mealNames[type]}为满足全天热量目标，已取消${removed.map(d=>d.name).join('、')}。`);overflow=daily.reduce((sum,item)=>sum+item.nutrition.calories,0)-dayCap;}
  if(overflow>.1){for(const meal of daily)fitMealToCap(meal,nutritionFor(meal.fixedIngredients??[],all).calories,all);}
 }
 for(const meal of meals){
  const fixed=meal.fixedIngredients??[],items=[] as NonNullable<Meal['calorieItems']>;
  if(meal.dishes?.length){for(const dish of meal.dishes)items.push({id:dish.id,label:dish.name,kind:dish.kind,calories:nutritionFor(dish.ingredients,all).calories,portionLabel:portionLabel(dish.ingredients,all)});}
  else{const body=subtractIngredients(meal.ingredients,fixed),recipe=usedRecipes.find(r=>r.id===meal.recipeId);if(body.length&&recipe){for(const part of breakfastServingParts(recipe,body)){const calories=nutritionFor(part.ingredients,all).calories;if(calories>.01)items.push({id:`${recipe.id}-${part.id}`,label:part.label,kind:'breakfast',calories,portionLabel:portionLabel(part.ingredients,all)});}}}
  const assignedFixed=fixedForDay(meal.day).filter(food=>meal.fixedFoodIds?.includes(food.id)??meal.fixedLabels.includes(food.label));for(const fixedFood of assignedFixed){const calories=nutritionFor(fixedFood.ingredients,all).calories;if(calories>.01)items.push({id:fixedFood.id,label:fixedFood.label,kind:'fixed',calories,portionLabel:portionLabel(fixedFood.ingredients,all)});}meal.calorieItems=items;
 }
 const shopping=shoppingFor(meals,p,prices,all,packageOptimizations),reserveCost=money(shopping.filter(i=>i.budgetCategory==='reserve').reduce((s,i)=>s+i.cost,0)),budgetCost=budgetedPurchaseTotal(shopping),checkoutCost=purchaseTotal(shopping),purchaseCost=checkoutCost,consumedCost=money(shopping.reduce((s,i)=>s+i.consumedCost,0)),cost=budgetCost,dailyNutrition=scaleNutrition(meals.reduce((s,m)=>addNutrition(s,m.nutrition),zeroNutrition()),1/p.days),coverage=calculateNutritionCoverage(dailyNutrition,mealTarget);
 const unique=[...new Map([...meatPool,...vegetablePool].map(d=>[d.id,d])).values()],prepTime=batchPrepTime(unique,uses),prepLimit=p.prepMinutes??90;if(prepTime>prepLimit&&prepTime<=prepLimit+15)adjustments.push(`批量备餐预计 ${prepTime} 分钟，比原设置多 ${prepTime-prepLimit} 分钟。`);
 const warnings:string[]=[...calorieWarnings(profile,targets)],skippedForStorage=p.freezer?0:Math.max(0,p.days-2)*p.meals.filter(m=>m!=='breakfast').length,missing=missingMeat+missingVeg+missingBreakfast+missingCarb+skippedForStorage;if(calorieCapExceededByFixed)warnings.push('固定食物本身已超过全天热量上限；系统保留了你的固定食物，无法在不修改它的情况下满足目标。');if(missing)warnings.push(`硬性条件下仍有 ${missing} 个餐食组成未排满（荤菜 ${missingMeat}、素菜 ${missingVeg}、早餐 ${missingBreakfast}、主食 ${missingCarb}${skippedForStorage?'，另有无冷冻条件下的后续主餐':''}）。请增加可用食材或厨具、允许冷冻，或减少天数。`);if(duplicateSides)warnings.push(`有 ${duplicateSides} 处同餐主要配菜重复：当前菜系、忌口或预算下没有更合适的无重复候选。`);if(prepTime>prepLimit+15)warnings.push(`所选模式的批量备餐预计需要 ${prepTime} 分钟，超过允许自动放宽后的 ${prepLimit+15} 分钟；请增加时间、减少天数或改用方便备餐。`);if(coverage.protein<85)warnings.push(`当前完整餐次的正餐蛋白质覆盖约 ${Math.round(coverage.protein)}%，低于 85% 目标；可增加预算或调整蛋白选择。`);if(p.budgetMode!=='unlimited'&&cost+.01<p.budget*.9)warnings.push(`当前核心食材与包装组合的采购支出为预算的 ${Math.round(cost/p.budget*100)}%；继续新增完整包装会降低利用率或超出预算。`);
 const actualPrefs=economy&&!preserveComposition?{...p,lunchComposition:'single' as const,dinnerComposition:'single' as const}:p,primary=[...new Set(meals.flatMap(m=>m.dishes??[]).filter(d=>d.kind==='meat').map(d=>mainProtein(d as CatalogDish,all)).filter(Boolean))],allMeat=meals.flatMap(m=>m.dishes??[]).filter(d=>d.kind==='meat'),sourceCounts=primary.map(id=>[id,allMeat.filter(d=>proteinFamily(mainProtein(d as CatalogDish,all))===proteinFamily(id)).length] as const);
 for(const meal of meals)for(const ingredient of meal.ingredients)if(blocked.has(ingredient.foodId))throw Error(`安全检查失败：菜单仍包含忌口食材“${all[ingredient.foodId]?.name??ingredient.foodId}”`);
 const plan:Plan={id:crypto.randomUUID(),createdAt:new Date().toISOString(),algorithmVersion:11,generationSeed:seed,coreProteinIds:coreProteins,coreVegetableIds:coreVegetables,weekStart:options.weekStart??monday(),profile,preferences:actualPrefs,requestedPreferences:p,targets,mealTarget,coverageShare:distribution.share,mealWeights:distribution.weights,meals,recipes:usedRecipes,shopping,cost,budgetCost,reserveCost,checkoutCost,consumedCost,purchaseCost,fixedCost:fixedWeeklyPurchaseCost(p,prices),dailyNutrition,coverage,warnings:[...new Set(warnings)],adjustments:[...new Set(adjustments)],calorieCapExceededByFixed,diversity:{meatShare:allMeat.length?100:0,usedProteinIds:primary,unusedPreferredIds:p.proteins.filter(id=>!primary.some(used=>proteinFamily(used)===proteinFamily(id))),dominantSourceShare:allMeat.length?Math.max(0,...sourceCounts.map(([,n])=>n))/allMeat.length*100:0},label:economy?'完整搭配低成本候选':p.prepMode==='convenience'?'方便备餐方案':'品质优先方案',prepTime};
 (plan as Plan&{candidatePortionFactor:number}).candidatePortionFactor=portionFactor;
 plan.notices=noticesForPlan(plan);return plan;
}

function mealKey(day:number,type:Meal['type']){return `${day}:${type}`;}
function adjustedPlan(base:Plan,nextMeals:Meal[],prices:PriceMap,label:string,changedMeals:string[]):Plan{
 const preferences=base.requestedPreferences??base.preferences,all=plannerFoods(preferences),meals=structuredClone(nextMeals),shopping=shoppingFor(meals,preferences,prices,all),budgetCost=budgetedPurchaseTotal(shopping),reserveCost=money(shopping.filter(item=>item.budgetCategory==='reserve').reduce((sum,item)=>sum+item.cost,0)),checkoutCost=purchaseTotal(shopping),dailyNutrition=scaleNutrition(meals.reduce((sum,meal)=>addNutrition(sum,meal.nutrition),zeroNutrition()),1/preferences.days),coverage=calculateNutritionCoverage(dailyNutrition,base.mealTarget),nutrition=assessNutritionCoverage(base.profile,preferences.mealStatuses,coverage);
 const draft={...base,meals,shopping,cost:budgetCost,budgetCost,reserveCost,checkoutCost,purchaseCost:checkoutCost,consumedCost:money(shopping.reduce((sum,item)=>sum+item.consumedCost,0)),dailyNutrition,coverage} as Plan;
 if(!isCompletePlan(draft,preferences))throw Error('调整后的方案无法保持全部餐次与一荤一素一主食结构。');
 if(!nutrition.passed)throw Error(`调整后的方案未通过营养保底：${nutrition.issues.join('；')}。`);
 if(preferences.budgetMode!=='unlimited'&&budgetCost>preferences.budget+.001)throw Error(`调整后计入预算的采购为 ¥${budgetCost.toFixed(2)}，超过 ¥${preferences.budget.toFixed(2)} 预算。`);
 const overCap=Array.from({length:preferences.days},(_,day)=>meals.filter(meal=>meal.day===day).reduce((sum,meal)=>sum+meal.nutrition.calories,0)).some(total=>total>base.mealTarget.calories*1.03+.1);if(overCap&&!base.calorieCapExceededByFixed)throw Error('调整后的方案超过每日热量上限。');
 const nutritionDelta={calories:dailyNutrition.calories-base.dailyNutrition.calories,protein:dailyNutrition.protein-base.dailyNutrition.protein,carbs:dailyNutrition.carbs-base.dailyNutrition.carbs,fat:dailyNutrition.fat-base.dailyNutrition.fat},plan:Plan={...draft,id:crypto.randomUUID(),createdAt:new Date().toISOString(),algorithmVersion:11,label,adjustments:[...(base.adjustments??[]),`${label}已重新校验整周营养、食品安全、采购包装与预算。`],costComparison:{beforeBudgetCost:base.cost,afterBudgetCost:budgetCost,difference:money(budgetCost-base.cost),changedMeals,nutritionDelta}};
 plan.generationAudit=buildGenerationAudit(plan,preferences,preferences.budgetMode==='unlimited'?null:preferences.budget,plan.fixedCost,1,1,1,1,[],budgetCost,[label,'调整失败时保留原菜单']);plan.notices=noticesForPlan({...plan,notices:undefined});return plan;
}
export function setMealLocked(plan:Plan,day:number,type:Meal['type'],locked:boolean):Plan{const key=mealKey(day,type),keys=new Set(plan.lockedMealKeys??[]);if(locked)keys.add(key);else keys.delete(key);return {...plan,lockedMealKeys:[...keys]};}
export function replacePlanMeal(plan:Plan,day:number,type:Meal['type'],prices:PriceMap={}):Plan{
 const key=mealKey(day,type);if(plan.lockedMealKeys?.includes(key))throw Error('这个餐次已锁定，请先取消锁定再换菜。');const preferences=plan.requestedPreferences??plan.preferences,current=plan.meals.find(meal=>meal.day===day&&meal.type===type);if(!current)throw Error('找不到要替换的餐次。');
 for(const offset of [97,193,389]){try{const generated=generatePlanVariants(plan.profile,preferences,prices,{seed:(plan.generationSeed??1)+offset,weekStart:plan.weekStart});for(const candidate of generated.plans){const replacement=candidate.meals.find(meal=>meal.day===day&&meal.type===type);if(!replacement||replacement.name===current.name)continue;try{return adjustedPlan(plan,plan.meals.map(meal=>meal.day===day&&meal.type===type?replacement:meal),prices,'单餐换菜',[`第 ${day+1} 天${mealNames[type]}：${current.name} → ${replacement.name}`]);}catch{continue;}}}catch{continue;}}
 throw Error('暂未找到同时保持其他餐次、营养、食品安全和预算的替代菜；已保留原菜单。');
}
export function optimizePlanCost(plan:Plan,prices:PriceMap={}):Plan{
 const preferences=plan.requestedPreferences??plan.preferences,budget=preferences.budgetMode==='unlimited'?plan.cost:Math.min(preferences.budget,plan.cost),request={...preferences,budget,budgetMode:'strict' as const},locked=new Set(plan.lockedMealKeys??[]),generated=generatePlanVariants(plan.profile,request,prices,{seed:(plan.generationSeed??1)+7919,weekStart:plan.weekStart}),candidates=generated.plans.sort((a,b)=>a.cost-b.cost);
 for(const candidate of candidates){const merged=candidate.meals.map(meal=>{const key=mealKey(meal.day,meal.type);return locked.has(key)?plan.meals.find(original=>mealKey(original.day,original.type)===key)??meal:meal;});try{const changed=merged.filter(meal=>plan.meals.find(original=>mealKey(original.day,original.type)===mealKey(meal.day,meal.type))?.name!==meal.name).map(meal=>`第 ${meal.day+1} 天${mealNames[meal.type]}`),optimized=adjustedPlan(plan,merged,prices,'整周省钱',changed);if(optimized.cost<=plan.cost+.001)return optimized;}catch{continue;}}
 throw Error('当前方案已没有通过全部约束且采购成本更低的组合；已保留原菜单。');
}
