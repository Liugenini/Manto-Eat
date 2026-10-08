import { calculateRecipe } from '@/lib/recipe-calculator';
export async function POST(request:Request){
 try{const body=await request.text();if(body.length>150000)return Response.json({error:'菜谱内容过大'},{status:413});const input=JSON.parse(body);return Response.json(calculateRecipe(input.recipe??input,input.prices??{}));}
 catch(e){return Response.json({error:e instanceof Error?e.message:'无法计算菜谱'},{status:400});}
}
