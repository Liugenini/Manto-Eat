import { foodById } from '@/data/foods';
import { NUTRITION_CONFIG } from './nutrition-config';
import type { DailyActivity, Ingredient, MealStatuses, MealType, Nutrition, Profile, Targets } from './types';
export const zeroNutrition = (): Nutrition => ({calories:0,protein:0,carbs:0,fat:0});
export function addNutrition(a:Nutrition,b:Nutrition):Nutrition { return {calories:a.calories+b.calories,protein:a.protein+b.protein,carbs:a.carbs+b.carbs,fat:a.fat+b.fat}; }
export function scaleNutrition(a:Nutrition,n:number):Nutrition {return {calories:a.calories*n,protein:a.protein*n,carbs:a.carbs*n,fat:a.fat*n};}
export function calculateBMR(user:Profile):number {return 10*user.weight+6.25*user.height-5*user.age+(user.gender==='male'?5:-161);}
export function calculateActivityLevel(activity:DailyActivity,training:number):Profile['activity'] {if(activity==='physical')return 'high';if(activity==='mostly_sitting')return training>=3?'light':'sedentary';if(activity==='frequent_walking')return training>=3?'moderate':'light';return training>=3?'high':'moderate';}
export function calculateTDEE(user:Profile):number {const level=calculateActivityLevel(user.dailyActivity,user.training);return calculateBMR(user)*NUTRITION_CONFIG.activityFactors[level];}
export function calculateNutritionTargets(user:Profile):Targets {
 const bmr=calculateBMR(user),tdee=calculateTDEE(user),config=NUTRITION_CONFIG.goals[user.goal];
 const calculated=tdee*config.calorieMultiplier,recommendedCalories=user.goal==='fat_loss'?Math.max(calculated,NUTRITION_CONFIG.minimumCalories[user.gender]):calculated;
 const mode=user.calorieMode??'recommended',calories=mode==='bmr'?bmr:mode==='custom'&&Number.isFinite(user.customCalories)&&user.customCalories!>0?user.customCalories!:recommendedCalories;
 const protein=user.weight*config.proteinPerKg,fat=user.weight*config.fatPerKg;
 const macroBaseCalories=protein*4+fat*9,carbs=Math.max(0,(calories-macroBaseCalories)/4);
 return {bmr,tdee,recommendedCalories,calorieMode:mode,macroCaloriesExceeded:macroBaseCalories>calories,calories,protein,fat,carbs};
}
export const calorieModeNames={recommended:'系统推荐',bmr:'基础代谢目标',custom:'用户自定义'} as const;
export function calorieWarnings(user:Profile,targets=calculateNutritionTargets(user)):string[]{
 const warnings:string[]=[],minimum=NUTRITION_CONFIG.minimumCalories[user.gender];
 if(targets.calories<minimum)warnings.push(`当前目标低于${user.gender==='female'?'女性':'男性'}一般最低保护参考 ${minimum} kcal。`);
 if(targets.calories<targets.bmr)warnings.push('当前目标低于基础代谢参考，建议关注身体状态并谨慎评估。');
 if(targets.macroCaloriesExceeded)warnings.push('当前热量无法同时容纳按体重计算的蛋白质和脂肪目标，碳水暂按 0g 显示。');
 if(targets.calories>targets.tdee*1.2)warnings.push('当前目标明显高于日常消耗，可能超过一般增肌推荐范围。');
 return warnings;
}
export function calorieDisplayRange(calories:number){const reference=Math.round(calories/50)*50;return {reference,min:reference-50,max:reference+50};}
export const DEFAULT_MEAL_WEIGHTS:Record<MealType,number>={breakfast:.2,lunch:.5,dinner:.3};
export const COMPACT_BREAKFAST_WEIGHTS:Record<MealType,number>={breakfast:.15,lunch:.55,dinner:.3};
export function mealStatusDistribution(statuses:MealStatuses,baseWeights:Record<MealType,number>=DEFAULT_MEAL_WEIGHTS):{share:number;weights:Record<MealType,number>;eating:MealType[];planned:MealType[]} {
 const all=(['breakfast','lunch','dinner'] as const),eating=all.filter(type=>statuses[type]!=='skipped'),planned=all.filter(type=>statuses[type]==='planned');
 if(!eating.length)return {share:0,weights:{breakfast:0,lunch:0,dinner:0},eating,planned};
 const total=eating.reduce((sum,type)=>sum+baseWeights[type],0),weights:Record<MealType,number>={breakfast:0,lunch:0,dinner:0};
 for(const type of eating)weights[type]=baseWeights[type]/total;
 return {share:planned.reduce((sum,type)=>sum+weights[type],0),weights,eating,planned};
}
// 兼容旧规划器调用；新流程以 mealStatusDistribution 为准。
export function mealDistribution(meals:MealType[]):{share:number;weights:Partial<Record<MealType,number>>} {
 const statuses:MealStatuses={breakfast:'self_managed',lunch:'self_managed',dinner:'self_managed'};for(const meal of meals)statuses[meal]='planned';const result=mealStatusDistribution(statuses);return {share:result.share,weights:result.weights};
}
export function calculateMealNutritionTarget(target:Nutrition,meals:MealStatuses|MealType[],flexCalories=0,baseWeights:Record<MealType,number>=DEFAULT_MEAL_WEIGHTS):Nutrition {
 const planningCalories=target.calories-flexCalories;
 const planningCarbs=Math.max(0,(planningCalories-target.protein*4-target.fat*9)/4);
 const distribution=Array.isArray(meals)?mealDistribution(meals):mealStatusDistribution(meals,baseWeights);
 return scaleNutrition({...target,calories:planningCalories,carbs:planningCarbs},distribution.share);
}
export function ingredientNutrition(ingredients:Ingredient[]):Nutrition {return ingredients.reduce((sum,i)=>addNutrition(sum,scaleNutrition(requiredFood(i.foodId),i.grams/100)),zeroNutrition());}
export function calculateNutritionCoverage(actual:Nutrition,target:Nutrition):Nutrition {
 return {calories:target.calories?actual.calories/target.calories*100:0,protein:target.protein?actual.protein/target.protein*100:0,carbs:target.carbs?actual.carbs/target.carbs*100:0,fat:target.fat?actual.fat/target.fat*100:0};
}

