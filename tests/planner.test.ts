import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foods,foodById } from '../src/data/foods';
import { recipes } from '../src/data/recipes';
import { defaultProfile,defaultPreferences } from '../src/lib/defaults';
import { calculateBMR,calculateTDEE,calculateNutritionTargets,calculateMealNutritionTarget,ingredientNutrition,calorieDisplayRange,mealStatusDistribution } from '../src/lib/nutrition';
import { generateWeeklyMealPlan,generateShoppingList,money,recalculatePlanPrices,isExcluded,excludedTokens,calculateMealBudget } from '../src/lib/planner';
import type { Preferences } from '../src/lib/types';
import { meatIds, portionRule } from '../src/lib/food-policy';
const prefs=(patch:Partial<Preferences>={})=>({...structuredClone(defaultPreferences),...patch});
test('Mifflin-St Jeor and macro targets match independently calculated values',()=>{
 assert.equal(calculateBMR(defaultProfile),1346.5);
 assert.ok(Math.abs(calculateTDEE(defaultProfile)-1817.775)<.00001);
 const t=calculateNutritionTargets(defaultProfile);
 assert.ok(Math.abs(t.calories-1454.22)<.00001);
 assert.equal(t.protein,113.4);assert.equal(t.fat,50.400000000000006);
 assert.ok(Math.abs(t.protein*4+t.carbs*4+t.fat*9-t.calories)<.00001);
 assert.ok(Math.abs(calculateMealNutritionTarget(t,['breakfast','lunch']).calories-t.calories*.7)<.00001);
 assert.equal(calculateMealNutritionTarget(t,['lunch']).protein,t.protein*.5);
});
test('meal statuses redistribute skipped meals and reserve self-managed meals',()=>{
 const all=mealStatusDistribution({breakfast:'planned',lunch:'planned',dinner:'planned'});assert.deepEqual(all.weights,{breakfast:.2,lunch:.5,dinner:.3});assert.equal(all.share,1);
 const cases=[
  [{breakfast:'planned',lunch:'planned',dinner:'skipped'},{breakfast:2/7,lunch:5/7,dinner:0}],
  [{breakfast:'skipped',lunch:'planned',dinner:'planned'},{breakfast:0,lunch:5/8,dinner:3/8}],
  [{breakfast:'planned',lunch:'skipped',dinner:'planned'},{breakfast:2/5,lunch:0,dinner:3/5}],
 ] as const;
 for(const [statuses,expected] of cases){const result=mealStatusDistribution(statuses);for(const type of ['breakfast','lunch','dinner'] as const)assert.ok(Math.abs(result.weights[type]-expected[type])<1e-12);assert.ok(Math.abs(Object.values(result.weights).reduce((s,n)=>s+n,0)-1)<1e-12);}
 const selfManaged=mealStatusDistribution({breakfast:'planned',lunch:'self_managed',dinner:'planned'});assert.equal(selfManaged.share,.5);assert.equal(selfManaged.weights.lunch,.5);
 const one=mealStatusDistribution({breakfast:'skipped',lunch:'planned',dinner:'skipped'});assert.equal(one.weights.lunch,1);assert.equal(calorieDisplayRange(1454.22).reference,1450);
 for(const type of ['breakfast','lunch','dinner'] as const){const statuses={breakfast:'skipped',lunch:'skipped',dinner:'skipped'} as const,result=mealStatusDistribution({...statuses,[type]:'planned'});assert.equal(result.weights[type],1);}
});
test('catalog is internally consistent and has sufficient foods and recipes',()=>{
 assert.ok(foods.length>=40);assert.ok(recipes.length>=20);
 assert.equal(new Set(foods.map(f=>f.id)).size,foods.length);
 assert.equal(new Set(recipes.map(r=>r.id)).size,recipes.length);
 for(const r of recipes)for(const i of r.ingredients){assert.ok(foodById[i.foodId]);assert.ok(i.grams>0);}
});
test('strict budgets, shopping quantities, and macro sums are consistent',()=>{
 for(const budget of [50,80,100,200]){
  const p=generateWeeklyMealPlan(defaultProfile,prefs({budget}));
  assert.ok(p.cost<=budget,`${budget} => ${p.cost}`);
  assert.equal(p.cost,money(p.shopping.reduce((s,i)=>s+i.cost,0)));
  assert.equal(p.meals.length,10);
  assert.deepEqual(p.shopping,generateShoppingList(p.meals));
  const total=p.meals.reduce((s,m)=>s+m.nutrition.protein,0)/5;
  assert.ok(Math.abs(total-p.dailyNutrition.protein)<.00001);
  for(const m of p.meals)assert.deepEqual(m.nutrition,ingredientNutrition(m.ingredients));
  const lunches=p.meals.filter(m=>m.type==='lunch');
  assert.notEqual(lunches[0].recipeId,lunches[1].recipeId);
  assert.ok(new Set(lunches.map(m=>m.recipeId)).size>=3);
 }
});
test('exclusions include aliases and all recipe seasonings',()=>{
 const excluded='鸡肉、牛奶、黑椒、蒜';
 const p=generateWeeklyMealPlan(defaultProfile,prefs({excluded,budget:100}));
 for(const i of p.shopping)assert.equal(isExcluded(foodById[i.foodId],excludedTokens(excluded)),false,foodById[i.foodId].name);
 assert.ok(!p.shopping.some(i=>i.foodId==='milk'));
});
test('fixed foods reserve cost, keep exact quantities, and contribute nutrition',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs({fixedFoods:[{id:'latte',label:'拿铁',frequency:'daily',ingredients:[{foodId:'coffee',grams:2},{foodId:'milk',grams:250}]}]}));
 assert.ok(p.fixedCost>0);assert.ok(p.cost<=80);
 assert.equal(p.shopping.find(i=>i.foodId==='coffee')?.fixedGrams,10);
 assert.equal(p.shopping.find(i=>i.foodId==='milk')?.fixedGrams,1250);
 for(const m of p.meals.filter(m=>m.type==='breakfast'))assert.equal(m.ingredients.find(i=>i.foodId==='milk')?.grams,250);
 assert.throws(()=>generateWeeklyMealPlan(defaultProfile,prefs({excluded:'奶',fixedFoods:p.preferences.fixedFoods})),/冲突/);
 const low=generateWeeklyMealPlan(defaultProfile,prefs({budget:1,fixedFoods:p.preferences.fixedFoods}));
 assert.ok(low.cost<=1);assert.ok(low.warnings.some(w=>w.includes('必选食物')&&w.includes('未纳入')));
});
test('once-only fixed foods occur once even in a three-meal plan',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:200,meals:['breakfast','lunch','dinner'],fixedFoods:[{id:'apple',label:'苹果',frequency:'once',ingredients:[{foodId:'apple',grams:150}]}]}));
 assert.equal(p.meals.filter(m=>m.fixedLabels.length).length,1);
 assert.equal(p.shopping.find(i=>i.foodId==='apple')?.fixedGrams,150);
 assert.equal(p.coverageShare,1);
});
test('price edits preserve portions, recalculate totals, and warn on overflow',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs());
 const i=p.shopping.find(x=>foodById[x.foodId].category==='protein')!;
 const updated=recalculatePlanPrices(p,{[i.foodId]:500});
 assert.deepEqual(updated.meals,p.meals);
 assert.ok(updated.cost>p.cost);assert.ok(updated.cost>80);
 assert.ok(updated.warnings.some(w=>w.includes('超出')));
 const free=recalculatePlanPrices(p,{[i.foodId]:0});assert.ok(free.cost<p.cost);
 const regenerated=generateWeeklyMealPlan(defaultProfile,prefs(),{[i.foodId]:500});assert.ok(regenerated.cost<=80);
});
test('meal selection controls coverage and meal count',()=>{
 for(const meals of [['breakfast'],['lunch'],['dinner'],['breakfast','dinner'],['lunch','dinner'],['breakfast','lunch','dinner']] as Preferences['meals'][]){
  const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:200,meals}));
  assert.equal(p.meals.length,meals.length*5);assert.ok(p.meals.every(m=>meals.includes(m.type)));
  assert.equal(p.coverageShare===1,meals.length===3);
 }
});
test('balanced mode respects 5% ceiling and nutrition mode never raises budget silently',()=>{
 assert.ok(generateWeeklyMealPlan(defaultProfile,prefs({budget:50,budgetMode:'balanced'})).cost<=52.5);
 assert.ok(generateWeeklyMealPlan(defaultProfile,prefs({budget:50,budgetMode:'nutrition'})).cost<=50);
});
test('low budgets return a plan with tips while invalid values still require correction',()=>{
 const low=generateWeeklyMealPlan(defaultProfile,prefs({budget:1}));assert.ok(low.cost<=1);assert.ok(low.warnings.some(w=>w.includes('温馨提示')));
 assert.throws(()=>generateWeeklyMealPlan(defaultProfile,prefs({meals:[]})),/至少/);
 assert.throws(()=>generateWeeklyMealPlan({...defaultProfile,weight:NaN},prefs()),/体重/);
 assert.throws(()=>generateWeeklyMealPlan(defaultProfile,prefs({days:3.5})),/整数/);
 assert.throws(()=>generateWeeklyMealPlan(defaultProfile,prefs(),{milk:-1}),/价格/);
});

