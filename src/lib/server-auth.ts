import { createClient } from '@supabase/supabase-js';
export async function authenticatedClient(request:Request){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)throw Error('云端尚未启用');
 const token=request.headers.get('authorization')?.replace(/^Bearer /i,'');if(!token)throw Error('请先登录');
 const client=createClient(url,key,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await client.auth.getUser(token);if(error||!data.user)throw Error('登录已失效，请重新登录');return {client,user:data.user};
}
