import { foodById } from '@/data/foods';
import { breakfastCatalog, homeDishes, westernDishes, type CatalogDish } from '@/data/catalog';
import { mealNames } from './defaults';
import { addNutrition, calculateMealNutritionTarget, calculateNutritionCoverage, calculateNutritionTargets, calorieWarnings, COMPACT_BREAKFAST_WEIGHTS, DEFAULT_MEAL_WEIGHTS, mealStatusDistribution, scaleNutrition, zeroNutrition } from './nutrition';
import { NUTRITION_CONFIG } from './nutrition-config';
import { calculateRecipe, customAsFood, recommendationIssues } from './recipe-calculator';
import { isPantry, proteinFamily, purchaseSpec, meatIds, reserveIds } from './food-policy';
import { portionLabel, solidFists } from './portion-display';
import { excludedFoodIds, excludedTokens, isExcluded, money, validateInput } from './weekly-planner';
import type { Dish, Food, Ingredient, Meal, Plan, Preferences, PriceMap, Profile, Recipe, ShoppingItem } from './types';

export function merge(list:Ingredient[]):Ingredient[]{const map=new Map<string,number>();for(const i of list)map.set(i.foodId,(map.get(i.foodId)??0)+i.grams);return [...map].map(([foodId,grams])=>({foodId,grams}));}
export function plannerFoods(p:Preferences):Record<string,Food>{const all={...foodById};for(const r of p.personalRecipes??[])for(const c of r.customFoods??[]){const f=customAsFood(c);if(f)all[f.id]=f;}return all;}
export function nutritionFor(items:Ingredient[],all:Record<string,Food>){return items.reduce((n,i)=>{const f=all[i.foodId];if(!f)throw Error(`缺少食材数据：${i.foodId}`);return addNutrition(n,scaleNutrition(f,i.grams/100));},zeroNutrition());}
function subtractIngredients(total:Ingredient[],removed:Ingredient[]):Ingredient[]{const left=new Map(total.map(i=>[i.foodId,i.grams]));for(const item of removed)left.set(item.foodId,Math.max(0,(left.get(item.foodId)??0)-item.grams));return [...left].filter(([,grams])=>grams>1e-8).map(([foodId,grams])=>({foodId,grams}));}
function scaleIngredients(items:Ingredient[],factor:number):Ingredient[]{return items.map(i=>({...i,grams:i.grams*factor}));}
const GRAIN_STAPLES=new Set(['rice','brown-rice','pasta','noodles']);
const LUNCH_STAPLES=['rice','brown-rice'];
const DINNER_STAPLES=['sweet-potato','potato','yam'];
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

function desiredDishCounts(p:Preferences,economy:boolean){
 const convenience=p.prepMode==='convenience';let meat:number,vegetable:number;
 if(convenience){meat=p.days<=2?1:p.days===3?1:2;vegetable=p.days<=2?1:p.days===3?1:2;}
 else if(p.days<=2){meat=2;vegetable=2;}else if(p.days===3){meat=3;vegetable=2;}else{meat=4;vegetable=3;}
 const maxPerMeal=economy?1:Math.max(p.lunchComposition==='double'?2:1,p.dinnerComposition==='double'?2:1);
 return {meat:Math.max(meat,maxPerMeal),vegetable};
}
function mainProtein(d:CatalogDish,all:Record<string,Food>){return d.ingredients.find(i=>all[i.foodId]?.category==='protein')?.foodId??'';}
function mainVegetable(d:CatalogDish,all:Record<string,Food>){return d.ingredients.filter(i=>all[i.foodId]?.category==='vegetable').sort((a,b)=>b.grams-a.grams)[0]?.foodId??'';}
function batchPrepTime(dishes:CatalogDish[],uses:Map<string,number>){const base=dishes.reduce((s,d)=>s+d.cookTime,0),longest=Math.max(0,...dishes.map(d=>d.cookTime)),portionWork=dishes.reduce((s,d)=>s+Math.max(0,(uses.get(d.id)??1)-1)*.75,0);return Math.ceil(longest+base*.22+portionWork+12);}
export interface GenerationOptions {seed?:number;lockedCoreIngredients?:{proteins:string[];vegetables:string[]};weekStart?:string}
function seeded(seed:number){let value=seed>>>0;return()=>{value=(value*1664525+1013904223)>>>0;return value/4294967296;};}
function monday(value=new Date()){const d=new Date(value),day=(d.getDay()+6)%7;d.setHours(0,0,0,0);d.setDate(d.getDate()-day);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}