test('lunch has actual separate meat, vegetable and staple dishes in the requested rotation',()=>{
 for(const composition of ['single','double','alternate'] as const){
  const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:180,lunchComposition:composition,proteins:['chicken-breast','pork','beef','basa']}));
  assert.deepEqual(p.adjustments,[]);
  const lunchSides=p.meals.filter(m=>m.type==='lunch').flatMap(m=>m.dishes!.filter(d=>d.kind==='vegetable').map(d=>d.id));
  assert.ok(new Set(lunchSides).size>=3,`${composition}: vegetable sides rotate across the week (${lunchSides.join(',')})`);
  assert.ok(Math.max(...lunchSides.map(id=>lunchSides.filter(other=>other===id).length))<=3,'one side does not fill the week');
  for(const meal of p.meals.filter(m=>m.type==='lunch')){
   const expected=composition==='double'?2:composition==='single'?1:meal.day%2===0?1:2;
   assert.equal(meal.dishes?.filter(d=>d.kind==='meat').length,expected);
   assert.equal(meal.dishes?.filter(d=>d.kind==='vegetable').length,1);
   assert.equal(meal.dishes?.filter(d=>d.kind==='staple').length,1);
   if(expected===2){const ids=meal.dishes!.filter(d=>d.kind==='meat').map(d=>d.ingredients.find(i=>meatIds.has(i.foodId))!.foodId);assert.notEqual(ids[0],ids[1]);}
   for(const i of meal.ingredients){const sum=meal.dishes!.flatMap(d=>d.ingredients).filter(x=>x.foodId===i.foodId).reduce((s,x)=>s+x.grams,0);assert.ok(Math.abs(sum-i.grams)<1e-8,`${i.foodId} split`);}
  }
 }
});

