import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakfastCatalog, classifyDishIngredients, homeDishes, westernDishes, completeMeals, recipeTemplates } from '../src/data/catalog';
import { foodById } from '../src/data/foods';
import { defaultPreferences, defaultProfile } from '../src/lib/defaults';
import { assessNutritionCoverage, calculateActivityLevel, calculateNutritionTargets, calculateTDEE, calorieWarnings } from '../src/lib/nutrition';
import { controlledDishVariants, generatePlanVariants, shoppingFor, plannerFoods, optimizePackedQuantities, optimizePlanCost, replacePlanMeal, setMealLocked } from '../src/lib/planner-v4';
import { calculateRecipe, recommendationIssues } from '../src/lib/recipe-calculator';
import { emptyState, migrateState, readLocal, stateKey } from '../src/lib/user-storage';
import { resolveExclusions } from '../src/lib/weekly-planner';
import { meatIds, proteinFamily } from '../src/lib/food-policy';
import { matchCommonRecipes } from '../src/lib/recipe-matcher';
import { portionLabel, solidFists } from '../src/lib/portion-display';
import type { Dish, PersonalRecipe, Preferences, Meal } from '../src/lib/types';
const prefs=(patch:Partial<Preferences>={}):Preferences=>{const meals=patch.meals??['breakfast','lunch','dinner'];return {...structuredClone(defaultPreferences),prepMode:'quality',days:5,meals,lunchComposition:'double',lunchStyle:'中西混搭',dinnerStyle:'中西混搭',proteins:['chicken-breast','chicken-thigh','pork','tenderloin','beef','basa','shrimp','egg','tofu'],budget:100,...patch,mealStatuses:patch.mealStatuses??{breakfast:meals.includes('breakfast')?'planned':'self_managed',lunch:meals.includes('lunch')?'planned':'self_managed',dinner:meals.includes('dinner')?'planned':'self_managed'}};};
const dishRole=(dish:Dish)=>dish.kind==='vegetable'?'pure-vegetable':dish.kind==='egg'||dish.kind==='soy'||dish.ingredients.some(item=>item.foodId==='egg'||item.foodId==='ground-pork')?'small-meat':dish.kind==='meat'&&dish.ingredients.some(item=>meatIds.has(item.foodId))?'big-meat':'other';
const planMeatFamilies=(plan:{meals:Meal[]})=>new Set(plan.meals.filter(meal=>meal.type!=='breakfast').flatMap(meal=>(meal.dishes??[]).flatMap(dish=>dish.ingredients.filter(item=>meatIds.has(item.foodId)).map(item=>proteinFamily(item.foodId)))));
const mainProteinId=(dish:Dish)=>dish.ingredients.find(item=>meatIds.has(item.foodId))?.foodId??dish.ingredients.find(item=>foodById[item.foodId]?.animalProtein)?.foodId??dish.ingredients.find(item=>foodById[item.foodId]?.category==='protein')?.foodId;
const mainVegetableId=(dish:Dish)=>dish.ingredients.filter(item=>foodById[item.foodId]?.category==='vegetable').sort((a,b)=>b.grams-a.grams)[0]?.foodId;
const baseRotationId=(id:string)=>id.replace(/--rotation-(braised|pan-seared)$/,'');
const meatOccurrenceStats=(plan:{meals:Meal[]})=>{const occurrences=plan.meals.filter(meal=>meal.type!=='breakfast').flatMap(meal=>(meal.dishes??[]).map(mainProteinId).filter((id):id is string=>!!id&&meatIds.has(id)).map(proteinFamily)),families=new Set(occurrences);return {families,dominantShare:occurrences.length?Math.max(...[...families].map(family=>occurrences.filter(value=>value===family).length))/occurrences.length:1};};
const mainMeatSequenceStats=(plan:{meals:Meal[]})=>{const entries=plan.meals.filter(meal=>meal.type!=='breakfast').sort((a,b)=>a.day-b.day||(a.type==='lunch'?0:1)-(b.type==='lunch'?0:1)).map(meal=>{const dish=(meal.dishes??[]).find(item=>dishRole(item)==='big-meat'),id=dish?mainProteinId(dish):undefined;return {day:meal.day,family:id?proteinFamily(id):''};}).filter(entry=>entry.family),sameDayRepeats=[...new Set(entries.map(entry=>entry.day))].filter(day=>{const daily=entries.filter(entry=>entry.day===day);return daily.length>1&&new Set(daily.map(entry=>entry.family)).size===1;}).length;let longestStreak=0,current=0,last='';for(const entry of entries){current=entry.family===last?current+1:1;last=entry.family;longestStreak=Math.max(longestStreak,current);}return {sameDayRepeats,longestStreak};};
const refreshableRecipeEntries=(plan:{meals:Meal[];lockedMealKeys?:string[]},lockedKeys=new Set(plan.lockedMealKeys??[]))=>plan.meals.filter(meal=>!lockedKeys.has(`${meal.day}:${meal.type}`)).flatMap(meal=>meal.type==='breakfast'&&!meal.recipeId.startsWith('fixed-breakfast-')?[{id:meal.recipeId,name:meal.name}]:(meal.dishes??[]).filter(dish=>dish.kind!=='staple').map(dish=>({id:dish.id,name:dish.name})));
const recipe=(patch:Partial<PersonalRecipe>={}):PersonalRecipe=>({id:'test',name:'肉片炒蛋',servings:2,ingredients:[{foodId:'pork',min:150,max:180,unit:'g',state:'raw'},{foodId:'oil',min:5,max:10,unit:'g',state:'raw'}],customFoods:[],instructions:['分开炒熟，再混合'],cookTime:15,equipment:['炒锅'],storage:'冷藏近期食用，其余冷冻',freezerFriendly:true,recommend:false,kind:'meat',cuisine:'中式家常',updatedAt:'2026-10-07',...patch});
test('Both supplementary libraries are imported and independent dishes have resolvable ingredients',()=>{
 assert.equal(homeDishes.length,99);assert.equal(completeMeals.length,50);assert.equal(recipeTemplates.length,14);
 for(const d of [...homeDishes,...completeMeals]){assert.ok(d.instructions.length>0);for(const i of d.ingredients){assert.ok(foodById[i.foodId],i.foodId);assert.ok(i.grams>0);}}
 assert.notEqual(homeDishes.find(d=>d.id==='veg_004')!.ingredients[0].foodId,homeDishes.find(d=>d.id==='veg_005')!.ingredients[0].foodId);
 assert.ok(homeDishes.find(d=>d.id==='veg_009')!.ingredients.some(i=>i.foodId==='oyster-sauce'));
});
test('System recipes keep ingredient names and instructions semantically consistent',()=>{
 const chiliPork=homeDishes.find(dish=>dish.name==='辣椒炒肉')!,chiliPorkText=chiliPork.instructions.join('');
 assert.ok(chiliPork);assert.ok(!chiliPork.ingredients.some(item=>['tofu','silken-tofu','dried-tofu','basa','shrimp'].includes(item.foodId)));assert.doesNotMatch(chiliPorkText,/豆腐|鱼|虾/);
 const mentions:[RegExp,string[]][]=[[/豆腐/,['tofu','silken-tofu','dried-tofu']],[/鸡蛋|蛋液/,['egg']],[/鸡胸肉/,['chicken-breast']],[/鸡腿肉/,['chicken-thigh']],[/瘦猪肉/,['pork','ground-pork']],[/猪里脊/,['tenderloin']],[/猪肉末/,['ground-pork']],[/瘦牛肉/,['beef']],[/牛腩/,['beef-brisket']],[/巴沙鱼/,['basa']],[/龙利鱼/,['sole']],[/三文鱼/,['salmon']],[/虾仁/,['shrimp']]];
 for(const dish of homeDishes){const text=dish.instructions.join(''),ids=new Set(dish.ingredients.map(item=>item.foodId));for(const [term,allowed] of mentions)if(term.test(text))assert.ok(allowed.some(id=>ids.has(id)),`${dish.name} 的做法提到 ${term}，但原料不含对应食材`);}
 const addedIds=['chicken_014','chicken_015','chicken_016','pork_019','pork_020','egg_013','egg_014','tofu_010','tofu_011','veg_016','veg_017','veg_018'];for(const id of addedIds){const dish=homeDishes.find(item=>item.id===id);assert.ok(dish,`${id} 未加入菜库`);assert.ok(dish!.ingredients.length>0);assert.ok(dish!.instructions.length>=3);assert.ok(dish!.equipment.length>0);assert.ok(dish!.storage);}
 const swaps=controlledDishVariants(homeDishes,foodById).filter(dish=>dish.id.includes('--swap-'));assert.deepEqual(swaps.map(dish=>dish.id).sort(),['chicken_008--swap-chicken-breast','chicken_011--swap-chicken-breast']);assert.ok(swaps.every(dish=>!dish.name.includes('虾')&&!dish.name.includes('鱼')));
});
test('Conservative activity matrix and three goal multipliers',()=>{
 assert.equal(calculateActivityLevel('mostly_sitting',4),'light');assert.equal(calculateActivityLevel('frequent_walking',3),'moderate');assert.equal(calculateActivityLevel('standing_walking',3),'high');assert.equal(calculateActivityLevel('physical',0),'high');
 const sedentary={...defaultProfile,dailyActivity:'mostly_sitting' as const,training:0};assert.equal(calculateTDEE(sedentary),1346.5*1.2);
 assert.equal(calculateNutritionTargets({...sedentary,goal:'fat_loss'}).calories,Math.max(1200,1346.5*1.2*.8));
 assert.equal(calculateNutritionTargets({...sedentary,goal:'maintenance'}).calories,1346.5*1.2);
 assert.equal(calculateNutritionTargets({...sedentary,goal:'muscle_gain'}).calories,1346.5*1.2*1.08);
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',snackEnabled:true})).plans[0];assert.equal(plan.mealTarget.calories+150,plan.targets.calories);
});
test('Recommended, BMR and custom calories preserve user choice and impossible nutrition is explicit',()=>{
 const recommended=calculateNutritionTargets(defaultProfile),bmr=calculateNutritionTargets({...defaultProfile,calorieMode:'bmr'}),custom=calculateNutritionTargets({...defaultProfile,calorieMode:'custom',customCalories:900});
 assert.equal(recommended.calorieMode,'recommended');assert.equal(recommended.recommendedCalories,recommended.calories);
 assert.equal(bmr.calories,bmr.bmr);assert.equal(bmr.calorieMode,'bmr');
 assert.equal(custom.calories,900);assert.equal(custom.calorieMode,'custom');assert.equal(custom.carbs,0);assert.ok(custom.macroCaloriesExceeded);
 const warnings=calorieWarnings({...defaultProfile,calorieMode:'custom',customCalories:900},custom);assert.ok(warnings.some(w=>w.includes('最低保护')));assert.ok(warnings.some(w=>w.includes('基础代谢')));assert.ok(warnings.some(w=>w.includes('碳水')));
 assert.throws(()=>generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:900},prefs({budgetMode:'unlimited'})),/营养保底/);
 assert.throws(()=>generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:0},prefs()),/正数/);
});
test('Custom calorie targets cap every generated day and expose exact component calories',()=>{
 assert.throws(()=>generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:900},prefs({budgetMode:'unlimited',days:3}),{}, {seed:7}),/营养保底/);
 for(const target of [1200,1500,2000])for(const seed of [7,21,88]){
  const profile={...defaultProfile,calorieMode:'custom' as const,customCalories:target},plan=generatePlanVariants(profile,prefs({budgetMode:'unlimited',days:3}),{}, {seed}).plans[0];
  assert.equal(plan.targets.calories,target);assert.equal(plan.targets.calorieMode,'custom');assert.equal(plan.mealTarget.calories,target);
  for(let day=0;day<plan.preferences.days;day++){const daily=plan.meals.filter(m=>m.day===day),total=daily.reduce((sum,m)=>sum+m.nutrition.calories,0);assert.ok(total<=target*1.03+.1,`${target}/${seed}/${day}: ${total}`);for(const meal of daily){assert.ok(meal.calorieItems?.length);assert.ok(Math.abs(meal.calorieItems!.reduce((sum,item)=>sum+item.calories,0)-meal.nutrition.calories)<1e-7);}}
 }
});
test('Breakfast exposes one or two plated items and compact plans shift five percent to lunch',()=>{
 const plan=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:1200},prefs({budgetMode:'unlimited',days:3}),{}, {seed:19}).plans[0];
 assert.deepEqual(plan.mealWeights,{breakfast:.15,lunch:.55,dinner:.3});
 assert.ok(plan.adjustments?.some(note=>note.includes('15% / 55% / 30%')));
 for(const meal of plan.meals.filter(m=>m.type==='breakfast')){const items=meal.calorieItems??[];assert.ok(items.length>=1&&items.length<=2,`${meal.name}: ${items.map(i=>i.label)}`);assert.ok(items.every(item=>item.portionLabel));}
});
test('One or two fixed breakfast items cap generated additions without changing fixed quantities',()=>{
 const one=[{id:'fixed-milk',label:'固定牛奶',frequency:'daily' as const,ingredients:[{foodId:'whole-milk',grams:200}]}],onePlan=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:1200},prefs({budgetMode:'unlimited',days:2,fixedFoods:one}),{}, {seed:9}).plans[0];
 for(const meal of onePlan.meals.filter(m=>m.type==='breakfast')){assert.ok((meal.calorieItems?.length??0)<=2);assert.equal(meal.ingredients.find(i=>i.foodId==='whole-milk')?.grams,200);}
 const two=[...one,{id:'fixed-egg',label:'固定鸡蛋',frequency:'daily' as const,ingredients:[{foodId:'egg',grams:50}]}],twoPlan=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:1200},prefs({budgetMode:'unlimited',days:2,fixedFoods:two}),{}, {seed:9}).plans[0];
 for(const meal of twoPlan.meals.filter(m=>m.type==='breakfast')){assert.deepEqual(meal.calorieItems?.map(i=>i.label),['固定牛奶','固定鸡蛋']);assert.equal(meal.ingredients.find(i=>i.foodId==='whole-milk')?.grams,200);assert.equal(meal.ingredients.find(i=>i.foodId==='egg')?.grams,50);}
});
test('Fixed breakfast over its meal share rebalances lunch while dinner stays unchanged',()=>{
 const fixedFoods=[{id:'fixed-breakfast',label:'牛奶鸡蛋',frequency:'daily' as const,ingredients:[{foodId:'whole-milk',grams:200},{foodId:'egg',grams:100}]}],plan=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:1200},prefs({budgetMode:'unlimited',days:3,fixedFoods}),{}, {seed:19}).plans[0];
 assert.equal(plan.calorieCapExceededByFixed,false);assert.deepEqual(plan.mealWeights,{breakfast:.2,lunch:.5,dinner:.3});
 for(let day=0;day<3;day++){const meals=plan.meals.filter(m=>m.day===day),breakfast=meals.find(m=>m.type==='breakfast')!,lunch=meals.find(m=>m.type==='lunch')!,dinner=meals.find(m=>m.type==='dinner')!,total=meals.reduce((sum,m)=>sum+m.nutrition.calories,0);assert.ok(total<=1200+.1,`${day}: ${total}`);assert.equal(breakfast.ingredients.find(i=>i.foodId==='whole-milk')?.grams,200);assert.equal(breakfast.ingredients.find(i=>i.foodId==='egg')?.grams,100);assert.ok(lunch.nutrition.calories<600);assert.ok(dinner.nutrition.calories<=360.1);}
});
test('Milk preference applies to generated breakfasts while legacy fixed breakfast becomes a soft preference',()=>{
 const feedback=Object.fromEntries(breakfastCatalog.filter(recipe=>!recipe.ingredients.some(item=>['milk','whole-milk'].includes(item.foodId))).map(recipe=>[recipe.id,'never' as const]));
 const base={budgetMode:'unlimited' as const,days:2,meals:['breakfast' as const],mealStatuses:{breakfast:'planned' as const,lunch:'self_managed' as const,dinner:'self_managed' as const},feedback};
 const whole=generatePlanVariants(defaultProfile,prefs({...base,milkPreference:'whole'}),{}, {seed:7}).plans[0],lowFat=generatePlanVariants(defaultProfile,prefs({...base,milkPreference:'lowFat'}),{}, {seed:7}).plans[0];
 assert.ok(whole.meals.some(meal=>meal.ingredients.some(item=>item.foodId==='whole-milk')));assert.ok(!whole.meals.some(meal=>meal.ingredients.some(item=>item.foodId==='milk')));
 assert.ok(lowFat.meals.some(meal=>meal.ingredients.some(item=>item.foodId==='milk')));assert.ok(!lowFat.meals.some(meal=>meal.ingredients.some(item=>item.foodId==='whole-milk')));
 const state=emptyState();delete state.preferences.milkPreference;state.preferences.fixedFoods=[{id:'legacy-low-fat',label:'低脂牛奶',frequency:'daily',ingredients:[{foodId:'milk',grams:250}]}];state.savedPreferences=structuredClone(state.preferences);const migrated=migrateState(state);assert.equal(migrated.preferences.milkPreference,'whole');assert.deepEqual(migrated.preferences.fixedFoods,[]);assert.ok(migrated.preferences.breakfastFoods.includes('牛奶'));assert.deepEqual(migrated.savedPreferences?.fixedFoods,[]);assert.ok(migrated.savedPreferences?.breakfastFoods.includes('牛奶'));
});

