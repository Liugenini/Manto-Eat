import { homeDishes, westernDishes, type CatalogDish } from '@/data/catalog';

export function normalizeRecipeName(value:string){return value.normalize('NFKC').replace(/[\s·的]/g,'').replace(/鸡蛋/g,'蛋');}
export function matchCommonRecipes(value:string,limit=5):CatalogDish[]{
 const query=normalizeRecipeName(value);if(!query)return [];
 return [...homeDishes,...westernDishes].filter(dish=>{const name=normalizeRecipeName(dish.name);return name===query||name.includes(query)||query.includes(name);}).sort((a,b)=>Number(normalizeRecipeName(b.name)===query)-Number(normalizeRecipeName(a.name)===query)||a.name.length-b.name.length).slice(0,limit);
}
