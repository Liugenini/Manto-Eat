import { createHash } from 'node:crypto';
import { authenticatedClient } from '@/lib/server-auth';
import { recommendationIssues } from '@/lib/recipe-calculator';
import type { PersonalRecipe } from '@/lib/types';
export async function GET(request:Request){try{const {client}=await authenticatedClient(request);const {data,error}=await client.from('recipe_submissions').select('*').order('created_at',{ascending:false}).limit(100);if(error)throw error;return Response.json(data);}catch(e){return Response.json({error:e instanceof Error?e.message:'无法读取'},{status:401});}}
export async function POST(request:Request){try{const {client,user}=await authenticatedClient(request);const text=await request.text();if(text.length>150000)throw Error('菜谱内容过大');const r:PersonalRecipe=JSON.parse(text);const issues=recommendationIssues(r);if(issues.length)throw Error(issues.join('；'));
 // Only whitelisted recipe content is copied; profile, budget and feedback cannot leak.
 const recipe:PersonalRecipe={id:r.id,name:r.name.trim(),servings:r.servings,ingredients:r.ingredients,customFoods:r.customFoods,instructions:r.instructions,cookTime:r.cookTime,equipment:r.equipment,storage:r.storage,freezerFriendly:r.freezerFriendly,recommend:false,kind:r.kind,cuisine:r.cuisine,updatedAt:r.updatedAt};
 const content={...recipe,id:undefined,updatedAt:undefined,recommend:undefined,ingredients:[...recipe.ingredients].sort((a,b)=>a.foodId.localeCompare(b.foodId)),customFoods:[...recipe.customFoods].sort((a,b)=>a.id.localeCompare(b.id))};
 const fingerprint=createHash('sha256').update(JSON.stringify(content)).digest('hex');
 const {data,error}=await client.from('recipe_submissions').insert({author_id:user.id,recipe,fingerprint}).select().single();if(error){if(error.code==='23505')throw Error('相同菜谱已提交，请先查看审核状态');throw error;}return Response.json(data);
 }catch(e){return Response.json({error:e instanceof Error?e.message:'提交失败'},{status:400});}}