test('Legacy latte locks migrate to latte preferences without a fixed purchase floor',()=>{
 const state=emptyState();state.preferences.fixedFoods=[{id:'latte',label:'自制拿铁',frequency:'daily',ingredients:[{foodId:'whole-milk',grams:250},{foodId:'coffee',grams:2}]},{id:'oat-latte',label:'燕麦拿铁',frequency:'daily',ingredients:[{foodId:'oat-latte',grams:250}]}];const migrated=migrateState(state),plan=generatePlanVariants(defaultProfile,prefs({...migrated.preferences,prepMode:'convenience',budgetMode:'unlimited',days:2,meals:['breakfast'],mealStatuses:{breakfast:'planned',lunch:'self_managed',dinner:'self_managed'}}),{}, {seed:7}).plans[0];
 assert.deepEqual(migrated.preferences.fixedFoods,[]);assert.ok(migrated.preferences.breakfastFoods.includes('拿铁'));assert.ok(migrated.preferences.breakfastFoods.includes('燕麦拿铁'));assert.equal(plan.fixedCost,0);assert.ok(plan.meals.every(meal=>meal.fixedLabels.length===0));
});
test('Lunch prefers rice, dinner prefers coarse staples, and every generated dish has a practical portion label',()=>{
 const plan=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:1200},prefs({budgetMode:'unlimited',days:3,carbs:['pasta']}),{}, {seed:19}).plans[0];
 for(const meal of plan.meals.filter(m=>m.type==='lunch'))assert.ok(meal.dishes?.some(d=>d.kind==='staple'&&['rice','brown-rice'].includes(d.ingredients[0].foodId)));
 for(const meal of plan.meals.filter(m=>m.type==='dinner'))assert.ok(meal.dishes?.some(d=>d.kind==='staple'&&['sweet-potato','potato','yam'].includes(d.ingredients[0].foodId)));
 for(const meal of plan.meals)for(const dish of meal.dishes??[]){const item=meal.calorieItems?.find(v=>v.id===dish.id);assert.ok(item?.portionLabel);}
 assert.ok(plan.meals.filter(m=>m.type==='breakfast').every(m=>(plan.recipes.find(r=>r.id===m.recipeId)?.cookTime??99)<=10));
});
test('Staple priorities respect exclusions and display units retain raw-weight context',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',days:1,carbs:['pasta'],excluded:'大米、糙米、红薯、土豆、山药'}),{}, {seed:4}).plans[0];
 for(const meal of plan.meals.filter(m=>m.type!=='breakfast'))assert.equal(meal.dishes?.find(d=>d.kind==='staple')?.ingredients[0].foodId,'pasta');
 assert.equal(solidFists([{foodId:'rice',grams:60}],foodById),1);
 assert.match(portionLabel([{foodId:'rice',grams:60}],foodById),/熟后约 1 碗.*干重约 60g/);
 assert.match(portionLabel([{foodId:'milk',grams:250}],foodById),/约 1 杯.*250ml/);
});
test('Dish classification only counts actual meat, fish or shrimp as meat',()=>{
 const byId=Object.fromEntries(homeDishes.map(dish=>[dish.id,dish]));
 assert.equal(byId.tofu_002.kind,'soy');assert.equal(byId.tofu_001.kind,'soy');assert.equal(byId.egg_001.kind,'egg');assert.equal(byId.egg_011.kind,'egg');
 assert.equal(byId.pork_018.kind,'meat');assert.equal(byId.tofu_004.kind,'meat');assert.equal(byId.egg_007.kind,'meat');
 assert.equal(classifyDishIngredients([{foodId:'tofu',grams:200},{foodId:'egg',grams:100}]),'egg');
});
test('Main-meal roles distinguish big meat, small meat and pure vegetables from real ingredients',()=>{
 const byName=Object.fromEntries(homeDishes.map(dish=>[dish.name,dish]));
 for(const name of ['番茄炒蛋','蒸水蛋','番茄豆腐','家常豆腐','肉末豆腐','低油麻婆豆腐','肉末茄子','肉末蒸蛋','虾仁炒蛋'])assert.equal(dishRole(byName[name]),'small-meat',name);
 for(const name of ['香菇鸡胸','青椒牛肉','番茄鱼片','虾仁西兰花'])assert.equal(dishRole(byName[name]),'big-meat',name);
 assert.equal(dishRole(byName['清炒白菜']),'pure-vegetable');
});
test('Every generated meat slot contains actual animal meat and display formatting cannot change purchasing cost',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({budget:100,lunchComposition:'double'}),{}, {seed:41}).plans[0],before=shoppingFor(plan.meals,plan.preferences,{}),beforeCost=before.reduce((sum,item)=>sum+item.cost,0);
 for(const meal of plan.meals.filter(meal=>meal.type!=='breakfast'))for(const dish of meal.dishes?.filter(dish=>dish.kind==='meat')??[])assert.ok(dish.ingredients.some(item=>['chicken-breast','chicken-thigh','pork','tenderloin','ground-pork','pork-belly','beef','beef-brisket','basa','sole','shrimp','salmon'].includes(item.foodId)));
 for(const meal of plan.meals)for(const dish of meal.dishes??[])portionLabel(dish.ingredients,plannerFoods(plan.preferences));
 const after=shoppingFor(plan.meals,plan.preferences,{}),afterCost=after.reduce((sum,item)=>sum+item.cost,0);assert.equal(afterCost,beforeCost);assert.deepEqual(after,before);
});
test('Locked fixed food conflicts are explicit instead of deleting the fixed content',()=>{
 const profile={...defaultProfile,calorieMode:'custom' as const,customCalories:900},fixedFoods=[{id:'large-milk',label:'固定牛奶',frequency:'daily' as const,ingredients:[{foodId:'whole-milk',grams:2000}]}];
 assert.throws(()=>generatePlanVariants(profile,prefs({budgetMode:'unlimited',days:1,fixedFoods}),{}, {seed:3}),/无法完整安排|营养保底/);
});
test('V7 meal statuses and optional snack drive only the planned menu',()=>{
 const mealStatuses={breakfast:'planned',lunch:'self_managed',dinner:'skipped'} as const;
 const withoutSnack=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',mealStatuses,meals:['breakfast'],snackEnabled:false})).plans[0];
 assert.ok(withoutSnack.meals.every(meal=>meal.type==='breakfast'));assert.equal(withoutSnack.meals.length,withoutSnack.preferences.days);assert.ok(Math.abs(withoutSnack.coverageShare-2/7)<1e-12);
 const withSnack=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',mealStatuses,meals:['breakfast'],snackEnabled:true})).plans[0];
 assert.ok(Math.abs(withoutSnack.mealTarget.calories-withSnack.mealTarget.calories-150*2/7)<1e-8);
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({mealStatuses:{breakfast:'skipped',lunch:'skipped',dinner:'skipped'},meals:[]})),/三餐不能全部/);
});
test('Common recipe names match explainable standard templates',()=>{
 assert.equal(matchCommonRecipes('番茄炒鸡蛋')[0]?.name,'番茄炒蛋');
 assert.equal(matchCommonRecipes('辣椒炒肉')[0]?.name,'辣椒炒肉');
 assert.deepEqual(matchCommonRecipes('火星能量菜'),[]);
});
test('High budget double-meat meals contain one big meat, one small meat and one pure vegetable',()=>{
 const p=prefs({budget:500});const plan=generatePlanVariants(defaultProfile,p).plans[0];
 assert.equal(plan.meals.length,15);assert.equal(plan.warnings.filter(w=>w.includes('缺少')).length,0,JSON.stringify(plan.warnings));
 const counts=new Map<string,number>();for(let day=0;day<5;day++){const meals=plan.meals.filter(m=>m.day===day&&m.type!=='breakfast');for(const m of meals){const dishes=m.dishes!.filter(d=>d.kind!=='staple'),roles=dishes.map(dishRole);assert.equal(roles.filter(role=>role==='big-meat').length,1);assert.equal(roles.filter(role=>role==='small-meat').length,m.type==='lunch'?1:0);assert.equal(roles.filter(role=>role==='pure-vegetable').length,1);assert.equal(new Set(dishes.map(d=>d.id)).size,dishes.length);for(const d of dishes)counts.set(d.id,(counts.get(d.id)??0)+1);}}
 assert.ok(counts.size>=6);assert.ok(plan.diversity.usedProteinIds.length<=4);assert.ok((plan.prepTime??0)<=105);
 assert.deepEqual(p, prefs({budget:500}));
});
test('A near-boundary budget returns only a verified in-budget plan and retains the request',()=>{
 const p=prefs({budget:102,fixedFoods:[{id:'latte',label:'自制拿铁',frequency:'daily',ingredients:[{foodId:'whole-milk',grams:250},{foodId:'coffee',grams:2}]}]});
 assert.throws(()=>generatePlanVariants(defaultProfile,p,{}, {seed:1}),/符合所选餐食结构的候选中最低采购金额/);
});
test('Tiny budgets never return an over-budget recommendation or claim a theoretical minimum',()=>{
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({budget:1}),{}, {seed:1}),/已验证符合所选餐食结构的候选中最低采购金额.*不能据此断言预算必然不可行/);
});
test('Strict budget keeps all requested days while reserve purchases stay outside the budget',()=>{
 const result=generatePlanVariants(defaultProfile,prefs({budget:80,budgetMode:'strict',lunchComposition:'single',dinnerComposition:'single'}),{}, {seed:12}),budgetPlan=result.plans[0];assert.ok(budgetPlan.cost<=80);assert.equal(new Set(budgetPlan.meals.map(meal=>meal.day)).size,5);assert.ok(!budgetPlan.meals.some(meal=>meal.ingredients.some(item=>['beef','beef-brisket'].includes(item.foodId))));
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',carbs:['rice']}),{}, {seed:13}).plans[0],reserve=plan.shopping.find(i=>i.budgetCategory==='reserve');
 assert.equal(reserve?.budgetCategory,'reserve');assert.equal(plan.cost,plan.budgetCost);assert.equal(plan.checkoutCost,Math.round(((plan.budgetCost??0)+(plan.reserveCost??0))*100)/100);assert.ok((plan.reserveCost??0)>0);
});
test('Budget fallback keeps the real package rules used by checkout',()=>{
 const mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'self_managed' as const},p=prefs({budget:60,budgetMode:'strict',meals:['breakfast','lunch'],mealStatuses,lunchComposition:'single'}),plan=generatePlanVariants(defaultProfile,p,{}, {seed:23}).plans[0];
 const recalculated=shoppingFor(plan.meals,p,{}),budgetCost=Math.round(recalculated.filter(item=>item.budgetCategory==='weekly').reduce((sum,item)=>sum+item.cost,0)*100)/100,checkout=Math.round(recalculated.reduce((sum,item)=>sum+item.cost,0)*100)/100;
 assert.equal(plan.cost,budgetCost);assert.equal(plan.checkoutCost,checkout);assert.ok(plan.cost<=60);assert.deepEqual(plan.shopping.map(item=>[item.foodId,item.purchaseMode,item.purchasedGrams,item.cost]),recalculated.map(item=>[item.foodId,item.purchaseMode,item.purchasedGrams,item.cost]));assert.ok(plan.shopping.some(item=>item.purchaseMode==='pack'));
});
test('Budget matrix finds feasible plans without exceeding the non-reserve budget',()=>{
 for(const budget of [30,40,50,60,80,100,150]){const meals=budget<=40?['breakfast' as const]:['breakfast' as const,'lunch' as const],mealStatuses={breakfast:'planned' as const,lunch:meals.includes('lunch')?'planned' as const:'self_managed' as const,dinner:'self_managed' as const},p=prefs({budget,meals,mealStatuses,lunchComposition:'single'}),plan=generatePlanVariants(defaultProfile,p,{}, {seed:17}).plans[0],budgetCost=Math.round(plan.shopping.filter(item=>item.budgetCategory==='weekly').reduce((sum,item)=>sum+item.cost,0)*100)/100,checkout=Math.round(plan.shopping.reduce((sum,item)=>sum+item.cost,0)*100)/100;assert.ok(plan.cost<=budget,`${budget} 元方案实际为 ${plan.cost}`);assert.equal(plan.cost,budgetCost);assert.equal(plan.checkoutCost,checkout);assert.equal(plan.generationAudit?.finalBudgetCheck.passed,true);assert.ok((plan.generationAudit?.feasibleCandidateCount??0)>0);}
});
test('Generation audit records constraints, candidate rejections, purchases and nutrition checks',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({budget:60,meals:['breakfast','lunch'],mealStatuses:{breakfast:'planned',lunch:'planned',dinner:'self_managed'},lunchComposition:'single'}),{}, {seed:23}).plans[0],audit=plan.generationAudit!;
 assert.equal(audit.budget,60);assert.equal(audit.availableBudget,60-audit.fixedPurchaseCost);assert.ok(audit.rawCandidateCount>=audit.completeCandidateCount&&audit.completeCandidateCount>=audit.feasibleCandidateCount);assert.ok(audit.rejectedCandidates.length>0);assert.deepEqual(audit.purchases.map(item=>item.foodId),plan.shopping.map(item=>item.foodId));assert.deepEqual(audit.nutritionCheck.coverage,plan.coverage);assert.deepEqual(audit.finalBudgetCheck,{passed:true,budgetCost:plan.cost,checkoutCost:plan.checkoutCost,budget:60});
});
test('V15 keeps an explicit validated fallback and budget feasibility is monotonic',()=>{
 for(const budget of [100,120,150,200,300]){const result=generatePlanVariants(defaultProfile,prefs({budget,lunchComposition:'single'}),{}, {seed:17}),fallback=result.plans.at(-1)!;assert.ok(result.plans.every(plan=>plan.cost<=budget));assert.equal(fallback.generationAudit?.searchStatus,'feasible');assert.equal(fallback.generationAudit?.fallbackPreserved,true);assert.equal(fallback.generationAudit?.provenMinimumCost,null);assert.ok((fallback.generationAudit?.bestKnownCost??Infinity)<=fallback.cost);}
});
test('Default generation keeps a deterministic fallback across budget changes',()=>{
 const lower=generatePlanVariants(defaultProfile,prefs({budget:100,lunchComposition:'single'})).plans.at(-1)!,higher=generatePlanVariants(defaultProfile,prefs({budget:200,lunchComposition:'single'})).plans.at(-1)!;
 assert.equal(lower.generationSeed,higher.generationSeed);assert.equal(lower.generationAudit?.bestKnownCost,higher.generationAudit?.bestKnownCost);assert.equal(lower.cost,higher.cost);assert.ok((lower.generationAudit?.rawCandidateCount??0)>0);assert.ok((higher.generationAudit?.rawCandidateCount??0)>0);
});
test('Budget headroom can select a richer deterministic menu without spending the whole budget',()=>{
 const mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'planned' as const},base={days:5,meals:['breakfast' as const,'lunch' as const,'dinner' as const],mealStatuses,lunchComposition:'single' as const,dinnerComposition:'single' as const,proteins:['chicken-breast','chicken-thigh','pork','tenderloin','beef','basa','shrimp','egg','tofu'],lunchStyle:'中西混搭',dinnerStyle:'中西混搭'};
 const plans=[80,150,500].map(budget=>generatePlanVariants(defaultProfile,prefs({...base,budget}),{}, {seed:31}).plans[0]),unique=(plan:typeof plans[number])=>new Set(plan.meals.flatMap(meal=>meal.dishes??[]).filter(dish=>dish.kind!=='staple').map(dish=>dish.id)).size,families=(plan:typeof plans[number])=>new Set(plan.meals.flatMap(meal=>meal.dishes??[]).filter(dish=>dishRole(dish)==='big-meat').flatMap(dish=>dish.ingredients.filter(item=>meatIds.has(item.foodId)).map(item=>proteinFamily(item.foodId))));
 for(const [index,plan] of plans.entries()){assert.ok(plan.cost<=[80,150,500][index]);assert.equal(plan.generationAudit?.finalBudgetCheck.passed,true);assert.ok((plan.generationAudit?.feasibleCandidateCount??0)>0);assert.ok((plan.generationAudit?.rawCandidateCount??0)>0);}assert.ok(unique(plans[2])>=unique(plans[0]));assert.ok(families(plans[2]).size>=families(plans[0]).size);assert.ok([...families(plans[2])].some(id=>['beef','fish','seafood'].includes(id)));assert.ok(plans[2].cost<500);
});
test('Selected proteins form the primary search boundary and unchecked basa or soy cannot leak into it',()=>{
 const selected=['chicken-breast','chicken-thigh','egg','pork','tenderloin','beef','ground-pork','pork-belly','beef-brisket'],preferences=prefs({budget:150,prepMode:'quality',proteins:selected,priorityProteins:['pork'],lunchComposition:'double'}),plans=generatePlanVariants(defaultProfile,preferences,{}, {seed:31}).plans;
 for(const plan of plans){const used=plan.meals.filter(meal=>meal.type!=='breakfast').flatMap(meal=>(meal.dishes??[]).map(mainProteinId).filter((id):id is string=>!!id));assert.ok(used.every(id=>selected.includes(id)),`出现未勾选蛋白质：${used.filter(id=>!selected.includes(id)).join('、')}`);assert.ok(!used.includes('basa'));assert.ok(!used.some(id=>['tofu','northern-tofu','dried-tofu','silken-tofu'].includes(id)));}
});
test('Unchecked affordable proteins are used only after the selected-only stage has no complete solution',()=>{
 const preferences=prefs({budget:100,proteins:['tofu'],priorityProteins:[],lunchComposition:'single'}),plan=generatePlanVariants(defaultProfile,preferences,{}, {seed:31}).plans[0],used=plan.meals.filter(meal=>meal.type!=='breakfast').flatMap(meal=>(meal.dishes??[]).map(mainProteinId).filter((id):id is string=>!!id));
 assert.ok(used.some(id=>id!=='tofu'));assert.ok(plan.adjustments?.some(message=>message.includes('勾选范围内没有')&&message.includes('兜底')));
});
test('Convenience and quality balance real weekly meat occurrences and quality adds recipe variety',()=>{
 const proteins=['chicken-breast','chicken-thigh','egg','pork','tenderloin','beef','ground-pork','pork-belly','beef-brisket'],base={budget:135,proteins,lunchComposition:'double' as const},convenience=generatePlanVariants(defaultProfile,prefs({...base,prepMode:'convenience'}),{}, {seed:31}).plans[0],quality=generatePlanVariants(defaultProfile,prefs({...base,prepMode:'quality'}),{}, {seed:31}).plans[0],convenienceStats=meatOccurrenceStats(convenience),qualityStats=meatOccurrenceStats(quality),baseUnique=(plan:typeof quality)=>new Set(plan.meals.flatMap(meal=>(meal.dishes??[]).filter(dish=>dish.kind!=='staple').map(dish=>baseRotationId(dish.id)))).size;
 assert.ok(convenienceStats.families.size>=2&&convenienceStats.families.size<=3);assert.ok(convenienceStats.dominantShare<=.6001);assert.ok(qualityStats.families.size>=3);assert.ok(qualityStats.dominantShare<=.5001);assert.ok(baseUnique(quality)>baseUnique(convenience));
 assert.deepEqual(mainMeatSequenceStats(convenience),{sameDayRepeats:0,longestStreak:2});assert.deepEqual(mainMeatSequenceStats(quality),{sameDayRepeats:0,longestStreak:1});
});
test('Quality fallback keeps two-family dominance at sixty percent before budget utilization',()=>{
 const proteins=['chicken-breast','chicken-thigh','egg','pork','tenderloin','beef','ground-pork','pork-belly','beef-brisket'],preferences=prefs({budget:100,prepMode:'quality',proteins,lunchComposition:'double'}),plan=generatePlanVariants(defaultProfile,preferences,{}, {seed:31}).plans[0],stats=meatOccurrenceStats(plan),sequence=mainMeatSequenceStats(plan),recalculated=shoppingFor(plan.meals,preferences,{}).filter(item=>item.budgetCategory==='weekly').reduce((sum,item)=>sum+item.cost,0);
 assert.ok(stats.families.size>=2);assert.ok(stats.dominantShare<=.6001||plan.adjustments?.some(note=>note.includes('没有找到主导肉类不超过约 60%')));assert.ok(sequence.longestStreak<=2||plan.adjustments?.some(note=>note.includes('连续两顿以内')));assert.ok(plan.cost<=100);assert.equal(Math.round(recalculated*100),Math.round(plan.cost*100));
});
test('Five-day full meal planning finds the affordable eighty-yuan lane before rejecting the budget',()=>{
 const mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'planned' as const},result=generatePlanVariants(defaultProfile,prefs({budget:80,days:5,meals:['breakfast','lunch','dinner'],mealStatuses,lunchComposition:'single',dinnerComposition:'single'})),fallback=result.plans.at(-1)!;
 assert.ok(result.plans.every(plan=>plan.cost<=80));assert.ok(fallback.cost<=80);assert.equal(fallback.meals.length,15);assert.equal(fallback.generationAudit?.bestKnownCost,fallback.cost);assert.ok((fallback.generationAudit?.rawCandidateCount??0)>300);
});
test('Two-meat-one-vegetable never drops the small-meat dish at a tight budget',()=>{
 const mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'planned' as const},preferences=prefs({budget:80,prepMode:'convenience',days:5,meals:['breakfast','lunch','dinner'],mealStatuses,lunchComposition:'double',dinnerComposition:'double'});
 try{const result=generatePlanVariants(defaultProfile,preferences);for(const plan of result.plans)for(const meal of plan.meals.filter(item=>item.type!=='breakfast')){const roles=(meal.dishes??[]).map(dishRole);assert.equal(roles.filter(role=>role==='big-meat').length,1);assert.equal(roles.filter(role=>role==='small-meat').length,1);assert.equal(roles.filter(role=>role==='pure-vegetable').length,1);assert.equal((meal.dishes??[]).filter(dish=>dish.kind==='staple').length,1);}}catch(error){assert.match((error as Error).message,/符合所选餐食结构|完整结构|最低采购金额/);}
});
test('Combined recommendation adapts quality weight to budget headroom and keeps the cheapest fallback',()=>{
 const result=generatePlanVariants(defaultProfile,prefs({budget:100,lunchComposition:'single'})),quality=result.plans[0],fallback=result.plans.at(-1)!,score=quality.generationAudit?.scoreBreakdown;
 assert.ok(score);const minimum=quality.generationAudit?.bestKnownCost??fallback.cost,headroom=Math.min(1,Math.max(0,(100-minimum)/Math.max(1,minimum*2))),expected=score.cost*(.3-.2*headroom)+score.nutrition*.3+score.preference*(.2+.1*headroom)+score.efficiency*(.15-.05*headroom)+score.prepAndVariety*(.05+.15*headroom);assert.equal(score.total,Math.round(expected*100)/100);assert.ok(fallback.cost<=quality.cost);assert.match(quality.generationAudit?.searchTerminationReason??'',/有限搜索/);
});
test('Each goal mode returns a plan that passes its explicit nutrition floor',()=>{
 for(const goal of ['fat_loss','maintenance','muscle_gain'] as const){const profile={...defaultProfile,goal},plan=generatePlanVariants(profile,prefs({budget:150,lunchComposition:'single'}),{}, {seed:31}).plans[0],check=assessNutritionCoverage(profile,plan.preferences.mealStatuses,plan.coverage);assert.equal(check.passed,true,`${goal}: ${check.issues.join('；')}`);assert.equal(plan.generationAudit?.nutritionCheck.passed,true);}
});
test('Affordable fallback uses real cheaper recipes with matching names and ingredients',()=>{
 const mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'self_managed' as const},plan=generatePlanVariants(defaultProfile,prefs({budget:70,prepMode:'convenience',meals:['breakfast','lunch'],mealStatuses,proteins:['beef'],priorityProteins:['beef'],lunchComposition:'single'}),{}, {seed:23}).plans[0],dishes=plan.meals.flatMap(meal=>meal.dishes??[]),affordable=dishes.filter(dish=>dish.ingredients.some(item=>['chicken-breast','chicken-thigh','pork','basa'].includes(item.foodId)));assert.ok(affordable.length>0);assert.ok(!dishes.some(dish=>dish.ingredients.some(item=>['beef','beef-brisket'].includes(item.foodId))));for(const dish of affordable)assert.ok(!dish.name.includes('牛肉')&&!dish.name.includes('牛腩'));
});
test('Meal replacement, locks and whole-week savings preserve a valid original fallback',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({budget:120,lunchComposition:'single'}),{}, {seed:23}).plans[0],replaced=replacePlanMeal(plan,0,'lunch',{});assert.equal(replaced.meals.filter(meal=>meal.day!==0||meal.type!=='lunch').map(meal=>meal.name).join('|'),plan.meals.filter(meal=>meal.day!==0||meal.type!=='lunch').map(meal=>meal.name).join('|'));assert.ok(replaced.cost<=120);const locked=setMealLocked(plan,0,'lunch',true);assert.throws(()=>replacePlanMeal(locked,0,'lunch',{}),/已锁定/);try{const cheaper=optimizePlanCost(locked,{});assert.ok(cheaper.cost<=plan.cost);assert.equal(cheaper.meals.find(meal=>meal.day===0&&meal.type==='lunch')?.name,plan.meals.find(meal=>meal.day===0&&meal.type==='lunch')?.name);}catch(error){assert.match((error as Error).message,/保留原菜单/);assert.equal(plan.meals.find(meal=>meal.day===0&&meal.type==='lunch')?.name,locked.meals.find(meal=>meal.day===0&&meal.type==='lunch')?.name);}
});
test('A larger budget never reduces requested double-protein structure and restores preferred beef',()=>{
 const mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'self_managed' as const},base={meals:['breakfast' as const,'lunch' as const],mealStatuses,lunchComposition:'double' as const,priorityProteins:['beef']};
 const lean=generatePlanVariants(defaultProfile,prefs({...base,budget:60}),{}, {seed:29}).plans[0],rich=generatePlanVariants(defaultProfile,prefs({...base,budget:500}),{}, {seed:29}).plans[0],structuredMeals=(plan:typeof lean)=>plan.meals.filter(meal=>meal.type!=='breakfast'&&(meal.dishes??[]).some(dish=>dishRole(dish)==='big-meat')&&(meal.dishes??[]).some(dish=>dishRole(dish)==='small-meat')).length;
 assert.ok(lean.cost<=60);assert.ok(rich.cost<=500);assert.ok(structuredMeals(rich)>=structuredMeals(lean));assert.ok(rich.meals.some(meal=>meal.ingredients.some(item=>['beef','beef-brisket'].includes(item.foodId))));
});
test('Fixed food purchase floor is checked against the exact budget',()=>{
 const fixedFoods=[{id:'daily-milk',label:'固定牛奶',frequency:'daily' as const,ingredients:[{foodId:'whole-milk',grams:250}]}];
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({budget:5,budgetMode:'strict',fixedFoods}),{}, {seed:2}),/固定食物按真实采购规格需要.*超过本次采购预算/);
});
test('A cheap but incomplete menu is never used as the budget fallback',()=>{
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({budget:60,budgetMode:'strict',equipment:['电饭煲']}),{}, {seed:5}),/无法完整安排 5 天全部餐次/);
});
test('An eighty-yuan breakfast and lunch profile replaces expensive beef with affordable protein',()=>{
 const fixedFoods=[{id:'latte',label:'自制拿铁',frequency:'daily' as const,ingredients:[{foodId:'whole-milk',grams:250},{foodId:'coffee',grams:2}]}],mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'self_managed' as const};
 const plan=generatePlanVariants(defaultProfile,prefs({budget:80,budgetMode:'strict',meals:['breakfast','lunch'],mealStatuses,fixedFoods,proteins:['chicken-breast','chicken-thigh','egg','pork','beef'],lunchComposition:'single'}),{}, {seed:23}).plans[0];
 assert.ok(plan.cost<=80,`采购费 ${plan.cost} 超过 80 元预算`);assert.equal(plan.meals.length,10);assert.ok(!plan.meals.some(meal=>meal.ingredients.some(item=>['beef','beef-brisket'].includes(item.foodId))));assert.ok(plan.meals.some(meal=>meal.ingredients.some(item=>['chicken-breast','chicken-thigh','egg','tofu','dried-tofu','silken-tofu'].includes(item.foodId))));
 assert.ok(plan.adjustments?.some(message=>message.includes('较高价食材')));
});
test('Affordable substitution honors exclusions and a generous budget restores preferred beef',()=>{
 const restricted=generatePlanVariants(defaultProfile,prefs({budget:90,proteins:['beef'],priorityProteins:['beef'],excluded:'鸡蛋、豆制品'}),{}, {seed:29}).plans[0];assert.ok(restricted.cost<=90);assert.ok(!restricted.meals.some(meal=>meal.ingredients.some(item=>['egg','tofu','dried-tofu','silken-tofu','soybeans'].includes(item.foodId))));assert.ok(!restricted.meals.some(meal=>meal.ingredients.some(item=>['beef','beef-brisket'].includes(item.foodId))));
 const generous=generatePlanVariants(defaultProfile,prefs({budget:500,priorityProteins:['beef']}),{}, {seed:29}).plans[0];assert.ok(generous.meals.some(meal=>meal.ingredients.some(item=>['beef','beef-brisket'].includes(item.foodId))));
});
test('Near-boundary package demand is reduced by at most ten percent instead of opening a wasteful extra pack',()=>{
 const makeMeal=(grams:number)=>({day:0,type:'lunch' as const,recipeId:'beef',name:'牛肉',emoji:'',ingredients:[{foodId:'beef',grams}],nutrition:{calories:0,protein:0,carbs:0,fat:0},fixedLabels:[],dishes:[{id:'beef',name:'牛肉',kind:'meat' as const,ingredients:[{foodId:'beef',grams}],instructions:[]}]});
 const near=[makeMeal(550)],changes=optimizePackedQuantities(near,prefs());const nearRow=shoppingFor(near,prefs(),{},undefined,changes)[0];assert.equal(nearRow.packCount,1);assert.equal(Math.round(nearRow.grams),500);assert.equal(nearRow.originalQuantity,550);assert.equal(nearRow.packageUtilization,1);assert.ok(nearRow.optimizationNote?.includes('避免多开'));
 const useful=[makeMeal(800)],usefulChanges=optimizePackedQuantities(useful,prefs());const usefulRow=shoppingFor(useful,prefs(),{},undefined,usefulChanges)[0];assert.equal(usefulRow.packCount,2);assert.equal(usefulRow.grams,800);assert.equal(usefulRow.packageUtilization,.8);
});
test('Western meals use western dishes first and only neutral Chinese vegetable fallbacks',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',lunchStyle:'西式',dinnerStyle:'西式',lunchComposition:'single',dinnerComposition:'single'}),{}, {seed:21}).plans[0],westernIds=new Set(westernDishes.map(d=>d.id));
 const neutral=new Set(['veg_002','veg_003','veg_004']);for(const meal of plan.meals.filter(m=>m.type!=='breakfast'))for(const dish of meal.dishes?.filter(d=>d.kind!=='staple')??[]){if(dish.kind==='meat')assert.ok(westernIds.has(dish.id),dish.name);else assert.ok(westernIds.has(dish.id)||neutral.has(dish.id),dish.name);}
 if(plan.meals.some(m=>m.dishes?.some(d=>neutral.has(d.id))))assert.ok(plan.adjustments?.some(a=>a.includes('清淡中式蔬菜')));
});
test('Prep mode is required and controls total weekly dish count',()=>{
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({prepMode:null})),/备餐|品质/);
 const convenience=generatePlanVariants(defaultProfile,prefs({prepMode:'convenience',budgetMode:'unlimited'})).plans[0];
 const quality=generatePlanVariants(defaultProfile,prefs({prepMode:'quality',budgetMode:'unlimited'})).plans[0];
 const unique=(plan:typeof convenience,role:'big-meat'|'small-meat'|'pure-vegetable',base=false)=>new Set(plan.meals.flatMap(m=>m.dishes??[]).filter(d=>dishRole(d)===role).map(d=>base?baseRotationId(d.id):d.id)).size;
 assert.ok(unique(convenience,'big-meat',true)>=1&&unique(convenience,'big-meat',true)<=2);assert.ok(unique(convenience,'small-meat')>=1&&unique(convenience,'small-meat')<=2);assert.ok(unique(convenience,'pure-vegetable',true)>=1&&unique(convenience,'pure-vegetable',true)<=2);assert.ok(unique(convenience,'big-meat')<=4);assert.ok(unique(convenience,'pure-vegetable')<=4);
 assert.ok(unique(quality,'big-meat')>=3&&unique(quality,'big-meat')<=4);assert.ok(unique(quality,'small-meat')>=2&&unique(quality,'small-meat')<=3);assert.ok(unique(quality,'pure-vegetable')>=3&&unique(quality,'pure-vegetable')<=4);
 assert.ok(convenience.diversity.usedProteinIds.length<=2);assert.ok(quality.diversity.usedProteinIds.length<=4);
 assert.ok(!convenience.warnings.some(w=>w.includes('未排满')));assert.ok(!quality.warnings.some(w=>w.includes('未排满')));
});
test('Convenience keeps two meat and vegetable cores, then changes both cooking styles after day three',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({prepMode:'convenience',budgetMode:'unlimited'}),{}, {seed:31}).plans[0],mains=plan.meals.filter(meal=>meal.type!=='breakfast'),before=mains.filter(meal=>meal.day<3),after=mains.filter(meal=>meal.day>=3),byRole=(meals:typeof mains,role:'big-meat'|'pure-vegetable',key:(dish:Dish)=>string|undefined)=>{const map=new Map<string,Set<string>>();for(const dish of meals.flatMap(meal=>meal.dishes??[]).filter(dish=>dishRole(dish)===role)){const core=key(dish);if(!core)continue;const ids=map.get(core)??new Set<string>();ids.add(dish.id);map.set(core,ids);}return map;},beforeMeat=byRole(before,'big-meat',mainProteinId),afterMeat=byRole(after,'big-meat',mainProteinId),beforeVegetables=byRole(before,'pure-vegetable',mainVegetableId),afterVegetables=byRole(after,'pure-vegetable',mainVegetableId);
 assert.equal(beforeMeat.size,2);assert.equal(beforeVegetables.size,2);assert.deepEqual([...afterMeat.keys()].sort(),[...beforeMeat.keys()].sort());assert.deepEqual([...afterVegetables.keys()].sort(),[...beforeVegetables.keys()].sort());for(const [core,ids] of afterMeat)assert.ok([...ids].every(id=>id.includes('--rotation-')&&!beforeMeat.get(core)?.has(id)));for(const [core,ids] of afterVegetables)assert.ok([...ids].every(id=>id.includes('--rotation-')&&!beforeVegetables.get(core)?.has(id)));assert.ok(!mains.flatMap(meal=>meal.dishes??[]).filter(dish=>dishRole(dish)==='small-meat').some(dish=>dish.id.includes('--rotation-')));assert.ok(plan.adjustments?.some(note=>note.includes('前 3 天')&&note.includes('后 2 天')));
});
test('Strict budgets prefer a feasible 80–100 percent quality plan while preserving the cheapest fallback',()=>{
 for(const prepMode of ['quality','convenience'] as const){const budget=100,result=generatePlanVariants(defaultProfile,prefs({prepMode,budget}),{}, {seed:31}),quality=result.plans[0],fallback=result.plans.at(-1)!;assert.ok(quality.cost>=budget*.8&&quality.cost<=budget,`${prepMode}: ${quality.cost}`);assert.ok(fallback.cost<=quality.cost);assert.ok(quality.adjustments?.some(note=>note.includes('80%–100%')));}
 const roomy=generatePlanVariants(defaultProfile,prefs({budget:500}),{}, {seed:31}).plans[0];assert.ok(roomy.cost<400);assert.ok(roomy.adjustments?.some(note=>note.includes('没有采购金额达到预算 80%')));
});
test('Weekly meat diversity counts real meat families, including ground pork but excluding eggs and soy',()=>{
 assert.equal(new Set(['chicken-breast','chicken-thigh'].filter(id=>meatIds.has(id)).map(proteinFamily)).size,1);
 assert.deepEqual([...new Set(['chicken-breast','ground-pork','egg','tofu'].filter(id=>meatIds.has(id)).map(proteinFamily))].sort(),['pork','poultry']);
});
test('Convenience and quality plans use at least two meat families whenever a verified candidate exists',()=>{
 for(const prepMode of ['convenience','quality'] as const)for(const budget of [80,100,150,500]){try{const result=generatePlanVariants(defaultProfile,prefs({prepMode,budget}),{}, {seed:31});for(const plan of result.plans){const count=planMeatFamilies(plan).size,downgraded=plan.adjustments?.some(note=>note.includes('没有找到两种肉类来源'));assert.ok(count>=2||downgraded,`${prepMode}/${budget}: ${count}`);if(prepMode==='convenience')assert.ok(count<=3,`${prepMode}/${budget}: ${count}`);}}catch(error){assert.match((error as Error).message,/最低采购金额|未达到品质模式/);}}
 for(const prepMode of ['convenience','quality'] as const)assert.throws(()=>generatePlanVariants(defaultProfile,prefs({prepMode,budget:70}),{}, {seed:31}),/最低采购金额|未达到品质模式/);
});
test('Budget matrix keeps real price choices diverse and reports an infeasible low budget honestly',()=>{
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({budget:60}),{}, {seed:31}),/最低采购金额|尚未找到/);
 const plans=[100,150,300].map(budget=>generatePlanVariants(defaultProfile,prefs({budget}),{}, {seed:31}).plans[0]);for(const [index,plan] of plans.entries()){assert.ok(plan.cost<=[100,150,300][index]);const recalculated=shoppingFor(plan.meals,plan.requestedPreferences??plan.preferences,{}).filter(item=>item.budgetCategory!=='reserve').reduce((sum,item)=>sum+item.cost,0);assert.equal(Math.round(recalculated*100),Math.round(plan.cost*100));}
 const sources=new Set(plans.flatMap(plan=>plan.diversity.usedProteinIds.map(proteinFamily)));assert.ok(sources.has(proteinFamily('basa')));assert.ok(sources.has(proteinFamily('pork'))||sources.has(proteinFamily('tenderloin')));
});
test('Never feedback, ingredient exclusion and equipment limits survive all alternatives',()=>{
 const result=generatePlanVariants(defaultProfile,prefs({budget:150,excluded:'花生、牛肉',feedback:{pork_003:'never'},equipment:['炒锅','煮锅','电饭煲']}));for(const p of result.plans)for(const m of p.meals){assert.ok(!m.dishes?.some(d=>d.id==='pork_003'));for(const i of m.ingredients)assert.ok(!['beef','beef-brisket','peanut'].includes(i.foodId));assert.ok(!m.dishes?.some(d=>homeDishes.find(h=>h.id===d.id)?.equipment.includes('蒸锅')));}
});
test('Inventory is deducted before packs; pantry has usage cost but zero new cash',()=>{
 const meals=[{ingredients:[{foodId:'pork',grams:650},{foodId:'oil',grams:10}]}] as Meal[];const list=shoppingFor(meals,prefs({inventory:{pork:200}}),{pork:20});const pork=list.find(i=>i.foodId==='pork')!,oil=list.find(i=>i.foodId==='oil')!;
 assert.equal(pork.inventoryUsed,200);assert.equal(pork.packCount,1);assert.equal(pork.purchasedGrams,500);assert.equal(pork.leftoverGrams,50);assert.equal(pork.cost,20);assert.equal(pork.consumedCost,26);assert.equal(oil.cost,0);assert.ok(oil.consumedCost>0);
});
test('Package and loose weight costs are reproducible and inventory can cover entire requirement',()=>{
 const meals=[{ingredients:[{foodId:'pork',grams:180}]}] as Meal[];
 const row=shoppingFor(meals,prefs({packageSizes:{pork:{mode:'weight',grams:500,label:'散称500g'}}}),{pork:10})[0];assert.equal(row.purchasedGrams,200);assert.equal(row.cost,4);
 const existing=shoppingFor(meals,prefs({inventory:{pork:500}}),{})[0];assert.equal(existing.cost,0);assert.equal(existing.leftoverGrams,320);
});
test('Nutrition interval and per serving math use input bounds, middle quantities and all oil',()=>{
 const c=calculateRecipe(recipe());assert.ok(c.complete);assert.equal(c.total.min.calories,150*1.43+5*9);assert.ok(Math.abs(c.total.max.calories-(180*1.43+10*9))<1e-8);assert.equal(c.perServing.min.calories,c.total.min.calories/2);assert.equal(c.standard[0].grams,82.5);assert.equal(c.standard[1].grams,3.75);
});
test('Missing food, unknown cooked values and missing price cannot produce full nutrition or recommendations',()=>{
 assert.equal(calculateRecipe(recipe({ingredients:[{foodId:'unknown',min:100,max:100,unit:'g',state:'raw'}]})).complete,false);
 assert.equal(calculateRecipe(recipe({ingredients:[{foodId:'pork',min:100,max:100,unit:'g',state:'cooked'}]})).complete,false);
 const r=recipe({customFoods:[{id:'custom',name:'新食材',brand:'test',basis:'g',state:'raw'}],ingredients:[{foodId:'custom',min:100,max:100,unit:'g',state:'raw'}]});assert.equal(calculateRecipe(r).complete,false);assert.ok(recommendationIssues(r).length>0);
});
test('Milliliters do not assume unit density, count weight is editable',()=>{
 const c=calculateRecipe(recipe({servings:1,ingredients:[{foodId:'egg',min:2,max:2,unit:'count',state:'raw',countWeight:45}]}));assert.equal(c.standard[0].grams,90);
 const r=recipe({servings:1,ingredients:[{foodId:'custom',min:100,max:100,unit:'ml',state:'raw'}],customFoods:[{id:'custom',name:'酱',brand:'test',basis:'g',state:'raw',nutrition:{calories:100,protein:1,carbs:10,fat:1},price:5,packageQuantity:200}]});assert.equal(calculateRecipe(r).complete,false);r.customFoods[0].density=1.2;assert.equal(calculateRecipe(r).total.min.calories,120);
});
test('Guest migration preserves settings and account namespaces never read guest data',()=>{
 const legacyProfile={...defaultProfile} as Partial<typeof defaultProfile>;delete legacyProfile.calorieMode;const legacy={version:1,profile:legacyProfile,preferences:{...defaultPreferences,budget:123},prices:{pork:17},checked:[],plan:null};const map=new Map<string,string>([['meal-budget-planner:v1',JSON.stringify(legacy)]]);const storage={getItem:(key:string)=>map.get(key)??null};assert.equal(readLocal(null,storage).state.preferences.budget,123);assert.equal(readLocal(null,storage).state.profile.calorieMode,'recommended');assert.equal(readLocal('account-a',storage).state.preferences.budget,80);assert.notEqual(stateKey('account-a'),stateKey('account-b'));assert.equal(migrateState(legacy).version,4);assert.equal(emptyState().personalRecipes.length,0);
});
test('V7 shortened menus are retained as outdated while profile and preferences remain available',()=>{
 const state=emptyState(),current=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited'}),{}, {seed:31}).plans[0],legacyPlan={...current,algorithmVersion:7 as const,preferences:{...current.preferences,days:3},requestedPreferences:{...current.preferences,days:5},meals:current.meals.filter(meal=>meal.day<3)};
 const migrated=migrateState({...state,profile:defaultProfile,preferences:prefs(),savedProfile:defaultProfile,savedPreferences:prefs(),plan:legacyPlan});assert.equal(migrated.plan?.isOutdated,true);assert.equal(migrated.plan?.preferences.days,3);assert.equal(migrated.plan?.requestedPreferences?.days,5);assert.equal(migrated.savedPreferences?.days,5);
});
test('V15 storage migration keeps reserve purchases outside the budget but inside checkout',()=>{
 const state=emptyState(),current=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',carbs:['rice']}),{}, {seed:13}).plans[0],migrated=migrateState({...state,plan:current});
 assert.equal(migrated.plan?.isOutdated,undefined);assert.equal(migrated.plan?.cost,current.budgetCost);assert.equal(migrated.plan?.checkoutCost,current.checkoutCost);assert.equal(migrated.plan?.checkoutCost,Math.round(((migrated.plan?.budgetCost??0)+(migrated.plan?.reserveCost??0))*100)/100);assert.ok((migrated.plan?.reserveCost??0)>0);
 const old=migrateState({...state,plan:{...current,algorithmVersion:14}});assert.equal(old.plan?.isOutdated,true);
});
test('Dietary exclusions normalize aliases and reject unknown custom terms',()=>{
 const parsed=resolveExclusions('不吃西蓝花、牛肉、香菜');assert.deepEqual(parsed.unknown,[]);assert.ok(parsed.resolved.some(v=>v.foodIds.includes('broccoli')));assert.ok(parsed.resolved.some(v=>v.foodIds.includes('cilantro')));
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',excluded:'不吃西蓝花'}),{}, {seed:11}).plans[0];assert.ok(plan.meals.every(m=>!m.ingredients.some(i=>i.foodId==='broccoli')));
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({excluded:'火星菜'}),{}, {seed:11}),/无法识别忌口/);
});
test('Seeded refresh keeps core ingredients while changing eligible arrangements',()=>{
 const first=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited'}),{}, {seed:10}).plans[0];
 const refreshed=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited'}),{}, {seed:99,lockedCoreIngredients:{proteins:first.coreProteinIds??[],vegetables:first.coreVegetableIds??[]}}).plans[0];
 assert.deepEqual(refreshed.coreProteinIds,first.coreProteinIds);assert.deepEqual(refreshed.coreVegetableIds,first.coreVegetableIds);assert.equal(refreshed.algorithmVersion,15);assert.equal(refreshed.preferences.days,5);
});
test('Quality refresh fully replaces generated recipes while preserving structure and variety',()=>{
 const mealStatuses={breakfast:'planned' as const,lunch:'planned' as const,dinner:'planned' as const};
 for(const budget of [100,135,150]){
  const preferences=prefs({budget,prepMode:'quality',days:5,meals:['breakfast','lunch','dinner'],mealStatuses,lunchComposition:'double',dinnerComposition:'double'}),first=generatePlanVariants(defaultProfile,preferences,{}, {seed:31}).plans[0],dishIds=[...new Set(refreshableRecipeEntries(first).map(item=>item.id))],refreshed=generatePlanVariants(defaultProfile,preferences,{}, {seed:99,refreshContext:{coreProteinIds:first.diversity.usedProteinIds,dishIds,currentPlan:first}}).plans[0];
  for(const plan of [first,refreshed]){for(const meal of plan.meals.filter(item=>item.type!=='breakfast')){const roles=(meal.dishes??[]).map(dishRole);assert.equal(roles.filter(role=>role==='big-meat').length,1);assert.equal(roles.filter(role=>role==='small-meat').length,1);assert.equal(roles.filter(role=>role==='pure-vegetable').length,1);assert.equal((meal.dishes??[]).filter(dish=>dish.kind==='staple').length,1);}const meatDishes=new Set(plan.meals.flatMap(meal=>(meal.dishes??[]).filter(dish=>['big-meat','small-meat'].includes(dishRole(dish))).map(dish=>dish.id))),vegetables=new Set(plan.meals.flatMap(meal=>(meal.dishes??[]).filter(dish=>dishRole(dish)==='pure-vegetable').map(dish=>dish.id))),recalculated=shoppingFor(plan.meals,preferences,{}).filter(item=>item.budgetCategory==='weekly').reduce((sum,item)=>sum+item.cost,0);assert.ok(meatDishes.size>=4,`${budget} 元只有 ${meatDishes.size} 种含肉菜`);assert.ok(vegetables.size>=3,`${budget} 元只有 ${vegetables.size} 种纯素菜`);assert.ok(plan.cost<=budget);assert.equal(Math.round(recalculated*100),Math.round(plan.cost*100));}const refreshedIds=refreshableRecipeEntries(refreshed).map(item=>item.id),overlap=refreshedIds.filter(id=>dishIds.includes(id));if(overlap.length)assert.ok(refreshed.adjustments?.some(note=>note.includes('仍重复：')));else{assert.ok(refreshed.adjustments?.some(note=>note.includes('菜单已全部换新')));assert.ok((refreshed.generationAudit?.rawCandidateCount??Infinity)<=(first.generationAudit?.rawCandidateCount??0)+1);}if(budget===150)assert.deepEqual(overlap,[],`宽裕预算刷新仍重复：${overlap.join('、')}`);
 }
});
test('Refresh keeps locked meals and fully replaces every other generated recipe',()=>{
 const preferences=prefs({budget:150}),first=setMealLocked(generatePlanVariants(defaultProfile,preferences,{}, {seed:31}).plans[0],0,'lunch',true),dishIds=[...new Set(refreshableRecipeEntries(first).map(item=>item.id))],refreshed=generatePlanVariants(defaultProfile,preferences,{}, {seed:99,refreshContext:{coreProteinIds:first.diversity.usedProteinIds,dishIds,currentPlan:first}}).plans[0],lockedBefore=first.meals.find(meal=>meal.day===0&&meal.type==='lunch'),lockedAfter=refreshed.meals.find(meal=>meal.day===0&&meal.type==='lunch'),overlap=refreshableRecipeEntries(refreshed,new Set(first.lockedMealKeys)).filter(item=>dishIds.includes(item.id));
 assert.deepEqual(lockedAfter,lockedBefore);assert.deepEqual(refreshed.lockedMealKeys,first.lockedMealKeys);assert.deepEqual(overlap,[]);assert.ok(refreshed.cost<=preferences.budget);assert.ok(refreshed.adjustments?.some(note=>note.includes('菜单已全部换新')));
});
test('Refresh preserves fixed breakfast food while replacing its generated breakfast recipe',()=>{
 const fixedFoods=[{id:'daily-milk',label:'固定牛奶',frequency:'daily' as const,ingredients:[{foodId:'whole-milk',grams:200}]}],preferences=prefs({budget:150,fixedFoods}),first=generatePlanVariants(defaultProfile,preferences,{}, {seed:31}).plans[0],dishIds=[...new Set(refreshableRecipeEntries(first).map(item=>item.id))],refreshed=generatePlanVariants(defaultProfile,preferences,{}, {seed:99,refreshContext:{coreProteinIds:first.diversity.usedProteinIds,dishIds,currentPlan:first}}).plans[0];
 for(const meal of refreshed.meals.filter(item=>item.type==='breakfast'))assert.equal(meal.fixedIngredients?.find(item=>item.foodId==='whole-milk')?.grams,200);assert.deepEqual(refreshableRecipeEntries(refreshed).filter(item=>refreshed.meals.some(meal=>meal.type==='breakfast'&&meal.recipeId===item.id)).filter(item=>dishIds.includes(item.id)),[]);
});
test('Refresh falls back to the fewest repeated recipes and reports them explicitly',()=>{
 const preferences=prefs({budgetMode:'unlimited',prepMode:'convenience',days:1,meals:['lunch'],mealStatuses:{breakfast:'self_managed',lunch:'planned',dinner:'self_managed'},lunchComposition:'single'}),first=generatePlanVariants(defaultProfile,preferences,{}, {seed:31}).plans[0],allowed=new Set(first.meals.flatMap(meal=>(meal.dishes??[]).map(dish=>dish.id))),feedback=Object.fromEntries([...homeDishes,...westernDishes].filter(dish=>!allowed.has(dish.id)).map(dish=>[dish.id,'never' as const])),restricted={...preferences,feedback},dishIds=[...new Set(refreshableRecipeEntries(first).map(item=>item.id))],refreshed=generatePlanVariants(defaultProfile,restricted,{}, {seed:99,refreshContext:{coreProteinIds:first.diversity.usedProteinIds,dishIds,currentPlan:first}}).plans[0];
 assert.ok(refreshableRecipeEntries(refreshed).some(item=>dishIds.includes(item.id)));assert.ok(refreshed.adjustments?.some(note=>note.includes('仍重复：')));
});
test('Private recipe opt-in, feedback and interval midpoint are honored without changing other dishes',()=>{
 const own=recipe({id:'own-pork',name:'自己的肉片',servings:1,ingredients:[{foodId:'pork',min:100,max:120,unit:'g',state:'raw'},{foodId:'egg',min:100,max:100,unit:'g',state:'raw'},{foodId:'oil',min:3,max:5,unit:'g',state:'raw'}]});
 const base=prefs({days:2,budgetMode:'unlimited',lunchComposition:'double',meals:['lunch'],personalRecipes:[own],feedback:{'own-pork':'like'}});
 const disabled=generatePlanVariants(defaultProfile,base).plans[0];assert.ok(!disabled.meals.some(m=>m.dishes?.some(d=>d.id===own.id)));
 own.recommend=true;const enabled=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:1550},{...base,proteins:['pork']},{}, {seed:9,lockedCoreIngredients:{proteins:['pork'],vegetables:[]}}).plans[0],dish=enabled.meals.flatMap(m=>m.dishes??[]).find(d=>d.id===own.id);assert.ok(dish);assert.equal(dish.ingredients.find(i=>i.foodId==='pork')?.grams,110);assert.ok((enabled.generationAudit?.rawCandidateCount??0)>0);
 const blocked=generatePlanVariants(defaultProfile,{...base,feedback:{'own-pork':'never'}}).plans[0];assert.ok(!blocked.meals.some(m=>m.dishes?.some(d=>d.id===own.id)));
});
test('Incomplete private drafts do not crash the food registry; price overrides are used by calculator',()=>{
 assert.doesNotThrow(()=>plannerFoods(prefs({personalRecipes:[recipe({servings:0})]})));
 const c=calculateRecipe(recipe({servings:1}),{pork:10,oil:0});assert.ok(Math.abs(c.consumedCost!-3.3)<1e-8);
 assert.throws(()=>calculateRecipe(recipe(),{pork:-1}));
 assert.throws(()=>calculateRecipe(recipe({customFoods:[{id:'pork',name:'替代原料',brand:'',basis:'g',state:'raw'}]})));
});
test('Excluded staples remain excluded and no-freezer safety conflicts block generation',()=>{
 const p=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',excluded:'大米'})).plans[0];assert.ok(p.meals.every(m=>!m.ingredients.some(i=>i.foodId==='rice')));assert.ok(p.meals.filter(m=>m.type!=='breakfast').every(m=>m.dishes?.some(d=>d.kind==='staple')));
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({freezer:false,budgetMode:'unlimited'})),/无法完整安排 5 天全部餐次/);
});