export function generatePlanVariants(profile:Profile,requested:Preferences,prices:PriceMap={},options:GenerationOptions={}):{request:{profile:Profile;preferences:Preferences;prices:PriceMap};plans:Plan[]}{
 const mealStatuses=requested.mealStatuses??{breakfast:requested.meals.includes('breakfast')?'planned' as const:'self_managed' as const,lunch:requested.meals.includes('lunch')?'planned' as const:'self_managed' as const,dinner:requested.meals.includes('dinner')?'planned' as const:'self_managed' as const};
 const normalized={...structuredClone(requested),mealStatuses,meals:(['breakfast','lunch','dinner'] as const).filter(type=>mealStatuses[type]==='planned'),budgetMode:requested.budgetMode==='unlimited'?'unlimited' as const:'strict' as const,budgetBasis:'purchase' as const};
 validateInput(profile,{...normalized,packageSizes:Object.fromEntries(Object.entries(normalized.packageSizes??{}).filter(([id])=>foodById[id]))},Object.fromEntries(Object.entries(prices).filter(([id])=>foodById[id])));
 if(!normalized.prepMode||!['convenience','quality'].includes(normalized.prepMode))throw Error('请先选择方便备餐或品质优先模式');
 normalized.priorityProteins=(normalized.priorityProteins??[]).filter(id=>normalized.proteins.includes(id));
 for(const spec of Object.values(normalized.packageSizes??{}))if(!Number.isFinite(spec.grams)||spec.grams<=0||spec.grams>20000||!['pack','weight'].includes(spec.mode)||!spec.label.trim())throw Error('采购规格无效');
 if(!Number.isFinite(normalized.prepMinutes??90)||(normalized.prepMinutes??90)<15)throw Error('备餐时间请填写至少15分钟');
 const seed=Number.isInteger(options.seed)?options.seed!>>>0:crypto.getRandomValues(new Uint32Array(1))[0],original=structuredClone(normalized),exact=choose(profile,original,prices,false,false,seed,options);
 if(normalized.budgetMode==='unlimited'||exact.cost<=normalized.budget+.001)return {request:{profile,preferences:original,prices},plans:[exact]};
 const economy=choose(profile,original,prices,true,true,seed,options);economy.label='完整搭配最低成本版';economy.adjustments=[...(economy.adjustments??[]),'预算不足时午餐调整为一荤一素，保留正常份量与完整餐盘。'];
 if(economy.cost<=normalized.budget+.001)return {request:{profile,preferences:original,prices},plans:[economy]};
 economy.isReference=true;economy.warnings.push(`完整搭配最低采购仍差 ¥${money(economy.cost-normalized.budget)}，仅供参考，不能保存为本周菜单。`);
 let reduced:Plan|undefined;for(let days=normalized.days;days>=1;days--){const candidate=choose(profile,{...original,days},prices,false,true,seed,options);if(candidate.cost<=normalized.budget+.001){reduced=candidate;break;}}
 if(!reduced){const minimum=choose(profile,{...original,days:1},prices,true,true,seed,options);minimum.label='最低所需预算参考';minimum.isReference=true;minimum.requestedPreferences=original;minimum.warnings.push(`一天的最低本周采购需要 ¥${money(minimum.cost)}，当前预算还差 ¥${money(minimum.cost-normalized.budget)}；此参考方案不能保存。`);return {request:{profile,preferences:original,prices},plans:[minimum]};}
 reduced.label='减少天数预算内版';reduced.requestedPreferences=original;reduced.adjustments=[...(reduced.adjustments??[]),`覆盖${reduced.preferences.days}/${normalized.days}天；保留所选备餐模式。`];
 return {request:{profile,preferences:original,prices},plans:[reduced,economy]};
}

