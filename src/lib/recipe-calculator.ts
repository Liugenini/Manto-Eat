import { foodById } from '@/data/foods';
import { addNutrition, scaleNutrition, zeroNutrition } from './nutrition';
import type { Calculation, CustomFood, Food, PersonalRecipe, PriceMap } from './types';

export function customAsFood(c:CustomFood):Food | null {
 if(!c.nutrition || ['calories','protein','carbs','fat'].some(k=>!Number.isFinite(c.nutrition![k as keyof typeof c.nutrition])||c.nutrition![k as keyof typeof c.nutrition]<0)||!['g','ml'].includes(c.basis)||!['raw','cooked'].includes(c.state))return null;
 return {id:c.id,name:c.name,category:c.category??'other',nutritionBasis:c.basis,animalProtein:c.animalProtein,unit:c.basis,unitGrams:c.packageQuantity??100,referencePrice:c.price??0,minPrice:0,maxPrice:10000,defaultPortion:100,aliases:[],...c.nutrition};
}
export function calculateRecipe(recipe:PersonalRecipe, prices:PriceMap={}):Calculation {
 if(!prices||Object.values(prices).some(v=>!Number.isFinite(v)||v<0||v>10000))throw Error('价格需为0–10000元之间的数值');
 if(!recipe || !Array.isArray(recipe.ingredients) || recipe.ingredients.length>100 || !Array.isArray(recipe.customFoods) || recipe.customFoods.length>100 || !Number.isFinite(recipe.servings)||recipe.servings<=0||recipe.servings>100)throw Error('请填写有效份数和食材（最多100项）');
 if(new Set(recipe.customFoods.map(f=>f.id)).size!==recipe.customFoods.length||recipe.customFoods.some(f=>foodById[f.id]))throw Error('新食材ID重复或与系统食材冲突');
 const issues:string[]=[],standard:Calculation['standard']=[],resolved:Food[]=[];
 let min=zeroNutrition(),max=zeroNutrition(),cost=0,costComplete=true;
 for(const row of recipe.ingredients){
  const custom=recipe.customFoods.find(f=>f.id===row.foodId),food=custom?customAsFood(custom):foodById[row.foodId];
  const name=custom?.name??food?.name??row.foodId;
  if(!food){issues.push(`${name}：缺少食材或营养数据`);costComplete=false;continue;}
  if(!['g','ml','count'].includes(row.unit)||!['raw','cooked'].includes(row.state)||!Number.isFinite(row.min)||!Number.isFinite(row.max)||row.min<0||row.max<row.min||row.max>20000){issues.push(`${name}：用量区间无效`);costComplete=false;continue;}
  if(row.state!==(custom?.state??'raw')){issues.push(`${name}：未提供对应的${row.state==='raw'?'生重':'熟重'}营养数据`);costComplete=false;continue;}
  const basis=custom?.basis??food.nutritionBasis??(food.category==='drink'&&food.id!=='coffee'?'ml':'g');
  let factor=1;
  if(row.unit==='count'){
   const weight=row.countWeight??custom?.countWeight??(food.id==='egg'?50:undefined);
   if(!weight||!Number.isFinite(weight)||weight<=0||basis!=='g'){issues.push(`${name}：请填写每个可食用重量（克）`);costComplete=false;continue;}factor=weight;
  }else if(row.unit!==basis){
   const density=custom?.density;
   if(!density||!Number.isFinite(density)||density<=0){issues.push(`${name}：单位与营养口径不同，请提供密度或改用${basis}`);costComplete=false;continue;}
   factor=row.unit==='ml'?density:1/density;
  }
  min=addNutrition(min,scaleNutrition(food,row.min*factor/100));max=addNutrition(max,scaleNutrition(food,row.max*factor/100));
  const quantity=(row.min+row.max)/2*factor/recipe.servings;
  standard.push({foodId:food.id,grams:quantity});resolved.push(food);
  if(custom && (custom.price===undefined||!Number.isFinite(custom.price)||custom.price<0||!custom.packageQuantity||!Number.isFinite(custom.packageQuantity)||custom.packageQuantity<=0))costComplete=false;
  else cost+=quantity/food.unitGrams*(prices[food.id]??food.referencePrice);
 }
 if(!recipe.ingredients.length)issues.push('请添加食材');
 return {complete:issues.length===0,issues,total:{min,max},perServing:{min:scaleNutrition(min,1/recipe.servings),max:scaleNutrition(max,1/recipe.servings)},standard,foods:resolved,consumedCost:costComplete?cost:null};
}
export function recommendationIssues(r:PersonalRecipe):string[]{
 const c=calculateRecipe(r);return [...c.issues,...(c.consumedCost===null?['请填写新食材价格及包装数量']:[]),...(!r.name.trim()||!r.instructions.some(s=>s.trim())?['请填写菜名和做法']:[]),...(!Number.isFinite(r.cookTime)||r.cookTime<=0||!r.equipment.length||!r.storage.trim()?['请补齐时间、厨具和保存说明']:[])];
}