export function nutritionMinimumCoverage(profile:Profile,statuses:MealStatuses):Nutrition {
 const planned=(['breakfast','lunch','dinner'] as const).filter(type=>statuses[type]==='planned'),hasMain=planned.some(type=>type!=='breakfast');
 if(!hasMain)return {calories:65,protein:40,carbs:45,fat:45};
 if(profile.goal==='fat_loss')return {calories:78,protein:60,carbs:55,fat:60};
 if(profile.goal==='muscle_gain')return {calories:70,protein:70,carbs:55,fat:60};
 return {calories:72,protein:75,carbs:55,fat:60};
}
export function assessNutritionCoverage(profile:Profile,statuses:MealStatuses,coverage:Nutrition){
 const minimum=nutritionMinimumCoverage(profile,statuses),labels:Record<keyof Nutrition,string>={calories:'热量',protein:'蛋白质',carbs:'碳水',fat:'脂肪'},issues:string[]=[];
 for(const key of Object.keys(minimum) as (keyof Nutrition)[])if(coverage[key]+.01<minimum[key])issues.push(`${labels[key]}覆盖 ${Math.round(coverage[key])}%，低于当前${profile.goal==='fat_loss'?'减脂':profile.goal==='muscle_gain'?'增肌':'维持'}模式保底 ${minimum[key]}%`);
 return {passed:issues.length===0,minimum,issues};
}

function requiredFood(id:string){const food=foodById[id];if(!food)throw new Error(`未收录食材：${id}`);return food;}