function choose(profile:Profile,p:Preferences,prices:PriceMap,economy:boolean,forceCheap=false,seed=1,options:GenerationOptions={}):Plan{
 const all=plannerFoods(p),tokens=excludedTokens(p.excluded),blocked=excludedFoodIds(p,all),feedback=p.feedback??{},equipment=p.equipment??['炒锅','煮锅','电饭煲'],random=seeded(seed+p.days*97+(economy?13:0));
 const personal:CatalogDish[]=(p.personalRecipes??[]).filter(r=>r.recommend&&r.kind!=='complete'&&!recommendationIssues(r).length).map(r=>{const c=calculateRecipe(r),animal=c.standard.find(i=>meatIds.has(i.foodId)||all[i.foodId].animalProtein);return {id:r.id,name:r.name,kind:r.kind==='vegetable'?'vegetable':'meat',category:animal?'personal-animal':r.kind==='vegetable'?'vegetable':'tofu',ingredients:c.standard,instructions:r.instructions,cookTime:r.cookTime,equipment:r.equipment,cuisine:r.cuisine,storage:r.storage,freezerFriendly:r.freezerFriendly,flavors:[]};});
 const safe=(ingredients:Ingredient[])=>ingredients.every(i=>all[i.foodId]&&!blocked.has(i.foodId)&&!isExcluded(all[i.foodId],tokens));
 const styleFor=(type:'lunch'|'dinner')=>type==='lunch'?p.lunchStyle:p.dinnerStyle,flexible=(style:string)=>['随机','中西混搭','高蛋白','简单快手'].includes(style),matchesStyle=(d:CatalogDish,style:string)=>flexible(style)||d.cuisine===style||(style==='西式简餐'&&d.cuisine==='西式');
 const mainTypes=(['lunch','dinner'] as const).filter(type=>p.meals.includes(type)),activeStyles=[...new Set(mainTypes.map(styleFor))];
 const base=[...homeDishes,...westernDishes,...personal].filter(d=>feedback[d.id]!=='never'&&safe(d.ingredients)&&d.equipment.every(e=>equipment.includes(e))&&(!p.freezer||p.days<=2||d.freezerFriendly)&&(d.kind==='vegetable'||d.kind==='meat')&&(!activeStyles.length||activeStyles.some(style=>matchesStyle(d,style))));
 const selectedFamilies=new Set(p.proteins.map(proteinFamily)),preferred=(d:CatalogDish)=>{const id=mainProtein(d,all);return d.kind!=='meat'||!id||selectedFamilies.has(proteinFamily(id));},animal=(d:CatalogDish)=>['pork','beef','chicken','seafood','personal-animal'].includes(d.category);
 const meatAll=base.filter(d=>d.kind==='meat'&&animal(d)&&preferred(d)),vegAll=base.filter(d=>d.kind==='vegetable'),counts=desiredDishCounts(p,economy),adjustments:string[]=[];
 const ingredientCost=(items:Ingredient[])=>items.reduce((s,i)=>s+i.grams/all[i.foodId].unitGrams*(prices[i.foodId]??all[i.foodId].referencePrice),0),priority=new Set(p.priorityProteins??[]);
 const proteinStats=new Map<string,{coverage:number;cost:number;priority:boolean;liked:boolean}>();for(const d of meatAll){const id=mainProtein(d,all);if(!id)continue;const old=proteinStats.get(id)??{coverage:0,cost:0,priority:priority.has(id)||[...priority].some(v=>proteinFamily(v)===proteinFamily(id)),liked:false};old.coverage++;old.cost+=ingredientCost(d.ingredients);old.liked ||= feedback[d.id]==='like';proteinStats.set(id,old);}
 const proteinLuck=new Map([...proteinStats].map(([id])=>[id,random()])),lockedProteins=(options.lockedCoreIngredients?.proteins??[]).filter(id=>proteinStats.has(id));
 const rankedProteins=[...proteinStats].sort((a,b)=>Number(b[1].priority)-Number(a[1].priority)||Number(b[1].liked)-Number(a[1].liked)||(forceCheap?a[1].cost-b[1].cost:0)||b[1].coverage-a[1].coverage||(proteinLuck.get(a[0])!-proteinLuck.get(b[0])!)).map(([id])=>id),styleProteins=activeStyles.filter(style=>!flexible(style)).map(style=>rankedProteins.find(id=>meatAll.some(d=>mainProtein(d,all)===id&&matchesStyle(d,style)))).filter((id):id is string=>!!id);
 const proteinCandidates=lockedProteins.length?lockedProteins:[...new Set([...styleProteins,...rankedProteins])],distinctProteinFamilies:string[]=[];for(const id of proteinCandidates)if(!distinctProteinFamilies.some(chosen=>proteinFamily(chosen)===proteinFamily(id)))distinctProteinFamilies.push(id);for(const id of proteinCandidates)if(!distinctProteinFamilies.includes(id))distinctProteinFamilies.push(id);const coreProteins=distinctProteinFamilies.slice(0,Math.min(2,proteinStats.size));
 const vegStats=new Map<string,{coverage:number;cost:number}>();for(const d of vegAll){const id=mainVegetable(d,all);if(!id)continue;const old=vegStats.get(id)??{coverage:0,cost:0};old.coverage++;old.cost+=ingredientCost(d.ingredients);vegStats.set(id,old);}
 const vegLuck=new Map([...vegStats].map(([id])=>[id,random()])),lockedVegetables=(options.lockedCoreIngredients?.vegetables??[]).filter(id=>vegStats.has(id));
 const rankedVegetables=[...vegStats].sort((a,b)=>b[1].coverage-a[1].coverage||a[1].cost-b[1].cost||(vegLuck.get(a[0])!-vegLuck.get(b[0])!)).map(([id])=>id),styleVegetables=activeStyles.filter(style=>!flexible(style)).map(style=>rankedVegetables.find(id=>vegAll.some(d=>mainVegetable(d,all)===id&&matchesStyle(d,style)))).filter((id):id is string=>!!id);
 const coreVegetables=(lockedVegetables.length?lockedVegetables:[...new Set([...styleVegetables,...rankedVegetables])]).slice(0,Math.min(2,vegStats.size));
 const dishLuck=new Map([...meatAll,...vegAll].map(d=>[d.id,random()])),dishScore=(d:CatalogDish)=>ingredientCost(d.ingredients)*(forceCheap?4:1)+d.ingredients.filter(i=>all[i.foodId]?.category==='vegetable'&&!coreVegetables.includes(i.foodId)).length*6+(feedback[d.id]==='like'?-8:0)+d.cookTime*.08+(dishLuck.get(d.id)??0)*3;
 function selectPool(source:CatalogDish[],wanted:number,core:string[],key:(d:CatalogDish)=>string,style:string){const styled=source.filter(d=>core.includes(key(d))&&matchesStyle(d,style)&&feedback[d.id]!=='dislike').sort((a,b)=>dishScore(a)-dishScore(b)||a.id.localeCompare(b.id));let pool=styled;if(new Set(pool.map(d=>d.id)).size<wanted){pool=[...pool,...source.filter(d=>core.includes(key(d))&&matchesStyle(d,style)&&feedback[d.id]==='dislike')];if(pool.length>styled.length)adjustments.push('菜系内普通候选不足，已少量使用标记为“不喜欢”的菜。');}const chosen:CatalogDish[]=[];for(const id of core){const d=pool.find(v=>key(v)===id&&!chosen.some(c=>c.id===v.id));if(d&&chosen.length<wanted)chosen.push(d);}for(const d of pool)if(chosen.length<wanted&&!chosen.some(c=>c.id===d.id))chosen.push(d);if(chosen.length<wanted&&chosen.length)adjustments.push(`${style}候选不足，保持所选菜系并重复安全菜式。`);return chosen;}
 const groupStyles=activeStyles.length?activeStyles:['随机'],allocation=(wanted:number,index:number)=>groupStyles.length===1?wanted:Math.max(1,Math.floor(wanted/groupStyles.length)+(index<wanted%groupStyles.length?1:0));
 const meatPool=[...new Map(groupStyles.flatMap((style,index)=>selectPool(meatAll,allocation(counts.meat,index),coreProteins,d=>mainProtein(d,all),style)).map(d=>[d.id,d])).values()],vegetablePool=[...new Map(groupStyles.flatMap((style,index)=>selectPool(vegAll,allocation(counts.vegetable,index),coreVegetables,d=>mainVegetable(d,all),style)).map(d=>[d.id,d])).values()];
 const neutralChineseIds=new Set(['veg_002','veg_003','veg_004']),neutralChinese=homeDishes.filter(d=>neutralChineseIds.has(d.id)&&safe(d.ingredients)&&d.equipment.every(e=>equipment.includes(e))&&feedback[d.id]!=='never');
 const isWestern=(style:string)=>style==='西式'||style==='西式简餐';
 const meatPools=Object.fromEntries(mainTypes.map(type=>[type,meatPool.filter(d=>matchesStyle(d,styleFor(type)))])) as Record<'lunch'|'dinner',CatalogDish[]>,vegetablePools=Object.fromEntries(mainTypes.map(type=>[type,vegetablePool.filter(d=>matchesStyle(d,styleFor(type))) ])) as Record<'lunch'|'dinner',CatalogDish[]>,vegetableFallbackPools=Object.fromEntries(mainTypes.map(type=>[type,isWestern(styleFor(type))?neutralChinese:[]])) as Record<'lunch'|'dinner',CatalogDish[]>;
 const meals:Meal[]=[],usedRecipes:Recipe[]=[],uses=new Map<string,number>(),meatCursors={lunch:Math.floor(random()*Math.max(1,meatPools.lunch?.length??1)),dinner:Math.floor(random()*Math.max(1,meatPools.dinner?.length??1))},vegCursors={lunch:Math.floor(random()*Math.max(1,vegetablePools.lunch?.length??1)),dinner:Math.floor(random()*Math.max(1,vegetablePools.dinner?.length??1))};let missingMeat=0,missingVeg=0,missingBreakfast=0,missingCarb=0,duplicateSides=0;
 const sideKey=(id:string)=>['pepper','fresh-chili'].includes(id)?'pepper-family':id;
 const prominentSides=(dish:CatalogDish)=>new Set(dish.ingredients.filter(i=>all[i.foodId]?.category==='vegetable'&&!['onion','garlic','ginger'].includes(i.foodId)&&i.grams>=20).map(i=>sideKey(i.foodId)));
 const fixedForDay=(day:number)=>p.fixedFoods.filter(f=>f.frequency==='daily'||day===0),take=(pool:CatalogDish[],cursor:number,dayIds:Set<string>,usedSides=new Set<string>(),preferred?:(dish:CatalogDish)=>boolean)=>{const noSideRepeat=(d:CatalogDish)=>![...prominentSides(d)].some(id=>usedSides.has(id)),passes=[(d:CatalogDish)=>(!preferred||preferred(d))&&noSideRepeat(d),(d:CatalogDish)=>!preferred||preferred(d),noSideRepeat,()=>true];for(const pass of passes)for(let step=0;step<pool.length;step++){const d=pool[(cursor+step)%pool.length];if(dayIds.has(d.id)||!pass(d))continue;const duplicate=!noSideRepeat(d);return {d,next:(cursor+step+1)%pool.length,duplicate};}return {d:undefined,next:cursor,duplicate:false};};
 const targets=calculateNutritionTargets(profile),snackCalories=p.snackEnabled?NUTRITION_CONFIG.defaultSnackCalories:0,planningCalories=Math.max(0,targets.calories-snackCalories),baseMealTarget=calculateMealNutritionTarget(targets,p.mealStatuses,snackCalories),baseDistribution=mealStatusDistribution(p.mealStatuses);
 for(let day=0;day<p.days;day++){const dayIds=new Set<string>();for(const type of ['breakfast','lunch','dinner'] as const){if(!p.meals.includes(type))continue;if(type!=='breakfast'&&day>=2&&!p.freezer)continue;
  const fixed=(type===(p.meals.includes('breakfast')?'breakfast':p.meals.includes('lunch')?'lunch':'dinner'))?fixedForDay(day):[],fixedIngredients=merge(fixed.flatMap(f=>f.ingredients)),fixedLabels=fixed.map(f=>f.label);let parts:Dish[]=[],ingredients:Ingredient[]=[],recipe:Recipe;
  if(type==='breakfast'){
   if(fixed.length>=2){ingredients=merge(fixedIngredients);recipe={id:`fixed-breakfast-${day}`,name:fixedLabels.join('＋'),mealType:'breakfast',cuisine:['简单快手'],flavors:['清淡'],ingredients,instructions:['按你的固定早餐安排食用。'],cookTime:0,emoji:'🥣',servingItems:[]};}
   else{
    const personalBreakfast:Recipe[]=(p.personalRecipes??[]).filter(r=>r.recommend&&r.kind==='complete'&&!recommendationIssues(r).length&&r.equipment.every(e=>equipment.includes(e))).map(r=>{const standard=calculateRecipe(r).standard;return {id:r.id,name:r.name,mealType:'breakfast',cuisine:[r.cuisine],flavors:[],ingredients:standard,instructions:r.instructions,cookTime:r.cookTime,emoji:'🥣',servingItems:[{id:'prepared',label:r.name,foodIds:[...new Set(standard.map(i=>i.foodId))]}]};});
    const pool=[...breakfastCatalog,...personalBreakfast].filter(r=>safe(r.ingredients)&&feedback[r.id]!=='never'&&(r.equipment??[]).every(e=>equipment.includes(e))&&r.cookTime<=(p.prepMinutes??90)&&(r.id.startsWith('template-')||r.id.startsWith('public-')||r.ingredients.some(i=>['carb','fruit'].includes(all[i.foodId]?.category)||i.foodId==='egg')));
    const fixedHasDrink=fixedIngredients.some(i=>all[i.foodId]?.category==='drink'),withoutDuplicateDrink=fixedHasDrink?pool.filter(r=>!r.ingredients.some(i=>all[i.foodId]?.category==='drink')):pool,usablePool=withoutDuplicateDrink.length?withoutDuplicateDrink:pool,breakfastLuck=new Map(usablePool.map(r=>[r.id,random()]));
    const filtered=usablePool.map(r=>({...r,ingredients:r.ingredients.filter(i=>!fixedIngredients.some(f=>f.foodId===i.foodId)&&!(fixedHasDrink&&all[i.foodId].category==='drink'))})).filter(r=>r.ingredients.length&&fixed.length+breakfastServingParts(r,r.ingredients).length<=2).sort((a,b)=>breakfastEffort(a,all)-breakfastEffort(b,all)||ingredientCost(a.ingredients)-ingredientCost(b.ingredients)+(breakfastLuck.get(a.id)!-breakfastLuck.get(b.id)!)*2),nourishing=filtered.filter(r=>nutritionFor(r.ingredients,all).calories>=100),breakfasts=nourishing.length?nourishing:filtered,chosen=breakfasts[(day+Math.floor(random()*Math.max(1,Math.min(4,breakfasts.length))))%Math.max(1,Math.min(4,breakfasts.length))];
    if(!chosen){if(fixed.length){ingredients=merge(fixedIngredients);recipe={id:`fixed-breakfast-${day}`,name:fixedLabels.join('＋'),mealType:'breakfast',cuisine:['简单快手'],flavors:['清淡'],ingredients,instructions:['按你的固定早餐安排食用。'],cookTime:0,emoji:'🥣',servingItems:[]};}else{missingBreakfast++;continue;}}
    else{ingredients=merge([...chosen.ingredients,...fixedIngredients]);recipe={...chosen,ingredients,name:fixedLabels.length?[...fixedLabels,chosen.name].join('＋'):chosen.name};}
   }
   }else{const count=economy?1:type==='lunch'?p.lunchComposition==='double'?2:p.lunchComposition==='alternate'?day%2?1:2:1:p.dinnerComposition==='double'?2:1,typedMeat=meatPools[type]??[],typedVegetables=vegetablePools[type]??[],usedSides=new Set<string>(),mealIds=new Set<string>();let firstMeatFamily='';for(let i=0;i<count;i++){const picked=take(typedMeat,meatCursors[type],mealIds,usedSides,i===1&&firstMeatFamily?(dish)=>proteinFamily(mainProtein(dish,all))!==firstMeatFamily:undefined);meatCursors[type]=picked.next;const selected=picked.d;if(!selected){missingMeat++;continue;}if(picked.duplicate)duplicateSides++;if(!firstMeatFamily)firstMeatFamily=proteinFamily(mainProtein(selected,all));for(const side of prominentSides(selected))usedSides.add(side);const animalIngredient=selected.ingredients.find(i=>meatIds.has(i.foodId)||all[i.foodId].animalProtein),factor=selected.category==='personal-animal'?1:animalIngredient?(count===2?100:150)/animalIngredient.grams:1;parts.push({...selected,ingredients:selected.ingredients.map(i=>({...i,grams:i.grams*factor}))});mealIds.add(selected.id);dayIds.add(selected.id);uses.set(selected.id,(uses.get(selected.id)??0)+1);}let pickedVeg=take(typedVegetables,vegCursors[type],mealIds,usedSides);if(!pickedVeg.d&&isWestern(styleFor(type))){pickedVeg=take(vegetableFallbackPools[type]??[],0,mealIds,usedSides);if(pickedVeg.d)adjustments.push('西式素菜候选不足，已搭配清淡中式蔬菜。');}vegCursors[type]=pickedVeg.next;if(pickedVeg.d){if(pickedVeg.duplicate)duplicateSides++;parts.push({...pickedVeg.d,ingredients:pickedVeg.d.ingredients.map(i=>({...i}))});mealIds.add(pickedVeg.d.id);dayIds.add(pickedVeg.d.id);uses.set(pickedVeg.d.id,(uses.get(pickedVeg.d.id)??0)+1);}else missingVeg++;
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
 const shopping=shoppingFor(meals,p,prices,all,packageOptimizations),budgetCost=money(shopping.filter(i=>i.budgetCategory==='weekly').reduce((s,i)=>s+i.cost,0)),reserveCost=money(shopping.filter(i=>i.budgetCategory==='reserve').reduce((s,i)=>s+i.cost,0)),checkoutCost=money(budgetCost+reserveCost),purchaseCost=checkoutCost,consumedCost=money(shopping.reduce((s,i)=>s+i.consumedCost,0)),cost=budgetCost,dailyNutrition=scaleNutrition(meals.reduce((s,m)=>addNutrition(s,m.nutrition),zeroNutrition()),1/p.days),coverage=calculateNutritionCoverage(dailyNutrition,mealTarget);
 const unique=[...new Map([...meatPool,...vegetablePool].map(d=>[d.id,d])).values()],prepTime=batchPrepTime(unique,uses),prepLimit=p.prepMinutes??90;if(prepTime>prepLimit&&prepTime<=prepLimit+15)adjustments.push(`批量备餐预计 ${prepTime} 分钟，比原设置多 ${prepTime-prepLimit} 分钟。`);
 const warnings:string[]=[...calorieWarnings(profile,targets)],skippedForStorage=p.freezer?0:Math.max(0,p.days-2)*p.meals.filter(m=>m!=='breakfast').length,missing=missingMeat+missingVeg+missingBreakfast+missingCarb+skippedForStorage;if(calorieCapExceededByFixed)warnings.push('固定食物本身已超过全天热量上限；系统保留了你的固定食物，无法在不修改它的情况下满足目标。');if(missing)warnings.push(`硬性条件下仍有 ${missing} 个餐食组成未排满（荤菜 ${missingMeat}、素菜 ${missingVeg}、早餐 ${missingBreakfast}、主食 ${missingCarb}${skippedForStorage?'，另有无冷冻条件下的后续主餐':''}）。请增加可用食材或厨具、允许冷冻，或减少天数。`);if(duplicateSides)warnings.push(`有 ${duplicateSides} 处同餐主要配菜重复：当前菜系、忌口或预算下没有更合适的无重复候选。`);if(prepTime>prepLimit+15)warnings.push(`所选模式的批量备餐预计需要 ${prepTime} 分钟，超过允许自动放宽后的 ${prepLimit+15} 分钟；请增加时间、减少天数或改用方便备餐。`);if(coverage.protein<85)warnings.push(`当前完整餐次的正餐蛋白质覆盖约 ${Math.round(coverage.protein)}%，低于 85% 目标；可增加预算或调整蛋白选择。`);if(p.budgetMode!=='unlimited'&&cost+.01<p.budget*.9)warnings.push(`当前核心食材与包装组合的采购支出为预算的 ${Math.round(cost/p.budget*100)}%；继续新增完整包装会降低利用率或超出预算。`);
 const actualPrefs=economy?{...p,lunchComposition:'single' as const,dinnerComposition:'single' as const}:p,primary=[...new Set(meals.flatMap(m=>m.dishes??[]).filter(d=>d.kind==='meat').map(d=>mainProtein(d as CatalogDish,all)).filter(Boolean))],allMeat=meals.flatMap(m=>m.dishes??[]).filter(d=>d.kind==='meat'),sourceCounts=primary.map(id=>[id,allMeat.filter(d=>proteinFamily(mainProtein(d as CatalogDish,all))===proteinFamily(id)).length] as const);
 for(const meal of meals)for(const ingredient of meal.ingredients)if(blocked.has(ingredient.foodId))throw Error(`安全检查失败：菜单仍包含忌口食材“${all[ingredient.foodId]?.name??ingredient.foodId}”`);
 return {id:crypto.randomUUID(),createdAt:new Date().toISOString(),algorithmVersion:7,generationSeed:seed,coreProteinIds:coreProteins,coreVegetableIds:coreVegetables,weekStart:options.weekStart??monday(),profile,preferences:actualPrefs,requestedPreferences:p,targets,mealTarget,coverageShare:distribution.share,mealWeights:distribution.weights,meals,recipes:usedRecipes,shopping,cost,budgetCost,reserveCost,checkoutCost,consumedCost,purchaseCost,fixedCost:money(meals.flatMap(m=>m.fixedIngredients??[]).reduce((s,i)=>s+i.grams/all[i.foodId].unitGrams*(prices[i.foodId]??all[i.foodId].referencePrice),0)),dailyNutrition,coverage,warnings:[...new Set(warnings)],adjustments:[...new Set(adjustments)],calorieCapExceededByFixed,diversity:{meatShare:allMeat.length?100:0,usedProteinIds:primary,unusedPreferredIds:p.proteins.filter(id=>!primary.some(used=>proteinFamily(used)===proteinFamily(id))),dominantSourceShare:allMeat.length?Math.max(0,...sourceCounts.map(([,n])=>n))/allMeat.length*100:0},label:economy?'完整搭配最低成本版':p.prepMode==='convenience'?'方便备餐方案':'品质优先方案',prepTime};
}
