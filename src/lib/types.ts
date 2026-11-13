export type Goal = 'fat_loss' | 'maintenance' | 'muscle_gain';
export type MealType = 'breakfast' | 'lunch' | 'dinner';
export type MealStatus = 'planned' | 'self_managed' | 'skipped';
export type MealStatuses = Record<MealType, MealStatus>;
export type DailyActivity = 'mostly_sitting' | 'frequent_walking' | 'standing_walking' | 'physical';
export type CalorieMode = 'recommended' | 'bmr' | 'custom';
export type BudgetMode = 'strict' | 'balanced' | 'nutrition' | 'unlimited';
export type PrepMode = 'convenience' | 'quality';
export type RecipeVariety = 1 | 2 | 3 | 5 | 7;
export interface PurchaseSpec { mode: 'pack' | 'weight'; grams: number; label: string }
export type Category = 'protein' | 'carb' | 'vegetable' | 'fruit' | 'drink' | 'other';
export interface Nutrition { calories: number; protein: number; carbs: number; fat: number }
export interface Food extends Nutrition { nutritionBasis?:"g"|"ml"; animalProtein?:boolean;
  id: string; name: string; category: Category; unit: string; unitGrams: number;
  referencePrice: number; minPrice: number; maxPrice: number; defaultPortion: number; aliases: string[];
}
export interface Ingredient { foodId: string; grams: number }
export type DishKind = 'meat' | 'egg' | 'soy' | 'vegetable' | 'staple';
export interface Dish { id: string; name: string; kind: DishKind; ingredients: Ingredient[]; instructions: string[] }
export interface ServingItem { id:string; label:string; foodIds:string[] }
export interface Recipe { equipment?: string[]; storage?: string; freezerFriendly?: boolean; id: string; name: string; mealType: 'breakfast' | 'main'; cuisine: string[]; flavors: string[]; ingredients: Ingredient[]; instructions: string[]; cookTime: number; emoji: string; dishes?: Dish[]; forMeals?: MealType[]; servingItems?: ServingItem[] }
export interface FixedFood { id: string; label: string; ingredients: Ingredient[]; frequency: 'daily' | 'once'; days?: number[] }
export interface DietaryExclusion { label: string; foodIds: string[] }
export interface Profile { gender: 'female' | 'male'; age: number; height: number; weight: number; dailyActivity: DailyActivity; activity: 'sedentary' | 'light' | 'moderate' | 'high'; training: number; goal: Goal; calorieMode: CalorieMode; customCalories?: number; energySource?: 'activity' | 'exercise' | 'manual'; baselineActivity?: 'sedentary' | 'light' | 'moderate'; exerciseCalories?: number; totalExpenditure?: number; adjustmentPercent?: number }
export interface Preferences { budget: number; budgetMode: BudgetMode; days: number; meals: MealType[]; mealStatuses: MealStatuses; snackEnabled: boolean; variety: RecipeVariety; breakfastStyle: string; breakfastFoods: string[]; breakfastDislikes?: string[]; milkPreference?: 'whole' | 'lowFat'; lunchStyle: string; dinnerStyle: string; proteins: string[]; carbs: string[]; flavors: string[]; excluded: string; exclusions?: DietaryExclusion[]; fixedFoods: FixedFood[]; prepMode?: PrepMode | null; priorityProteins?: string[]; animalProteinPriority?: boolean; pantryStaples?: boolean; packageSizes?: Record<string, PurchaseSpec>; flexCalories?: number; budgetBasis?: 'consumption' | 'purchase'; inventory?: Record<string,number>; feedback?: Record<string,'like'|'dislike'|'never'>; repeatLimit?: number; dinnerComposition?: 'single' | 'double'; equipment?: string[]; prepMinutes?: number; freezer?: boolean; personalRecipes?: PersonalRecipe[]; lunchComposition?: 'single' | 'double' | 'alternate' }
export type PriceMap = Record<string, number>;
export interface Targets extends Nutrition { bmr: number; tdee: number; recommendedCalories: number; calorieMode: CalorieMode; macroCaloriesExceeded: boolean }
export interface MealCalorieItem { id:string; label:string; kind:'breakfast'|DishKind|'fixed'; calories:number; portionLabel?:string }
export interface Meal { day: number; type: MealType; recipeId: string; name: string; emoji: string; ingredients: Ingredient[]; nutrition: Nutrition; fixedLabels: string[]; fixedFoodIds?:string[]; fixedIngredients?: Ingredient[]; dishes?: Dish[]; calorieItems?: MealCalorieItem[]; unavailableReason?:string }
export interface ShoppingItem { foodId: string; grams: number; price: number; cost: number; fixedGrams: number; purchaseMode: 'pack' | 'weight' | 'pantry'; purchaseGrams: number; purchaseLabel: string; purchasePrice: number; packCount: number; purchasedGrams: number; leftoverGrams: number; consumedCost: number; inventoryUsed?: number; purchaseCost?: number; budgetCategory?: 'weekly' | 'reserve' | 'pantry'; originalQuantity?: number; optimizedQuantity?: number; packageUtilization?: number; optimizationNote?: string }
export interface ProteinDiversity { meatShare: number; usedProteinIds: string[]; unusedPreferredIds: string[]; dominantSourceShare: number }
export interface MealBudget { breakfast: number; lunch: number; dinner: number; fixedBreakfast: number; breakfastLimit: number }
export type PlanNoticeCategory = 'plan' | 'nutrition' | 'budget' | 'safety';
export type PlanNoticeSeverity = 'info' | 'warning' | 'critical';
export interface PlanNotice { id:string; category:PlanNoticeCategory; severity:PlanNoticeSeverity; message:string }
export interface CandidateRejection { seed:number; proteinIds:string[]; portionFactor:number; reasons:string[]; budgetCost:number; checkoutCost:number; nutritionCoverage:Nutrition }
export type SearchStatus = 'feasible' | 'fixed_cost_conflict' | 'constraint_conflict' | 'search_exhausted' | 'proven_infeasible' | 'calculation_error';
export interface OptimizationScoreBreakdown { total:number; cost:number; nutrition:number; preference:number; efficiency:number; prepAndVariety:number }
export interface GenerationAudit { budget:number|null; fixedPurchaseCost:number; availableBudget:number|null; rawCandidateCount:number; completeCandidateCount:number; nutritionFeasibleCandidateCount?:number; feasibleCandidateCount:number; bestKnownCost?:number|null; provenMinimumCost?:number|null; searchStatus?:SearchStatus; searchTerminationReason?:string; fallbackPreserved?:boolean; selectedReason?:string[]; scoreBreakdown?:OptimizationScoreBreakdown; rejectedCandidates:CandidateRejection[]; purchases:Array<{foodId:string;requiredGrams:number;inventoryUsed:number;purchasedGrams:number;packCount:number;purchaseCost:number;budgetCategory:'weekly'|'reserve'|'pantry'}>; nutritionCheck:{passed:boolean;coverage:Nutrition;warnings:string[];minimumCoverage?:Partial<Nutrition>}; finalBudgetCheck:{passed:boolean;budgetCost:number;checkoutCost:number;budget:number|null} }
export interface PlanCostComparison { beforeBudgetCost:number; afterBudgetCost:number; difference:number; changedMeals:string[]; nutritionDelta:Nutrition }
export interface Plan { id: string; profile: Profile; preferences: Preferences; targets: Targets; mealTarget: Nutrition; coverageShare: number; mealWeights?:Record<MealType,number>; meals: Meal[]; recipes: Recipe[]; shopping: ShoppingItem[]; cost: number; fixedCost: number; dailyNutrition: Nutrition; coverage: Nutrition; warnings: string[]; createdAt: string; algorithmVersion?: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15; generationSeed?: number; coreProteinIds?: string[]; coreVegetableIds?: string[]; weekStart?: string; consumedCost?: number; purchaseCost?: number; budgetCost?: number; reserveCost?: number; checkoutCost?: number; isReference?: boolean; isOutdated?: boolean; label?: string; prepTime?: number; diversity: ProteinDiversity; mealBudget?: MealBudget; adjustments?: string[]; notices?: PlanNotice[]; requestedPreferences?: Preferences; calorieCapExceededByFixed?: boolean; generationAudit?:GenerationAudit; lockedMealKeys?:string[]; costComparison?:PlanCostComparison }
export interface StoredState { version: 1; profile: Profile; preferences: Preferences; prices: PriceMap; plan: Plan | null; checked: string[] }

