import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { emptyState } from '../src/lib/user-storage';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const tokenA=process.env.SUPABASE_TEST_ACCOUNT_A_TOKEN,tokenB=process.env.SUPABASE_TEST_ACCOUNT_B_TOKEN;
const configured=!!(url&&key&&tokenA&&tokenB);
test('Configured cloud: two dedicated test accounts, access isolation and optimistic revision conflict',{skip:!configured},async()=>{
 const make=(token:string)=>createClient(url!,key!,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
 const a=make(tokenA!),b=make(tokenB!);const ua=await a.auth.getUser(tokenA!),ub=await b.auth.getUser(tokenB!);assert.ok(ua.data.user);assert.ok(ub.data.user);assert.notEqual(ua.data.user.id,ub.data.user.id);
 const initial=await a.from('user_states').select('state,revision').eq('user_id',ua.data.user.id).maybeSingle();assert.equal(initial.error,null);const revision=initial.data?.revision??0;
 // Requires dedicated test accounts: one state update verifies persistence and revision checks.
 const payload=initial.data?.state??emptyState();const saved=await a.rpc('save_user_state',{payload,expected_revision:revision});assert.equal(saved.error,null);assert.equal(saved.data.conflict,false);assert.equal(saved.data.revision,revision+1);
 const secondDevice=make(tokenA!);const restored=await secondDevice.from('user_states').select('state,revision').eq('user_id',ua.data.user.id).single();assert.equal(restored.error,null);assert.equal(restored.data.revision,revision+1);
 const stale=await secondDevice.rpc('save_user_state',{payload,expected_revision:revision});assert.equal(stale.error,null);assert.equal(stale.data.conflict,true);
 const foreign=await b.from('user_states').select('*').eq('user_id',ua.data.user.id);assert.equal(foreign.error,null);assert.equal(foreign.data?.length,0);
 const foreignRecipes=await b.from('user_recipes').select('*').eq('user_id',ua.data.user.id);assert.equal(foreignRecipes.error,null);assert.equal(foreignRecipes.data?.length,0);
 const escalation=await b.from('recipe_admins').insert({user_id:ub.data.user.id});assert.ok(escalation.error);
 const publicWrite=await b.from('public_recipes').insert({id:crypto.randomUUID(),origin_key:'test',recipe:{name:'unauthorized'}});assert.ok(publicWrite.error);
});
