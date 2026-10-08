import type { Food, Ingredient } from './types';

const DRY_GRAINS = new Set(['rice','brown-rice']);
const DRY_NOODLES = new Set(['noodles','pasta']);
const TUBERS = new Set(['potato','sweet-potato','yam']);
const OMITTED = new Set(['oil','salt','soy-sauce','black-pepper','garlic','ginger','spring-onion','curry','chili','vinegar','oyster-sauce','bean-paste','sugar']);

function fistContribution(item:Ingredient,food:Food){
 if(DRY_GRAINS.has(item.foodId))return item.grams*2.5/150;
 if(DRY_NOODLES.has(item.foodId))return item.grams*2.2/150;
 if(TUBERS.has(item.foodId))return item.grams/150;
 if(food.category==='protein')return item.grams*.75/100;
 if(food.category==='vegetable'||food.category==='fruit')return item.grams/120;
 if(food.category==='carb')return item.grams/150;
 return 0;
}

export function solidFists(items:Ingredient[],all:Record<string,Food>){
 return items.reduce((sum,item)=>{const food=all[item.foodId];return !food||OMITTED.has(item.foodId)||food.category==='drink'?sum:sum+fistContribution(item,food);},0);
}

function fistText(value:number){
 const rounded=Math.round(value*2)/2;
 if(value>0&&rounded<.5)return '少于半拳';
 if(rounded===.5)return '约半拳';
 return `约 ${Number.isInteger(rounded)?rounded:rounded.toFixed(1)} 拳`;
}

export function portionLabel(items:Ingredient[],all:Record<string,Food>){
 const solids=items.filter(item=>{const food=all[item.foodId];return food&&!OMITTED.has(item.foodId)&&food.category!=='drink';});
 const drinks=items.filter(item=>all[item.foodId]?.category==='drink');
 const rawGrams=Math.round(solids.reduce((sum,item)=>sum+item.grams,0));
 const drinkMl=Math.round(drinks.reduce((sum,item)=>sum+item.grams,0));
 const parts:string[]=[];
 if(solids.length)parts.push(`${fistText(solidFists(solids,all))}（食材生重约 ${rawGrams}g）`);
 if(drinkMl)parts.push(`${drinkMl>=180?`约 ${Math.max(1,Math.round(drinkMl/250*2)/2)} 杯`:'少于 1 杯'}（约 ${drinkMl}ml）`);
 return parts.join('＋');
}
