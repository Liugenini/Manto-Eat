import seeds from './home-seeds.json';
import templates from './meal-templates.json';
import { foods, foodById } from './foods';
import { recipes } from './recipes';
import type { Dish, DishKind, Ingredient, Recipe } from '@/lib/types';
import { meatIds } from '@/lib/food-policy';

export interface CatalogDish extends Dish { category:string; cookTime:number; equipment:string[]; cuisine:string; storage:string; freezerFriendly:boolean; flavors:string[] }
export function classifyDishIngredients(ingredients:Ingredient[],category?:string,all:Record<string,typeof foodById[string]>=foodById):DishKind{
 if(ingredients.some(item=>meatIds.has(item.foodId)||all[item.foodId]?.animalProtein))return 'meat';
 if(category==='egg'||ingredients.some(item=>item.foodId==='egg'))return 'egg';
 if(category==='tofu'||ingredients.some(item=>['tofu','silken-tofu','dried-tofu','soybeans'].includes(item.foodId)))return 'soy';
 return 'vegetable';
}
export const homeDishes:CatalogDish[]=seeds.map(s=>{
 const ingredients=s.ingredients.map(i=>({...i}));
 const add=(foodId:string,grams:number)=>{if(!ingredients.some(i=>i.foodId===foodId))ingredients.push({foodId,grams});};
 add('salt',.8);
 if(!['vegetable','egg'].includes(s.category))add('soy-sauce',5);
 if(/黑椒/.test(s.name))add('black-pepper',1);
 if(/酸辣|鱼香|宫保|醋溜/.test(s.name)){add('vinegar',8);add('sugar',3);if(!/醋溜/.test(s.name))add('chili',1);}
 if(/麻婆|回锅|鱼香/.test(s.name))add('bean-paste',8);
 if(/蚝油/.test(s.name))add('oyster-sauce',5);
 if(/咖喱/.test(s.name))add('curry',3);
 if(/干煸/.test(s.name))add('chili',1);
 const steam=/蒸/.test(s.name),stew=/炖|焖|煲|烧|汤/.test(s.name),egg=s.category==='egg',veg=s.category==='vegetable';
 const animalProtein=ingredients.find(i=>meatIds.has(i.foodId)||foodById[i.foodId].animalProtein),tofuIngredients=ingredients.filter(i=>['tofu','silken-tofu','dried-tofu'].includes(i.foodId)),hasTofu=tofuIngredients.length>0;
 const protein=animalProtein??ingredients.find(i=>foodById[i.foodId].category==='protein');
 const supportingProteins=ingredients.filter(i=>foodById[i.foodId].category==='protein'&&i!==protein).map(i=>foodById[i.foodId].name).join('、');
 const produce=ingredients.filter(i=>foodById[i.foodId].category==='vegetable'||foodById[i.foodId].category==='carb').map(i=>foodById[i.foodId].name).join('、');
 const animalName=animalProtein?foodById[animalProtein.foodId].name:'',tofuNames=tofuIngredients.map(item=>foodById[item.foodId].name).join('、'),aromatics=ingredients.filter(item=>['garlic','ginger','spring-onion','onion'].includes(item.foodId)).map(item=>foodById[item.foodId].name).join('、'),cut=/丝/.test(s.name)?'切丝':/丁/.test(s.name)?'切丁':/片/.test(s.name)?'切片':'切成适口大小',prep=[produce?`${produce}洗净切成适口大小`:'' ,animalProtein?`${animalName}另用砧板处理并${cut}`:'',hasTofu?`${tofuNames}${/豆干/.test(s.name)?'切条':'切块'}`:''].filter(Boolean).join('；'),treatments=[animalProtein&&!egg&&ingredients.some(item=>item.foodId==='soy-sauce')?`${animalName}加入清单中的生抽拌匀，腌5分钟。`:'',hasTofu?`${tofuNames}不需要腌制。`:''].filter(Boolean);
 const method=/滑蛋/.test(s.name)?`番茄先炒软出汁；鸡蛋打散后转小火倒入锅中，轻推至刚凝固，保持滑嫩并确认蛋液完全熟透。`:
  /煎豆腐/.test(s.name)?`豆腐擦干表面水分。热锅放入清单中的油，将豆腐两面煎至金黄；再加入${produce||'配料'}和调味料翻炒至熟。`:
  steam&&egg&&animalProtein?`${animalName}先炒至变色并确认无生肉色；鸡蛋打散，按蛋液与水约1:1.5混合后加入${animalName}，盖盘蒸12–15分钟至中心完全凝固。`:
  steam&&egg?`鸡蛋打散，按蛋液与水约1:1.5混合，倒入碗中并盖盘；水沸后蒸12–15分钟至中心完全凝固。`:
  steam&&animalProtein?`${animalName}放入盘中${aromatics?`，铺上${aromatics}`:''}；水沸后蒸10–15分钟，确认中心充分熟透。`:
  stew?`锅中放入清单中的油，${aromatics?`先炒香${aromatics}，再放入`:'放入'}${protein?foodById[protein.foodId].name:'主要原料'}，加入${produce||'其余配料'}及调味料。加水至食材约一半高度，盖锅小火${/牛腩|炖牛/.test(s.name)?'炖40–50分钟至肉软烂':'焖10–15分钟至熟透'}；汤类增加水量，最后调味。`:
  egg&&animalProtein?`鸡蛋打散。先用约一半食用油将${foodById[animalProtein.foodId].name}炒至完全熟透并盛出；再炒凝固蛋液，倒回${foodById[animalProtein.foodId].name}和其余配料翻炒均匀。`:
  egg?`鸡蛋打散。锅中加入约一半食用油，将蛋液炒至凝固后盛出；剩余油炒熟${produce||'配料'}，倒回鸡蛋并加入清单中的调味料，翻炒1分钟。`:
  veg?`热锅加入清单中的油，${aromatics?`先炒香${aromatics}，再加入`:'加入'}${produce}，翻炒至熟透；${/四季豆/.test(s.name)?'四季豆可先焯煮，再炒至完全熟透。':'较硬的蔬菜可加少量水盖锅焖软。'}最后加入清单中的调味料。`:
  `热锅加入清单中的油，先炒${protein?foodById[protein.foodId].name:'主要原料'}至变色，盛出；炒熟${[supportingProteins,produce].filter(Boolean).join('、')||'其余配料'}，倒回主料和调味料翻炒2–3分钟${animalProtein?'，确认中心完全熟透':''}。`;
 const instructions=[`称取清单中的原料（1份）；${prep||'按清单处理全部原料'}。`,...treatments,method,
  '按份数分装；及时冷藏，超出近期食用范围的份数当天冷冻。复热时整份充分加热。'];
 return {id:s.id,name:s.name,kind:veg?'vegetable':classifyDishIngredients(ingredients,s.category),category:s.category,ingredients,instructions,cookTime:s.cookTime,equipment:[steam?'蒸锅':stew?'煮锅':'炒锅'],cuisine:'中式家常',storage:`冷藏建议${Math.min(s.storageDays,2)}天内使用；其余份数当天冷冻。复热时充分加热。`,freezerFriendly:s.prep&&!/生菜|黄瓜/.test(s.name),flavors:[/辣|麻婆|宫保|鱼香/.test(s.name)?'辣':'清淡',/番茄/.test(s.name)?'番茄':/黑椒/.test(s.name)?'黑椒':'咸香']};
});

