import { defaultPreferences, defaultProfile } from './defaults';
import { reserveIds } from './food-policy';
import { calculateActivityLevel } from './nutrition';
import type { Goal, MealStatuses, UserState } from './types';
export const stateKey=(owner:string|null)=>`meal-budget-planner:v2:${owner??'guest'}`;
export const emptyState=():UserState=>({version:3,profile:structuredClone(defaultProfile),preferences:structuredClone(defaultPreferences),savedProfile:null,savedPreferences:null,prices:{},plan:null,checked:[],personalRecipes:[],revision:0,profileSavedAt:null});
export function migrateState(value:unknown):UserState{
 const v=value as Partial<UserState>;if(!v||typeof v!=='object'||![1,2,3].includes(v.version as number))throw Error('记录版本无法识别');
 const legacySaved=(v.preferences?.prepMode||v.plan)?(v.plan?.createdAt??new Date().toISOString()):null;
 const legacyProfile=v.profile as (Partial<UserState['profile']>&{goal?:string})|undefined,legacyPrefs=v.preferences as (Partial<UserState['preferences']>&{meals?:string[];flexCalories?:number})|undefined;
 const goalMap:Record<string,Goal>={lose:'fat_loss',recomp:'fat_loss',maintain:'maintenance',gain:'muscle_gain',fat_loss:'fat_loss',maintenance:'maintenance',muscle_gain:'muscle_gain'};
 const dailyActivity=legacyProfile?.dailyActivity??({sedentary:'mostly_sitting',light:'frequent_walking',moderate:'standing_walking',high:'physical'} as const)[legacyProfile?.activity??'light'];
 const migratedProfile={...defaultProfile,...legacyProfile,goal:goalMap[legacyProfile?.goal??'']??defaultProfile.goal,dailyActivity,calorieMode:legacyProfile?.calorieMode??'recommended' as const};migratedProfile.activity=calculateActivityLevel(migratedProfile.dailyActivity,migratedProfile.training);
 const legacyMeals=(legacyPrefs?.meals??defaultPreferences.meals).filter((m):m is keyof MealStatuses=>['breakfast','lunch','dinner'].includes(m));
 const mealStatuses:MealStatuses=legacyPrefs?.mealStatuses??{breakfast:legacyMeals.includes('breakfast')?'planned':'self_managed',lunch:legacyMeals.includes('lunch')?'planned':'self_managed',dinner:legacyMeals.includes('dinner')?'planned':'self_managed'};
 const migratedPreferences={...defaultPreferences,...legacyPrefs,mealStatuses,snackEnabled:legacyPrefs?.snackEnabled??legacyPrefs?.flexCalories!==undefined,meals:(['breakfast','lunch','dinner'] as const).filter(m=>mealStatuses[m]==='planned')};
 const savedLegacyProfile=v.savedProfile as (Partial<UserState['profile']>&{goal?:string})|undefined,savedDailyActivity=savedLegacyProfile?.dailyActivity??({sedentary:'mostly_sitting',light:'frequent_walking',moderate:'standing_walking',high:'physical'} as const)[savedLegacyProfile?.activity??'light'];
 const savedProfile=savedLegacyProfile?{...defaultProfile,...savedLegacyProfile,goal:goalMap[savedLegacyProfile.goal??'']??defaultProfile.goal,dailyActivity:savedDailyActivity,calorieMode:savedLegacyProfile.calorieMode??'recommended' as const}:legacySaved?structuredClone(migratedProfile):null;if(savedProfile)savedProfile.activity=calculateActivityLevel(savedProfile.dailyActivity,savedProfile.training);
 const savedLegacyPrefs=v.savedPreferences as (Partial<UserState['preferences']>&{meals?:string[];flexCalories?:number})|undefined,savedMeals=(savedLegacyPrefs?.meals??defaultPreferences.meals).filter((m):m is keyof MealStatuses=>['breakfast','lunch','dinner'].includes(m)),savedStatuses:MealStatuses=savedLegacyPrefs?.mealStatuses??{breakfast:savedMeals.includes('breakfast')?'planned':'self_managed',lunch:savedMeals.includes('lunch')?'planned':'self_managed',dinner:savedMeals.includes('dinner')?'planned':'self_managed'};
 const savedPreferences=savedLegacyPrefs?{...defaultPreferences,...savedLegacyPrefs,mealStatuses:savedStatuses,snackEnabled:savedLegacyPrefs.snackEnabled??savedLegacyPrefs.flexCalories!==undefined,meals:(['breakfast','lunch','dinner'] as const).filter(m=>savedStatuses[m]==='planned')}:legacySaved?structuredClone(migratedPreferences):null;
 const result={...emptyState(),...v,version:3 as const,profile:migratedProfile,preferences:migratedPreferences,savedProfile,savedPreferences,personalRecipes:Array.isArray(v.personalRecipes)?v.personalRecipes:[],revision:Number.isInteger(v.revision)?v.revision!:0,profileSavedAt:v.profileSavedAt??legacySaved};
 result.preferences.budgetBasis='purchase';
 result.preferences.budgetMode=result.preferences.budgetMode==='unlimited'?'unlimited':'strict';
 if(result.savedPreferences)result.savedPreferences={...result.savedPreferences,budgetBasis:'purchase',budgetMode:result.savedPreferences.budgetMode==='unlimited'?'unlimited':'strict'};
 result.preferences.priorityProteins=(result.preferences.priorityProteins??[]).filter(id=>result.preferences.proteins.includes(id));
 if(result.plan?.algorithmVersion!==7)result.plan=null;
 else if(result.plan){for(const item of result.plan.shopping)item.budgetCategory=item.purchaseMode==='pantry'?'pantry':reserveIds.has(item.foodId)?'reserve':'weekly';const budgetCost=Math.round(result.plan.shopping.filter(i=>i.budgetCategory==='weekly').reduce((s,i)=>s+i.cost,0)*100)/100,reserveCost=Math.round(result.plan.shopping.filter(i=>i.budgetCategory==='reserve').reduce((s,i)=>s+i.cost,0)*100)/100;result.plan={...result.plan,cost:budgetCost,budgetCost,reserveCost,checkoutCost:Math.round((budgetCost+reserveCost)*100)/100,purchaseCost:Math.round((budgetCost+reserveCost)*100)/100};}
 delete result.preferences.personalRecipes;
 return result;
}
export interface LocalRecord{state:UserState;baseRevision:number;pending:boolean}
export function readLocal(owner:string|null,storage:Pick<Storage,'getItem'>):LocalRecord{
 const raw=storage.getItem(stateKey(owner));if(raw){const record=JSON.parse(raw);return {state:migrateState(record.state),baseRevision:record.baseRevision??0,pending:!!record.pending};}
 if(!owner){const legacy=storage.getItem('meal-budget-planner:v1');if(legacy)return {state:migrateState(JSON.parse(legacy)),baseRevision:0,pending:false};}
 return {state:emptyState(),baseRevision:0,pending:false};
}