test('shared procurement is counted once and breakfast leaves most budget to lunch',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:150,proteins:['chicken-breast','pork','beef','basa']}));
 const b=p.mealBudget!;
 assert.equal(money(b.breakfast+b.lunch+b.dinner),p.cost);
 assert.ok(b.lunch>=p.cost*.75);
 assert.ok(b.breakfast<=p.preferences.budget*.2);
 assert.deepEqual(b,calculateMealBudget(p.meals,p.shopping,p.preferences));
 const updated=recalculatePlanPrices(p,{rice:15});
 assert.equal(money(updated.mealBudget!.breakfast+updated.mealBudget!.lunch+updated.mealBudget!.dinner),updated.cost);
});

test('selected pork and beef enter affordable menus as budget increases',()=>{
 const selection=['chicken-breast','pork','beef','basa'];
 const low=generateWeeklyMealPlan(defaultProfile,prefs({budget:80,proteins:selection}));
 const higher=generateWeeklyMealPlan(defaultProfile,prefs({budget:150,proteins:selection}));
 assert.ok(low.diversity.usedProteinIds.includes('pork'));
 for(const id of selection)assert.ok(higher.diversity.usedProteinIds.includes(id),id);
 assert.ok(higher.cost<=150);assert.ok(higher.mealBudget!.lunch>low.mealBudget!.lunch);
});

test('every positive low budget returns an affordable result with honest coverage',()=>{
 for(const budget of [1,5,10,20,30,40]){
  const p=generateWeeklyMealPlan(defaultProfile,prefs({budget,proteins:['pork','beef','basa']}));
  assert.ok(p.cost<=budget);assert.ok(p.warnings.some(w=>w.includes('温馨提示')));
  assert.equal(p.cost,money(p.shopping.reduce((s,i)=>s+i.cost,0)));
  assert.equal(p.requestedPreferences?.days,5);
  if(p.meals.length<10)assert.ok(p.warnings.some(w=>w.includes('未完成')||w.includes('尚未纳入')));
 }
});