const aliases:Record<string,string>={'去皮鸡腿肉':'chicken-thigh','鸡腿肉':'chicken-thigh','鸡胸肉':'chicken-breast','鸡胸':'chicken-breast','牛腩':'beef-brisket','瘦牛肉':'beef','牛肉':'beef','猪里脊':'tenderloin','瘦猪肉':'pork','肉末':'ground-pork','虾仁':'shrimp','白鱼':'basa','鱼肉':'basa','鱼片':'basa','北豆腐':'tofu','豆腐':'tofu','豆干':'dried-tofu','全麦吐司':'toast','全麦面包':'bread','大米':'rice','米饭':'rice','意面':'pasta','面条':'noodles','无糖豆浆':'soy-milk','豆浆':'soy-milk','无糖酸奶':'yogurt','牛奶':'whole-milk','咖啡':'coffee','食用油':'oil','青菜':'bok-choy','青椒':'pepper','香菇':'mushroom','包菜':'round-cabbage','白菜':'cabbage'};
function parseIngredients(text:string){
 const matches=[...text.matchAll(/([\u4e00-\u9fa5]+)\s*(\d+(?:\.\d+)?)\s*(g|ml|个)/g)];
 return matches.flatMap(m=>{const id=aliases[m[1]]??foods.find(f=>f.name===m[1])?.id;return id?[{foodId:id,grams:Number(m[2])*(m[3]==='个'?50:1)}]:[];});
}
const templateBreakfastServingItems:Record<string,{id:string;label:string;foodIds:string[]}[]>={
 B01:[{id:'oat-cup',label:'牛奶燕麦香蕉杯',foodIds:['oats','whole-milk','milk','banana']}],
 B02:[{id:'egg',label:'鸡蛋',foodIds:['egg']},{id:'banana',label:'香蕉',foodIds:['banana']},{id:'milk',label:'牛奶',foodIds:['whole-milk','milk']}],
 B03:[{id:'egg',label:'鸡蛋',foodIds:['egg']},{id:'toast',label:'全麦吐司',foodIds:['toast','bread']}],
 B04:[{id:'latte',label:'拿铁',foodIds:['whole-milk','milk','coffee']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 B05:[{id:'latte',label:'拿铁',foodIds:['whole-milk','milk','coffee']},{id:'banana',label:'香蕉',foodIds:['banana']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 B06:[{id:'soy',label:'豆浆',foodIds:['soy-milk']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 B07:[{id:'oat-bowl',label:'燕麦鸡蛋牛奶碗',foodIds:['oats','whole-milk','milk','egg']}],
 B08:[{id:'tomato-egg',label:'番茄鸡蛋',foodIds:['tomato','egg']},{id:'toast',label:'吐司',foodIds:['toast','bread']}],
 B09:[{id:'sweet-potato',label:'红薯',foodIds:['sweet-potato']},{id:'egg',label:'鸡蛋',foodIds:['egg']},{id:'milk',label:'牛奶',foodIds:['whole-milk','milk']}],
 B10:[{id:'corn',label:'玉米',foodIds:['corn']},{id:'egg',label:'鸡蛋',foodIds:['egg']},{id:'soy',label:'豆浆',foodIds:['soy-milk']}],
 B11:[{id:'yogurt-cup',label:'酸奶燕麦香蕉杯',foodIds:['yogurt','oats','banana']}],
 B12:[{id:'potato-bowl',label:'土豆鸡蛋早餐碗',foodIds:['potato','egg','tomato']}],
};
export const completeMeals:Recipe[]=templates.meals.map<Recipe>(entry=>{
 const text=entry.source??entry.ingredientsText??'';
 const ingredientText=text.match(/食材[：:]\s*```(?:text)?\s*([\s\S]*?)```/)?.[1]??text;
 const ingredients=parseIngredients(ingredientText);
 if(/拿铁/.test(entry.name)&&!ingredients.some(i=>i.foodId==='coffee'))ingredients.push({foodId:'coffee',grams:2});
 const breakfast=entry.id.startsWith('B');
 if(!breakfast){if(!ingredients.some(i=>i.foodId==='oil'))ingredients.push({foodId:'oil',grams:6});ingredients.push({foodId:'salt',grams:.8});}
 if(!breakfast){const extra:[string,number][]=[];if(/黑椒/.test(entry.name))extra.push(['black-pepper',1]);if(/咖喱/.test(entry.name))extra.push(['curry',3]);if(/蒜香/.test(entry.name))extra.push(['garlic',5]);if(/辣|韩式/.test(entry.name))extra.push(['chili',1]);if(/日式|韩式/.test(entry.name))extra.push(['soy-sauce',5]);for(const [foodId,grams] of extra)if(!ingredients.some(i=>i.foodId===foodId))ingredients.push({foodId,grams});}
 const method=text.match(/做法[：:]([\s\S]*?)(?=\n(?:口味|标签|---)|$)/)?.[1]?.replace(/```(?:text)?/g,'').trim();
 return {id:`template-${entry.id}`,name:entry.name,mealType:breakfast?'breakfast':'main',ingredients,cuisine:[entry.id.startsWith('W')||('cuisine' in entry&&entry.cuisine==='西式')?'西式':'中式家常','中西混搭','简单快手'],flavors:['清淡'],cookTime:breakfast?10:25,emoji:breakfast?'☕':'🍱',equipment:breakfast?['煮锅']:['炒锅','煮锅'],freezerFriendly:!breakfast,storage:'冷藏近期食用；其余份数当天冷冻，食用前充分加热。',servingItems:breakfast?templateBreakfastServingItems[entry.id]:undefined,instructions:method?method.split(/\n+/).filter(Boolean):breakfast?['按原料清单称取1人份；蛋类煮至熟透，奶与咖啡混合，谷物按包装说明制作。']:[`按清单称取1人份，米面按干重；肉类切片、蔬菜切成适口大小，分别处理。`,entry.id.startsWith('O')?'锅中加油炒香配料，再放入蛋白质食材、主食和蔬菜，加适量水盖锅焖至完全熟透。':entry.id.startsWith('N')?'面条用煮锅煮熟；另锅将蛋白质食材和蔬菜用清单中的油和调料炒熟，汤面加入热水煮成汤，拌面将配菜与沥干的面条拌匀。':entry.id.startsWith('W')?'主食按包装说明煮熟；肉类用盐和黑椒调味后用清单中的油煎至熟透，蔬菜炒熟或焯熟，与主食一起装盘。':'米饭用电饭煲或煮锅单独煮熟；用清单中的油先炒蛋白质食材，再放入蔬菜和调味料，全部充分炒熟后与主食装盒。','及时分装冷藏，近期不吃的份数当天冷冻；整份充分复热。']};
}).filter(r=>r.ingredients.length>0);
export const breakfastCatalog=[...completeMeals.filter(r=>r.mealType==='breakfast'),...recipes.filter(r=>r.mealType==='breakfast')];
export const recipeTemplates=templates.templates;
// 西式独立菜品保持真实名称与各自的原料，不生成“口味+肉名”的替换菜。
export const westernDishes:CatalogDish[]=[
 {id:'western-chicken',name:'黑椒香煎鸡胸',category:'chicken',kind:'meat',ingredients:[{foodId:'chicken-breast',grams:150},{foodId:'oil',grams:5},{foodId:'black-pepper',grams:1},{foodId:'salt',grams:.8}],instructions:['鸡胸横切成厚度均匀的片，加入盐和黑胡椒腌5分钟。','平底锅加油，中火煎两面，必要时盖锅焖熟，确认中心完全熟透。'],cookTime:15,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['黑椒']},
 {id:'western-chicken-tomato',name:'番茄香草鸡胸',category:'chicken',kind:'meat',ingredients:[{foodId:'chicken-breast',grams:150},{foodId:'tomato',grams:100},{foodId:'garlic',grams:4},{foodId:'oil',grams:5},{foodId:'salt',grams:.8}],instructions:['鸡胸切成均匀小块，用盐腌5分钟；番茄切块。','锅中加油煎熟鸡肉，加入蒜末和番茄翻炒至番茄变软。'],cookTime:18,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['番茄']},
 {id:'western-beef',name:'黑椒煎牛肉配洋葱',category:'beef',kind:'meat',ingredients:[{foodId:'beef',grams:150},{foodId:'onion',grams:80},{foodId:'oil',grams:5},{foodId:'black-pepper',grams:1},{foodId:'salt',grams:.8}],instructions:['牛肉切片、洋葱切丝，牛肉用盐和黑胡椒拌匀。','热锅加油，牛肉煎熟后盛出；洋葱炒软，倒回牛肉拌匀。'],cookTime:15,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['黑椒']},
 {id:'western-beef-zucchini',name:'西葫芦嫩煎牛肉',category:'beef',kind:'meat',ingredients:[{foodId:'beef',grams:150},{foodId:'zucchini',grams:120},{foodId:'garlic',grams:4},{foodId:'oil',grams:5},{foodId:'salt',grams:.8}],instructions:['牛肉切片并用盐调味，西葫芦切半月片。','热锅加油将牛肉煎熟盛出，再炒熟西葫芦和蒜末，最后混合。'],cookTime:16,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['蒜香']},
 {id:'western-vegetable',name:'蒜香西兰花胡萝卜',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'broccoli',grams:150},{foodId:'carrot',grams:60},{foodId:'garlic',grams:5},{foodId:'oil',grams:5},{foodId:'salt',grams:.8}],instructions:['西兰花切小朵，胡萝卜切片，分别焯水至熟。','锅中加油炒香蒜末，加入蔬菜和盐翻炒拌匀。'],cookTime:12,equipment:['炒锅','煮锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['蒜香']}
 ,{id:'western-broccoli-tomato',name:'番茄西兰花暖沙拉',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'broccoli',grams:140},{foodId:'tomato',grams:80},{foodId:'oil',grams:4},{foodId:'black-pepper',grams:1},{foodId:'salt',grams:.8}],instructions:['西兰花切小朵焯熟，番茄切块。','锅中少油将番茄略煎，加入西兰花、盐和黑胡椒拌匀。'],cookTime:12,equipment:['炒锅','煮锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['番茄']}
 ,{id:'western-zucchini',name:'蒜香嫩煎西葫芦',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'zucchini',grams:180},{foodId:'garlic',grams:5},{foodId:'oil',grams:4},{foodId:'black-pepper',grams:1},{foodId:'salt',grams:.8}],instructions:['西葫芦切成厚度均匀的片，蒜切末。','锅中加油将西葫芦两面煎软，加入蒜末、盐和黑胡椒拌匀。'],cookTime:10,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['蒜香']}
 ,{id:'western-zucchini-tomato',name:'番茄西葫芦烩菜',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'zucchini',grams:140},{foodId:'tomato',grams:100},{foodId:'onion',grams:40},{foodId:'oil',grams:4},{foodId:'salt',grams:.8}],instructions:['西葫芦和番茄切块，洋葱切丝。','锅中加油炒软洋葱，加入西葫芦和番茄，盖锅焖至熟软。'],cookTime:14,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['番茄']}
 ,{id:'western-mushroom-spinach',name:'黑椒蘑菇菠菜',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'mushroom',grams:120},{foodId:'spinach',grams:120},{foodId:'oil',grams:4},{foodId:'black-pepper',grams:1},{foodId:'salt',grams:.8}],instructions:['香菇切片，菠菜洗净沥干。','锅中加油先炒软香菇，再加入菠菜、盐和黑胡椒炒熟。'],cookTime:12,equipment:['炒锅'],cuisine:'西式',storage:'冷藏建议2天内食用；充分复热。',freezerFriendly:true,flavors:['黑椒']}
 ,{id:'western-cabbage-carrot',name:'香煎卷心菜胡萝卜',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'round-cabbage',grams:160},{foodId:'carrot',grams:60},{foodId:'oil',grams:4},{foodId:'black-pepper',grams:1},{foodId:'salt',grams:.8}],instructions:['卷心菜切宽条，胡萝卜切薄片。','锅中加油将胡萝卜和卷心菜煎炒至边缘微焦，用盐和黑胡椒调味。'],cookTime:12,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['黑椒']}
 ,{id:'western-bokchoy-mushroom',name:'蒜香蘑菇青菜',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'bok-choy',grams:150},{foodId:'mushroom',grams:90},{foodId:'garlic',grams:4},{foodId:'oil',grams:4},{foodId:'salt',grams:.8}],instructions:['青菜切段，香菇切片。','锅中加油炒香蒜末和香菇，再加入青菜炒至熟透。'],cookTime:11,equipment:['炒锅'],cuisine:'西式',storage:'冷藏建议2天内食用；充分复热。',freezerFriendly:true,flavors:['蒜香']}
 ,{id:'western-tomato-cabbage',name:'番茄洋葱烩白菜',category:'vegetable',kind:'vegetable',ingredients:[{foodId:'cabbage',grams:150},{foodId:'tomato',grams:100},{foodId:'onion',grams:40},{foodId:'oil',grams:4},{foodId:'salt',grams:.8}],instructions:['白菜、番茄切块，洋葱切丝。','锅中加油炒软洋葱，加入番茄和白菜，盖锅焖至熟软。'],cookTime:14,equipment:['炒锅'],cuisine:'西式',storage:'冷藏近期食用，其余当天冷冻；充分复热。',freezerFriendly:true,flavors:['番茄']}
 ];
