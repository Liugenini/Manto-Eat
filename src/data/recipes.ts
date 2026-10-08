import type { Ingredient, Recipe } from '@/lib/types';
const ingredients = (pairs: [string,number][]): Ingredient[] => pairs.map(([foodId,grams])=>({foodId,grams}));
const breakfastServingItems:Record<string,{id:string;label:string;foodIds:string[]}[]>={
 'oat-egg':[{id:'oatmeal',label:'燕麦粥',foodIds:['oats']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 'ready-latte-egg':[{id:'latte',label:'拿铁',foodIds:['latte-ready']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 'oat-latte-egg':[{id:'latte',label:'燕麦拿铁',foodIds:['oat-latte']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 'oat-milk-egg':[{id:'milk',label:'燕麦奶',foodIds:['oat-milk']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 'rice-egg':[{id:'congee',label:'白粥',foodIds:['rice']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 'oat-milk':[{id:'oat-milk-bowl',label:'燕麦牛奶',foodIds:['oats','milk']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 'soy-egg':[{id:'soy',label:'豆浆',foodIds:['soy-milk']},{id:'egg',label:'鸡蛋',foodIds:['egg']},{id:'banana',label:'香蕉',foodIds:['banana']}],
 'bread-milk':[{id:'bread',label:'全麦面包',foodIds:['bread']},{id:'milk',label:'牛奶',foodIds:['milk']}],
 'latte-egg':[{id:'latte',label:'拿铁',foodIds:['coffee','milk']},{id:'egg',label:'鸡蛋',foodIds:['egg']}],
 'latte-banana':[{id:'latte',label:'拿铁',foodIds:['coffee','milk']},{id:'banana',label:'香蕉',foodIds:['banana']}],
 'soy-drink':[{id:'soy',label:'无糖豆浆',foodIds:['soy-milk']}],
 'coffee-drink':[{id:'coffee',label:'黑咖啡',foodIds:['coffee']}],
 'egg-banana':[{id:'egg',label:'鸡蛋',foodIds:['egg']},{id:'banana',label:'香蕉',foodIds:['banana']}],
 'oats-soy':[{id:'soy-oats',label:'豆浆燕麦',foodIds:['soy-milk','oats']},{id:'banana',label:'香蕉',foodIds:['banana']}],
 'yogurt-oats':[{id:'yogurt-bowl',label:'酸奶燕麦水果碗',foodIds:['yogurt','oats','apple']}],
};
function main(id:string,name:string,pairs:[string,number][],cuisine:string[],flavors:string[],emoji:string,cookTime=20):Recipe {
 const all = [...pairs,['oil',8],['salt',1]] as [string,number][];
 if(flavors.includes('黑椒')) all.push(['black-pepper',1]);
 if(flavors.includes('蒜香')) all.push(['garlic',5]);
 if(flavors.includes('咖喱')) all.push(['curry',3]);
 if(flavors.includes('辣')) all.push(['chili',1]);
 if(flavors.includes('酸辣')) all.push(['chili',1],['vinegar',10]);
 if(flavors.includes('日式')) all.push(['soy-sauce',5]);
 if(flavors.includes('韩式')) all.push(['soy-sauce',5],['chili',1],['garlic',5]);
 return {id,name,mealType:'main',cuisine,flavors,emoji,cookTime,ingredients:ingredients(all),instructions:['按清单称取食材；主食重量为烹煮前生重。','蔬菜洗净切块，肉类与蔬菜使用不同砧板处理。',`${name.includes('一锅')?'将主食、蔬菜和蛋白质食材放入锅中加水焖熟':'主食单独煮熟；用清单中的油、盐和调味料炒熟蛋白质食材及蔬菜'}，肉、鱼、蛋充分加热。`,'分装后及时冷藏；近期不吃的份数冷冻，食用前充分加热。']};
}
const chinese=['中式家常','中式便当','高蛋白','简单快手'];
export const recipes:Recipe[] = [
 main('tomato-thigh','番茄鸡腿土豆饭',[['chicken-thigh',180],['rice',75],['tomato',150],['potato',100]],chinese,['番茄'],'🍅'),
 main('pepper-chicken','黑椒鸡胸双蔬饭',[['chicken-breast',180],['rice',90],['broccoli',120],['carrot',80]],chinese,['黑椒'],'🥦'),
 main('tofu-egg','青椒豆腐鸡蛋饭',[['tofu',200],['egg',100],['rice',80],['pepper',120]],chinese,['清淡'],'🍳'),
 main('tomato-tofu','番茄豆腐鸡蛋饭',[['tofu',200],['egg',100],['rice',80],['tomato',180]],chinese,['番茄'],'🍅'),
 main('garlic-thigh','蒜香鸡腿青菜饭',[['chicken-thigh',180],['rice',90],['bok-choy',150],['carrot',60]],chinese,['蒜香'],'🍗'),
 main('pork-pepper','青椒里脊便当',[['tenderloin',180],['rice',90],['pepper',120],['onion',60]],chinese,['清淡'],'🫑'),
 main('beef-potato','黑椒牛肉土豆饭',[['beef',180],['rice',60],['potato',150],['carrot',100]],chinese,['黑椒'],'🥔'),
 main('fish-tomato','番茄巴沙鱼饭',[['basa',200],['rice',90],['tomato',150],['cabbage',100]],chinese,['番茄'],'🐟'),
 main('shrimp-egg','虾仁鸡蛋西兰花饭',[['shrimp',150],['egg',100],['rice',90],['broccoli',150]],chinese,['清淡'],'🍤'),
 main('dried-tofu','香菇豆干盖饭',[['dried-tofu',150],['rice',90],['mushroom',100],['bok-choy',150]],chinese,['蒜香'],'🍄'),
 main('curry-chicken','咖喱鸡胸土豆饭',[['chicken-breast',180],['rice',60],['potato',150],['carrot',100]],['中式家常','一锅饭','中式便当'],['咖喱'],'🍛'),
 main('onepot-chicken','鸡腿香菇一锅饭',[['chicken-thigh',180],['rice',90],['mushroom',100],['carrot',100]],['一锅饭','中式家常','中式便当'],['清淡'],'🍲',30),
 main('onepot-tofu','南瓜豆腐一锅饭',[['tofu',250],['egg',50],['rice',80],['pumpkin',150]],['一锅饭','中式家常'],['清淡'],'🎃',25),
 main('chicken-pasta','番茄鸡胸意面',[['chicken-breast',180],['pasta',90],['tomato',150],['onion',60]],['西式简餐','西式','面食'],['番茄'],'🍝'),
 main('beef-noodles','黑椒牛肉拌面',[['beef',160],['noodles',90],['pepper',120],['carrot',80]],['面食','中式家常'],['黑椒'],'🍜'),
 main('egg-noodles','番茄鸡蛋豆腐面',[['egg',100],['tofu',180],['noodles',90],['tomato',180]],['面食','简单快手'],['番茄'],'🍜'),
 main('chicken-salad','鸡胸红薯轻食碗',[['chicken-breast',200],['sweet-potato',230],['lettuce',100],['cucumber',100]],['沙拉 / 轻食','西式简餐','西式','低碳水'],['黑椒'],'🥗'),
 main('fish-potato','蒜香鱼排土豆碗',[['sole',200],['potato',250],['broccoli',120],['carrot',80]],['西式简餐','西式','高蛋白'],['蒜香'],'🐟'),
 main('shrimp-salad','虾仁玉米轻食碗',[['shrimp',200],['corn',200],['lettuce',100],['cucumber',100]],['沙拉 / 轻食','西式','低碳水'],['清淡'],'🥗'),
 main('tofu-lowcarb','豆腐鸡蛋双蔬碗',[['tofu',250],['egg',100],['broccoli',150],['carrot',100],['sweet-potato',100]],['低碳水','高蛋白','简单快手'],['清淡'],'🥬'),
 main('spicy-chicken','香辣鸡胸白菜饭',[['chicken-breast',180],['rice',90],['cabbage',150],['pepper',80]],chinese,['辣'],'🌶️'),
 main('salmon-bowl','黑椒三文鱼杂粮碗',[['salmon',180],['brown-rice',80],['broccoli',150]],['西式','西式简餐','高蛋白'],['黑椒'],'🐟'),
 main('sour-tofu','酸辣豆腐鸡蛋饭',[['tofu',250],['egg',100],['rice',80],['cabbage',150]],chinese,['酸辣'],'🌶️'),
 main('sour-chicken','酸辣鸡胸双蔬饭',[['chicken-breast',150],['rice',80],['cabbage',120],['carrot',80]],chinese,['酸辣'],'🌶️'),
 main('japanese-thigh','日式酱油鸡腿饭',[['chicken-thigh',180],['rice',90],['broccoli',120],['carrot',80]],chinese,['日式'],'🍱'),
 main('korean-chicken','韩式鸡肉鸡蛋拌饭',[['chicken-breast',150],['egg',50],['rice',90],['carrot',100],['onion',70]],chinese,['韩式'],'🍚'),
 ...([
 ['oat-egg','燕麦粥 + 鸡蛋',[['oats',45],['egg',50]],'🥣','简单快手'],
 ['ready-latte-egg','拿铁（成品） + 鸡蛋',[['latte-ready',250],['egg',50]],'☕','液体为主'],
 ['oat-latte-egg','燕麦拿铁（成品） + 鸡蛋',[['oat-latte',250],['egg',50]],'☕','液体为主'],
 ['oat-milk-egg','燕麦奶（成品） + 鸡蛋',[['oat-milk',250],['egg',50]],'🥛','简单快手'],
 ['rice-egg','白粥 + 鸡蛋',[['rice',40],['egg',50]],'🍚','简单快手'],
 ['oat-milk','燕麦牛奶 + 鸡蛋',[['oats',50],['milk',250],['egg',50]],'🥣','正常早餐'],
 ['soy-egg','豆浆 + 鸡蛋 + 香蕉',[['soy-milk',250],['egg',100],['banana',120]],'🥛','简单快手'],
 ['bread-milk','全麦面包 + 牛奶',[['bread',90],['milk',250]],'🍞','简单快手'],
 ['latte-egg','拿铁 + 鸡蛋',[['coffee',2],['milk',250],['egg',100]],'☕','液体为主'],
 ['latte-banana','拿铁 + 香蕉',[['coffee',2],['milk',250],['banana',120]],'☕','液体为主'],
 ['soy-drink','无糖豆浆',[['soy-milk',350]],'🥛','液体为主'],
 ['coffee-drink','黑咖啡',[['coffee',2]],'☕','液体为主'],
 ['egg-banana','鸡蛋 + 香蕉',[['egg',100],['banana',150]],'🍌','简单快手'],
 ['oats-soy','豆浆燕麦 + 香蕉',[['soy-milk',250],['oats',50],['banana',100]],'🥣','正常早餐'],
 ['yogurt-oats','酸奶燕麦水果碗',[['yogurt',200],['oats',50],['apple',150]],'🍎','正常早餐'],
 ] as [string,string,[string,number][],string,string][]).map(([id,name,pairs,emoji,style])=>({id,name,mealType:'breakfast' as const,cuisine:[style],flavors:['清淡'],ingredients:ingredients(pairs),emoji,cookTime:8,servingItems:breakfastServingItems[id],instructions:['按清单称取食材；鸡蛋煮熟，燕麦按包装说明加热。','牛奶、豆浆或酸奶搭配主食和水果；咖啡不加额外糖。']})),
];
export const recipeById = Object.fromEntries(recipes.map(r=>[r.id,r])) as Record<string,Recipe>;