test('unlimited mode ignores the monetary limit while keeping energy and dietary constraints',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:1,budgetMode:'unlimited',proteins:['chicken-breast','pork','beef','basa'],excluded:'虾',flexCalories:300}));
 assert.ok(p.cost>1);assert.deepEqual(p.adjustments,[]);assert.ok(p.diversity.usedProteinIds.includes('beef'));
 assert.ok(!p.warnings.some(w=>w.includes('超出原预算')));
 for(let day=0;day<p.preferences.days;day++)assert.ok(p.meals.filter(m=>m.day===day).reduce((s,m)=>s+m.nutrition.calories,0)<=p.mealTarget.calories);
 assert.ok(!p.shopping.some(i=>i.foodId==='shrimp'));
});

test('fixed latte is named in every breakfast and ready oat drinks are one product',()=>{
 for(const id of ['latte-ready','oat-latte'] as const){
  const label=id==='latte-ready'?'拿铁 1 杯':'燕麦拿铁 1 杯';
  const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:180,fixedFoods:[{id,label,frequency:'daily',ingredients:[{foodId:id,grams:250}]}]}));
  for(const m of p.meals.filter(m=>m.type==='breakfast')){
   assert.ok(m.name.includes(label));assert.equal(m.ingredients.find(i=>i.foodId===id)?.grams,250);
   assert.ok(!m.ingredients.some(i=>['coffee','milk','oat-milk'].includes(i.foodId)));
  }
  const item=p.shopping.find(i=>i.foodId===id)!;
  assert.equal(item.packCount,5);assert.equal(item.purchasedGrams,1250);assert.equal(item.leftoverGrams,0);
  for(const r of p.recipes.filter(r=>r.mealType==='breakfast'))assert.ok(r.name.includes(label));
 }
 const drink=generateShoppingList([{ingredients:[{foodId:'oat-milk',grams:250}]}] as Parameters<typeof generateShoppingList>[0]);
 assert.equal(drink.length,1);assert.equal(drink[0].foodId,'oat-milk');assert.equal(drink[0].purchasedGrams,1000);
 const homemade=generateWeeklyMealPlan(defaultProfile,prefs({budget:180,breakfastStyle:'正常早餐',fixedFoods:[{id:'home-latte',label:'拿铁 1 杯',frequency:'daily',ingredients:[{foodId:'coffee',grams:2},{foodId:'milk',grams:250}]}]}));
 for(const m of homemade.meals.filter(m=>m.type==='breakfast'))assert.ok(m.name.startsWith('拿铁 1 杯'));
});
test('chosen cuisine is used for each main meal and SKU count stays bounded',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:200,meals:['lunch','dinner'],lunchStyle:'面食',dinnerStyle:'西式',variety:3}));
 for(const m of p.meals){const r=p.recipes.find(r=>r.id===m.recipeId)!;assert.ok(r.cuisine.includes(m.type==='lunch'?'面食':'西式'));}
 assert.ok(p.shopping.length<=18);
 const low=generateWeeklyMealPlan(defaultProfile,prefs({budget:50}));assert.ok(low.shopping.length<=14);
});
test('a generous budget does not force unnecessarily large meals',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:200}));
 assert.ok(p.dailyNutrition.calories<=p.mealTarget.calories*1.1);
 assert.ok(p.cost<200);
});

test('flex calories are reserved before meal allocation without reducing protein targets',()=>{
 const t=calculateNutritionTargets(defaultProfile);
 for(const flex of [200,250,300]){
  const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:150,flexCalories:flex,meals:['breakfast','lunch','dinner']}));
  assert.equal(p.mealTarget.calories,t.calories-flex);
  assert.equal(p.mealTarget.protein,t.protein);
  assert.equal(p.mealTarget.fat,t.fat);
  assert.ok(Math.abs(p.mealTarget.protein*4+p.mealTarget.carbs*4+p.mealTarget.fat*9-p.mealTarget.calories)<.00001);
  assert.ok(p.dailyNutrition.calories<=t.calories-flex);
  for(let day=0;day<p.preferences.days;day++)assert.ok(p.meals.filter(m=>m.day===day).reduce((s,m)=>s+m.nutrition.calories,0)<=t.calories-flex);
 }
 const partial=generateWeeklyMealPlan(defaultProfile,prefs({budget:150,flexCalories:250}));
 assert.equal(partial.mealTarget.calories,(t.calories-250)*.7);
 assert.equal(partial.mealTarget.protein,t.protein*.7);
});