export interface CustomFood { category?:Category; animalProtein?:boolean; id:string; name:string; brand:string; basis:"g"|"ml"; state:"raw"|"cooked"; nutrition?:Nutrition; price?:number; packageQuantity?:number; density?:number; countWeight?:number }
export interface RecipeInput { foodId:string; min:number; max:number; unit:"g"|"ml"|"count"; state:"raw"|"cooked"; countWeight?:number }
export interface PersonalRecipe { id:string; name:string; servings:number; ingredients:RecipeInput[]; customFoods:CustomFood[]; instructions:string[]; cookTime:number; equipment:string[]; storage:string; freezerFriendly:boolean; recommend:boolean; kind:"meat"|"vegetable"|"complete"; cuisine:string; updatedAt:string }
export interface Calculation { complete:boolean; issues:string[]; total:{min:Nutrition;max:Nutrition}; perServing:{min:Nutrition;max:Nutrition}; standard:Ingredient[]; foods:Food[]; consumedCost:number|null }
export interface UserState { version:4; profile:Profile; preferences:Preferences; savedProfile:Profile|null; savedPreferences:Preferences|null; prices:PriceMap; plan:Plan|null; checked:string[]; personalRecipes:PersonalRecipe[]; revision:number; profileSavedAt:string|null }
export interface Submission { id:string; author_id:string; recipe:PersonalRecipe; status:"pending"|"published"|"returned"|"rejected"; reason:string; created_at:string }
