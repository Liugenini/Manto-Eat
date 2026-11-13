'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';
import { emptyState, migrateState, readLocal, stateKey, type LocalRecord } from '@/lib/user-storage';
import type { UserState } from '@/lib/types';

export type AccountLoadState='loading'|'guest'|'existing'|'new'|'unavailable';

export function useUserState(){
 const [state,setState]=useState<UserState>(emptyState),[owner,setOwner]=useState<string|null>(null),[email,setEmail]=useState(''),[ready,setReady]=useState(false),[authChecked,setAuthChecked]=useState(false),[status,setStatus]=useState('正在读取本机数据'),[accountLoadState,setAccountLoadState]=useState<AccountLoadState>('loading'),[conflict,setConflict]=useState<UserState|null>(null),[canImport,setCanImport]=useState(false);
 const ownerRef=useRef<string|null>(null),epoch=useRef(0),local=useRef<LocalRecord>({state:emptyState(),baseRevision:0,pending:false}),serial=useRef(0),busy=useRef(false),conflictRef=useRef(false);
 const client=getSupabaseClient();
 const persist=useCallback(()=>{try{localStorage.setItem(stateKey(ownerRef.current),JSON.stringify(local.current));}catch{setStatus('本机保存失败：存储空间不足或浏览器禁止存储');}},[]);
 const sync=useCallback(async()=>{
  const id=ownerRef.current,generation=epoch.current;if(!client||!id||!local.current.pending||busy.current||conflictRef.current)return;
  busy.current=true;const snapshot=structuredClone(local.current),sequence=serial.current;
  try{
   const {data,error}=await client.rpc('save_user_state',{payload:snapshot.state,expected_revision:snapshot.baseRevision});if(error)throw error;
   if(epoch.current!==generation)return;
   if(data.conflict){const remote=migrateState(data.state);conflictRef.current=true;setConflict(remote);setStatus('两台设备都有修改，请选择保留哪一份');return;}
   local.current.baseRevision=data.revision;local.current.state={...local.current.state,revision:data.revision};local.current.pending=serial.current!==sequence;setState(local.current.state);persist();setCanImport(false);setStatus(local.current.pending?'本机有新修改，待同步':'已同步');
  }catch{if(epoch.current===generation)setStatus('修改已保存在本机，待同步；联网后可重试');}
  finally{busy.current=false;}
 },[client,persist]);
 useEffect(()=>{
  let disposed=false;
  async function switchOwner(id:string|null,address=''){
   const generation=++epoch.current;ownerRef.current=id;setOwner(id);setEmail(address);setReady(false);setAccountLoadState('loading');setConflict(null);conflictRef.current=false;setCanImport(false);serial.current++;busy.current=false;
   let record:LocalRecord;try{record=readLocal(id,localStorage);}catch{record={state:emptyState(),baseRevision:0,pending:false};setStatus('本地记录无法读取，已恢复初始设置');}
   local.current=record;setState(record.state);
   if(!id||!client){setStatus(client?'游客 · 保存在本机':'游客 · 云同步尚未启用');setAccountLoadState('guest');setReady(true);persist();return;}
   setStatus('正在读取账号数据');
   try{const {data,error}=await client.from('user_states').select('state,revision').eq('user_id',id).maybeSingle();if(error)throw error;if(disposed||generation!==epoch.current)return;
    if(data){const remote=migrateState({...data.state,revision:data.revision});setAccountLoadState('existing');if(record.pending&&record.baseRevision!==data.revision){conflictRef.current=true;setConflict(remote);setStatus('本机与云端数据冲突');}else if(record.pending){setStatus('本机修改待同步');}else{local.current={state:remote,baseRevision:data.revision,pending:false};setState(remote);persist();setStatus('已同步');}}
    else{setAccountLoadState('new');setCanImport(true);setStatus('新账号 · 可选择导入游客数据');}
   }catch{if(generation===epoch.current){setAccountLoadState('unavailable');setStatus('云端暂不可用，已读取本机账号数据');}}
   finally{if(!disposed&&generation===epoch.current)setReady(true);}
  }
  void switchOwner(null);
  if(!client){setAuthChecked(true);return()=>{disposed=true;};}
  client.auth.getSession().then(async({data})=>{if(disposed)return;if(data.session)await switchOwner(data.session.user.id,data.session.user.email);if(!disposed)setAuthChecked(true);});
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{if(event==='INITIAL_SESSION'||event==='TOKEN_REFRESHED')return;queueMicrotask(()=>{if(!disposed&&(session?.user.id??null)!==ownerRef.current)void switchOwner(session?.user.id??null,session?.user.email);});});
  return()=>{disposed=true;epoch.current++;subscription.unsubscribe();};
 },[client,persist]);
 const update=useCallback((fn:(s:UserState)=>UserState)=>{if(!ready)return;serial.current++;local.current={...local.current,state:fn(local.current.state),pending:!!ownerRef.current};setState(local.current.state);persist();setStatus(ownerRef.current?'修改已保存，待同步':client?'游客 · 已保存到本机':'游客 · 已保存到本机，云同步尚未启用');},[ready,persist,client]);
 useEffect(()=>{if(!ready)return;const timer=setTimeout(()=>{void sync();},900);return()=>clearTimeout(timer);},[state,ready,sync]);
 useEffect(()=>{const retry=()=>void sync();window.addEventListener('online',retry);return()=>window.removeEventListener('online',retry);},[sync]);
 function resolve(choice:'local'|'cloud'){
  if(!conflict)return;local.current.baseRevision=conflict.revision;if(choice==='cloud'){local.current.state=conflict;local.current.pending=false;setState(conflict);}else local.current.pending=true;
  conflictRef.current=false;setConflict(null);persist();setStatus(choice==='cloud'?'已采用云端内容':'已保留本机内容，待同步');if(choice==='local')void sync();
 }
 function importGuest(){if(!canImport||!owner)return;const guest=readLocal(null,localStorage);update(s=>({...guest.state,revision:s.revision}));setCanImport(false);}
 return {state,update,owner,email,ready,authChecked,status,accountLoadState,conflict,resolve,canImport,importGuest,sync,client};
}