test('animal priority rotates selected proteins and avoids dominant sources at feasible budgets',()=>{
 for(const budget of [80,150]){
  const p=generateWeeklyMealPlan(defaultProfile,prefs({budget}));
  const mains=p.meals.filter(m=>m.type!=='breakfast');
  assert.ok(p.diversity.meatShare>=65);
  assert.ok(mains.filter(m=>m.ingredients.some(i=>meatIds.has(i.foodId))).length>=mains.length*.8);
  assert.ok(p.diversity.usedProteinIds.filter(id=>meatIds.has(id)).length>=3);
  assert.ok(p.diversity.dominantSourceShare<=50);
  for(const m of p.meals)for(const i of m.ingredients){const rule=portionRule(i.foodId);assert.ok(i.grams>=rule.min&&i.grams<=rule.max,`${i.foodId}: ${i.grams}`);assert.ok(Math.abs(i.grams/rule.step-Math.round(i.grams/rule.step))<.00001);}
  for(const i of p.shopping.filter(i=>meatIds.has(i.foodId)))assert.equal(i.packCount,1);
 }
 const spicy=generateWeeklyMealPlan(defaultProfile,prefs({budget:150,flavors:['酸辣','辣','咖喱'],proteins:['pork','basa','shrimp','chicken-breast','tofu','egg']}));
 assert.ok(spicy.diversity.usedProteinIds.filter(id=>meatIds.has(id)).length>=3);
 assert.ok(spicy.recipes.some(r=>r.flavors.includes('酸辣')&&r.ingredients.some(i=>meatIds.has(i.foodId))));
});

test('purchase totals round whole packs, retain leftovers and charge pantry usage only',()=>{
 const list=generateShoppingList([{ingredients:[{foodId:'chicken-breast',grams:600},{foodId:'egg',grams:550},{foodId:'oil',grams:10}]}] as Parameters<typeof generateShoppingList>[0]);
 const chicken=list.find(i=>i.foodId==='chicken-breast')!,egg=list.find(i=>i.foodId==='egg')!,oil=list.find(i=>i.foodId==='oil')!;
 assert.equal(chicken.packCount,2);assert.equal(chicken.purchasedGrams,1000);assert.equal(chicken.leftoverGrams,400);assert.equal(chicken.cost,24);
 assert.equal(egg.packCount,2);assert.equal(egg.purchasedGrams,1000);assert.equal(egg.cost,16);
 assert.equal(oil.purchaseMode,'pantry');assert.equal(oil.packCount,0);assert.equal(oil.leftoverGrams,0);assert.equal(oil.cost,oil.consumedCost);
 const fullBottle=generateShoppingList([{ingredients:[{foodId:'oil',grams:10}]}] as Parameters<typeof generateShoppingList>[0],{},[],{pantryStaples:false});
 assert.equal(fullBottle[0].packCount,1);assert.ok(fullBottle[0].cost>oil.cost);
});

test('custom supermarket specs preserve menu, update total and are used by regeneration',()=>{
 const p=generateWeeklyMealPlan(defaultProfile,prefs({budget:150}));
 const spec={mode:'pack' as const,grams:400,label:'盒（400g）'};
 const custom=prefs({budget:150,packageSizes:{'chicken-breast':spec}});
 const prices={'chicken-breast':10/400*foodById['chicken-breast'].unitGrams};
 const revised=recalculatePlanPrices({...p,preferences:custom},prices);
 assert.deepEqual(revised.meals,p.meals);
 const item=revised.shopping.find(i=>i.foodId==='chicken-breast')!;
 assert.equal(item.purchaseGrams,400);assert.equal(item.purchasePrice,10);assert.equal(item.cost,item.packCount*10);
 assert.equal(item.leftoverGrams,item.packCount*400-item.grams);
 const regenerated=generateWeeklyMealPlan(defaultProfile,custom,prices);
 assert.ok(regenerated.cost<=150);
 assert.equal(regenerated.preferences.packageSizes?.['chicken-breast'].grams,400);
 const weighted=generateShoppingList([{ingredients:[{foodId:'pork',grams:113}]}] as Parameters<typeof generateShoppingList>[0],{},[],{packageSizes:{pork:{mode:'weight',grams:500,label:'每500g'}}})[0];
 assert.equal(weighted.purchasedGrams,125);assert.equal(weighted.leftoverGrams,12);assert.equal(weighted.cost,4);
});
