import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeDishes, westernDishes, completeMeals, recipeTemplates } from '../src/data/catalog';
import { foodById } from '../src/data/foods';
import { defaultPreferences, defaultProfile } from '../src/lib/defaults';
import { calculateActivityLevel, calculateNutritionTargets, calculateTDEE, calorieWarnings } from '../src/lib/nutrition';
import { generatePlanVariants, shoppingFor, plannerFoods, optimizePackedQuantities } from '../src/lib/planner-v4';
import { calculateRecipe, recommendationIssues } from '../src/lib/recipe-calculator';
import { emptyState, migrateState, readLocal, stateKey } from '../src/lib/user-storage';
import { resolveExclusions } from '../src/lib/weekly-planner';
import { proteinFamily } from '../src/lib/food-policy';
import { matchCommonRecipes } from '../src/lib/recipe-matcher';
import { portionLabel, solidFists } from '../src/lib/portion-display';
import type { PersonalRecipe, Preferences, Meal } from '../src/lib/types';
const prefs=(patch:Partial<Preferences>={}):Preferences=>{const meals=patch.meals??['breakfast','lunch','dinner'];return {...structuredClone(defaultPreferences),prepMode:'quality',days:5,meals,lunchComposition:'double',lunchStyle:'中西混搭',dinnerStyle:'中西混搭',proteins:['chicken-breast','chicken-thigh','pork','tenderloin','beef','basa','shrimp','egg','tofu'],budget:100,...patch,mealStatuses:patch.mealStatuses??{breakfast:meals.includes('breakfast')?'planned':'self_managed',lunch:meals.includes('lunch')?'planned':'self_managed',dinner:meals.includes('dinner')?'planned':'self_managed'}};};
const recipe=(patch:Partial<PersonalRecipe>={}):PersonalRecipe=>({id:'test',name:'肉片炒蛋',servings:2,ingredients:[{foodId:'pork',min:150,max:180,unit:'g',state:'raw'},{foodId:'oil',min:5,max:10,unit:'g',state:'raw'}],customFoods:[],instructions:['分开炒熟，再混合'],cookTime:15,equipment:['炒锅'],storage:'冷藏近期食用，其余冷冻',freezerFriendly:true,recommend:false,kind:'meat',cuisine:'中式家常',updatedAt:'2026-10-07',...patch});
test('Both supplementary libraries are imported and independent dishes have resolvable ingredients',()=>{
 assert.equal(homeDishes.length,87);assert.equal(completeMeals.length,50);assert.equal(recipeTemplates.length,14);
 for(const d of [...homeDishes,...completeMeals]){assert.ok(d.instructions.length>0);for(const i of d.ingredients){assert.ok(foodById[i.foodId],i.foodId);assert.ok(i.grams>0);}}
 assert.notEqual(homeDishes.find(d=>d.id==='veg_004')!.ingredients[0].foodId,homeDishes.find(d=>d.id==='veg_005')!.ingredients[0].foodId);
 assert.ok(homeDishes.find(d=>d.id==='veg_009')!.ingredients.some(i=>i.foodId==='oyster-sauce'));
});
test('Conservative activity matrix and three goal multipliers',()=>{
 assert.equal(calculateActivityLevel('mostly_sitting',4),'light');assert.equal(calculateActivityLevel('frequent_walking',3),'moderate');assert.equal(calculateActivityLevel('standing_walking',3),'high');assert.equal(calculateActivityLevel('physical',0),'high');
 const sedentary={...defaultProfile,dailyActivity:'mostly_sitting' as const,training:0};assert.equal(calculateTDEE(sedentary),1346.5*1.2);
 assert.equal(calculateNutritionTargets({...sedentary,goal:'fat_loss'}).calories,Math.max(1200,1346.5*1.2*.8));
 assert.equal(calculateNutritionTargets({...sedentary,goal:'maintenance'}).calories,1346.5*1.2);
 assert.equal(calculateNutritionTargets({...sedentary,goal:'muscle_gain'}).calories,1346.5*1.2*1.08);
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',snackEnabled:true})).plans[0];assert.equal(plan.mealTarget.calories+150,plan.targets.calories);
});
test('Recommended, BMR and custom calories preserve user choice with non-blocking warnings',()=>{
 const recommended=calculateNutritionTargets(defaultProfile),bmr=calculateNutritionTargets({...defaultProfile,calorieMode:'bmr'}),custom=calculateNutritionTargets({...defaultProfile,calorieMode:'custom',customCalories:900});
 assert.equal(recommended.calorieMode,'recommended');assert.equal(recommended.recommendedCalories,recommended.calories);
 assert.equal(bmr.calories,bmr.bmr);assert.equal(bmr.calorieMode,'bmr');
 assert.equal(custom.calories,900);assert.equal(custom.calorieMode,'custom');assert.equal(custom.carbs,0);assert.ok(custom.macroCaloriesExceeded);
 const warnings=calorieWarnings({...defaultProfile,calorieMode:'custom',customCalories:900},custom);assert.ok(warnings.some(w=>w.includes('最低保护')));assert.ok(warnings.some(w=>w.includes('基础代谢')));assert.ok(warnings.some(w=>w.includes('碳水')));
 const plan=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:900},prefs({budgetMode:'unlimited'})).plans[0];assert.equal(plan.targets.calories,900);assert.ok(plan.warnings.some(w=>w.includes('最低保护')));
 assert.throws(()=>generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:0},prefs()),/正数/);
});
test('Custom calorie targets cap every generated day and expose exact component calories',()=>{
 for(const target of [900,1200,1500,2000])for(const seed of [7,21,88]){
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
test('Lunch prefers rice, dinner prefers coarse staples, and every generated dish has a practical fist label',()=>{
 const plan=generatePlanVariants({...defaultProfile,calorieMode:'custom',customCalories:1200},prefs({budgetMode:'unlimited',days:3,carbs:['pasta']}),{}, {seed:19}).plans[0];
 for(const meal of plan.meals.filter(m=>m.type==='lunch'))assert.ok(meal.dishes?.some(d=>d.kind==='staple'&&['rice','brown-rice'].includes(d.ingredients[0].foodId)));
 for(const meal of plan.meals.filter(m=>m.type==='dinner'))assert.ok(meal.dishes?.some(d=>d.kind==='staple'&&['sweet-potato','potato','yam'].includes(d.ingredients[0].foodId)));
 for(const meal of plan.meals)for(const dish of meal.dishes??[]){const item=meal.calorieItems?.find(v=>v.id===dish.id);assert.ok(item?.portionLabel?.includes('拳'));assert.ok(solidFists(dish.ingredients,plannerFoods(plan.preferences))>=.5);}
 assert.ok(plan.meals.filter(m=>m.type==='breakfast').every(m=>(plan.recipes.find(r=>r.id===m.recipeId)?.cookTime??99)<=10));
});
test('Staple priorities respect exclusions and fist conversions retain raw-weight context',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',days:1,carbs:['pasta'],excluded:'大米、糙米、红薯、土豆、山药'}),{}, {seed:4}).plans[0];
 for(const meal of plan.meals.filter(m=>m.type!=='breakfast'))assert.equal(meal.dishes?.find(d=>d.kind==='staple')?.ingredients[0].foodId,'pasta');
 assert.equal(solidFists([{foodId:'rice',grams:60}],foodById),1);
 assert.match(portionLabel([{foodId:'rice',grams:60}],foodById),/约 1 拳.*生重约 60g/);
 assert.match(portionLabel([{foodId:'milk',grams:250}],foodById),/约 1 杯.*250ml/);
});
test('User fixed foods are the only explicit calorie-cap exception',()=>{
 const profile={...defaultProfile,calorieMode:'custom' as const,customCalories:900},fixedFoods=[{id:'large-milk',label:'固定牛奶',frequency:'daily' as const,ingredients:[{foodId:'whole-milk',grams:2000}]}],plan=generatePlanVariants(profile,prefs({budgetMode:'unlimited',days:1,fixedFoods}),{}, {seed:3}).plans[0];
 assert.equal(plan.targets.calories,900);assert.equal(plan.calorieCapExceededByFixed,true);assert.ok(plan.warnings.some(w=>w.includes('固定食物本身已超过')));assert.ok(plan.meals.some(m=>m.calorieItems?.some(item=>item.id==='large-milk'&&item.kind==='fixed')));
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
test('High budget double-meat meals never duplicate a dish and prefer different meat families',()=>{
 const p=prefs({budget:500});const plan=generatePlanVariants(defaultProfile,p).plans[0];
 assert.equal(plan.meals.length,15);assert.equal(plan.warnings.filter(w=>w.includes('缺少')).length,0,JSON.stringify(plan.warnings));
 const counts=new Map<string,number>();for(let day=0;day<5;day++){const meals=plan.meals.filter(m=>m.day===day&&m.type!=='breakfast');for(const m of meals){const dishes=m.dishes!.filter(d=>d.kind!=='staple'),meats=dishes.filter(d=>d.kind==='meat');assert.equal(meats.length,m.type==='lunch'?2:1);assert.equal(m.dishes!.filter(d=>d.kind==='vegetable').length,1);assert.equal(new Set(dishes.map(d=>d.id)).size,dishes.length);if(meats.length===2){const families=meats.map(d=>proteinFamily(d.ingredients.find(i=>foodById[i.foodId]?.category==='protein')?.foodId??''));assert.equal(new Set(families).size,2);}for(const d of dishes)counts.set(d.id,(counts.get(d.id)??0)+1);}}
 assert.ok(counts.size>=6);assert.ok(plan.diversity.usedProteinIds.length<=2);assert.ok((plan.prepTime??0)<=105);
 assert.deepEqual(p, prefs({budget:500}));
});
test('100 yuan returns honest budget alternatives while retaining the original request',()=>{
 const p=prefs({fixedFoods:[{id:'latte',label:'自制拿铁',frequency:'daily',ingredients:[{foodId:'whole-milk',grams:250},{foodId:'coffee',grams:2}]}]});const result=generatePlanVariants(defaultProfile,p);
 assert.ok(result.plans.length>=1&&result.plans.length<=2);assert.deepEqual(result.request.preferences,p);
 for(const plan of result.plans){assert.equal(plan.cost,plan.budgetCost);assert.equal(plan.consumedCost,Math.round(plan.shopping.reduce((s,i)=>s+i.consumedCost,0)*100)/100);assert.equal(plan.purchaseCost,Math.round(plan.shopping.reduce((s,i)=>s+i.cost,0)*100)/100);assert.equal(plan.purchaseCost,plan.checkoutCost);assert.ok(plan.meals.filter(m=>m.type==='breakfast').every(m=>m.name.includes('自制拿铁')&&!m.name.includes('大米')));if(plan.cost>100)assert.ok(plan.warnings.some(w=>w.includes('差')));}
 assert.ok(result.plans.some(plan=>plan.preferences.days<=5));assert.ok(result.plans.every(plan=>(plan.requestedPreferences??plan.preferences).lunchComposition==='double'));
 console.log('100元验收',result.plans.map(p=>({方案:p.label,天数:p.preferences.days,餐次:p.meals.length,食用:p.consumedCost,采购:p.purchaseCost,缺口:p.warnings})));
});
test('Tiny budgets never silently pretend over-budget complete meals are within budget',()=>{
 const result=generatePlanVariants(defaultProfile,prefs({budget:1}));assert.equal(result.plans.length,1);assert.equal(result.plans[0].isReference,true);assert.ok(result.plans[0].cost>1&&result.plans[0].warnings.some(w=>w.includes('差')));
});
test('Strict budget plans are saveable only within budget and reserve staples stay outside weekly cost',()=>{
 const result=generatePlanVariants(defaultProfile,prefs({budget:60,budgetMode:'strict'}),{}, {seed:12});
 for(const plan of result.plans.filter(p=>!p.isReference))assert.ok(plan.cost<=60);
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',carbs:['rice']}),{}, {seed:13}).plans[0],rice=plan.shopping.find(i=>i.foodId==='rice');
 assert.equal(rice?.budgetCategory,'reserve');assert.equal(plan.cost,plan.budgetCost);assert.equal(plan.checkoutCost,Math.round(((plan.budgetCost??0)+(plan.reserveCost??0))*100)/100);assert.ok((plan.checkoutCost??0)>=(plan.budgetCost??0));
});
test('Near-boundary package demand is reduced by at most ten percent instead of opening a wasteful extra pack',()=>{
 const makeMeal=(grams:number)=>({day:0,type:'lunch' as const,recipeId:'beef',name:'牛肉',emoji:'',ingredients:[{foodId:'beef',grams}],nutrition:{calories:0,protein:0,carbs:0,fat:0},fixedLabels:[],dishes:[{id:'beef',name:'牛肉',kind:'meat' as const,ingredients:[{foodId:'beef',grams}],instructions:[]}]});
 const near=[makeMeal(550)],changes=optimizePackedQuantities(near,prefs());const nearRow=shoppingFor(near,prefs(),{},undefined,changes)[0];assert.equal(nearRow.packCount,1);assert.equal(Math.round(nearRow.grams),500);assert.equal(nearRow.originalQuantity,550);assert.equal(nearRow.packageUtilization,1);assert.ok(nearRow.optimizationNote?.includes('避免多开'));
 const useful=[makeMeal(800)],usefulChanges=optimizePackedQuantities(useful,prefs());const usefulRow=shoppingFor(useful,prefs(),{},undefined,usefulChanges)[0];assert.equal(usefulRow.packCount,2);assert.equal(usefulRow.grams,800);assert.equal(usefulRow.packageUtilization,.8);
});
test('Western meals use western dishes first and only neutral Chinese vegetable fallbacks',()=>{
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',lunchStyle:'西式',dinnerStyle:'西式'}),{}, {seed:21}).plans[0],westernIds=new Set(westernDishes.map(d=>d.id));
 const neutral=new Set(['veg_002','veg_003','veg_004']);for(const meal of plan.meals.filter(m=>m.type!=='breakfast'))for(const dish of meal.dishes?.filter(d=>d.kind!=='staple')??[]){if(dish.kind==='meat')assert.ok(westernIds.has(dish.id),dish.name);else assert.ok(westernIds.has(dish.id)||neutral.has(dish.id),dish.name);}
 if(plan.meals.some(m=>m.dishes?.some(d=>neutral.has(d.id))))assert.ok(plan.adjustments?.some(a=>a.includes('清淡中式蔬菜')));
});
test('Prep mode is required and controls total weekly dish count',()=>{
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({prepMode:null})),/备餐|品质/);
 const convenience=generatePlanVariants(defaultProfile,prefs({prepMode:'convenience',budgetMode:'unlimited'})).plans[0];
 const quality=generatePlanVariants(defaultProfile,prefs({prepMode:'quality',budgetMode:'unlimited'})).plans[0];
 const unique=(plan:typeof convenience,kind:'meat'|'vegetable')=>new Set(plan.meals.flatMap(m=>m.dishes??[]).filter(d=>d.kind===kind).map(d=>d.id)).size;
 assert.ok(unique(convenience,'meat')>=1&&unique(convenience,'meat')<=2);assert.ok(unique(convenience,'vegetable')>=1&&unique(convenience,'vegetable')<=2);
 assert.ok(unique(quality,'meat')>=3&&unique(quality,'meat')<=4);assert.ok(unique(quality,'vegetable')>=2&&unique(quality,'vegetable')<=3);
 assert.ok(convenience.diversity.usedProteinIds.length<=2);assert.ok(quality.diversity.usedProteinIds.length<=2);
 assert.ok(!convenience.warnings.some(w=>w.includes('未排满')));assert.ok(!quality.warnings.some(w=>w.includes('未排满')));
});
test('Never feedback, ingredient exclusion and equipment limits survive all alternatives',()=>{
 const result=generatePlanVariants(defaultProfile,prefs({budget:50,excluded:'花生、牛肉',feedback:{pork_003:'never'},equipment:['炒锅','煮锅','电饭煲']}));for(const p of result.plans)for(const m of p.meals){assert.ok(!m.dishes?.some(d=>d.id==='pork_003'));for(const i of m.ingredients)assert.ok(!['beef','beef-brisket','peanut'].includes(i.foodId));assert.ok(!m.dishes?.some(d=>homeDishes.find(h=>h.id===d.id)?.equipment.includes('蒸锅')));}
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
 const legacyProfile={...defaultProfile} as Partial<typeof defaultProfile>;delete legacyProfile.calorieMode;const legacy={version:1,profile:legacyProfile,preferences:{...defaultPreferences,budget:123},prices:{pork:17},checked:[],plan:null};const map=new Map<string,string>([['meal-budget-planner:v1',JSON.stringify(legacy)]]);const storage={getItem:(key:string)=>map.get(key)??null};assert.equal(readLocal(null,storage).state.preferences.budget,123);assert.equal(readLocal(null,storage).state.profile.calorieMode,'recommended');assert.equal(readLocal('account-a',storage).state.preferences.budget,80);assert.notEqual(stateKey('account-a'),stateKey('account-b'));assert.equal(migrateState(legacy).version,3);assert.equal(emptyState().personalRecipes.length,0);
});
test('Dietary exclusions normalize aliases and reject unknown custom terms',()=>{
 const parsed=resolveExclusions('不吃西蓝花、牛肉、香菜');assert.deepEqual(parsed.unknown,[]);assert.ok(parsed.resolved.some(v=>v.foodIds.includes('broccoli')));assert.ok(parsed.resolved.some(v=>v.foodIds.includes('cilantro')));
 const plan=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',excluded:'不吃西蓝花'}),{}, {seed:11}).plans[0];assert.ok(plan.meals.every(m=>!m.ingredients.some(i=>i.foodId==='broccoli')));
 assert.throws(()=>generatePlanVariants(defaultProfile,prefs({excluded:'火星菜'}),{}, {seed:11}),/无法识别忌口/);
});
test('Seeded refresh keeps core ingredients while changing eligible arrangements',()=>{
 const first=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited'}),{}, {seed:10}).plans[0];
 const refreshed=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited'}),{}, {seed:99,lockedCoreIngredients:{proteins:first.coreProteinIds??[],vegetables:first.coreVegetableIds??[]}}).plans[0];
 assert.deepEqual(refreshed.coreProteinIds,first.coreProteinIds);assert.deepEqual(refreshed.coreVegetableIds,first.coreVegetableIds);assert.equal(refreshed.algorithmVersion,7);
});
test('Private recipe opt-in, feedback and interval midpoint are honored without changing other dishes',()=>{
 const own=recipe({id:'own-pork',name:'自己的肉片',servings:1,ingredients:[{foodId:'pork',min:100,max:120,unit:'g',state:'raw'},{foodId:'oil',min:3,max:5,unit:'g',state:'raw'}]});
 const base=prefs({days:2,budgetMode:'unlimited',lunchComposition:'single',meals:['lunch'],personalRecipes:[own],feedback:{'own-pork':'like'}});
 const disabled=generatePlanVariants(defaultProfile,base).plans[0];assert.ok(!disabled.meals.some(m=>m.dishes?.some(d=>d.id===own.id)));
 own.recommend=true;const enabled=generatePlanVariants(defaultProfile,base).plans[0];const dish=enabled.meals.flatMap(m=>m.dishes??[]).find(d=>d.id===own.id);assert.ok(dish);assert.equal(dish.ingredients.find(i=>i.foodId==='pork')?.grams,110);
 const blocked=generatePlanVariants(defaultProfile,{...base,feedback:{'own-pork':'never'}}).plans[0];assert.ok(!blocked.meals.some(m=>m.dishes?.some(d=>d.id===own.id)));
});
test('Incomplete private drafts do not crash the food registry; price overrides are used by calculator',()=>{
 assert.doesNotThrow(()=>plannerFoods(prefs({personalRecipes:[recipe({servings:0})]})));
 const c=calculateRecipe(recipe({servings:1}),{pork:10,oil:0});assert.ok(Math.abs(c.consumedCost!-3.3)<1e-8);
 assert.throws(()=>calculateRecipe(recipe(),{pork:-1}));
 assert.throws(()=>calculateRecipe(recipe({customFoods:[{id:'pork',name:'替代原料',brand:'',basis:'g',state:'raw'}]})));
});
test('Excluded staples and no freezer have explicit coverage gaps, never forbidden fallback meals',()=>{
 const p=generatePlanVariants(defaultProfile,prefs({budgetMode:'unlimited',excluded:'大米'})).plans[0];assert.ok(p.meals.every(m=>!m.ingredients.some(i=>i.foodId==='rice')));assert.ok(p.meals.filter(m=>m.type!=='breakfast').every(m=>m.dishes?.some(d=>d.kind==='staple')));
 const unfrozen=generatePlanVariants(defaultProfile,prefs({freezer:false,budgetMode:'unlimited'})).plans[0];assert.ok(unfrozen.warnings.some(w=>w.includes('无冷冻')));assert.ok(!unfrozen.meals.some(m=>m.day>=2&&m.type!=='breakfast'));
});
