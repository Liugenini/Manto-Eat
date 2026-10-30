'use client';
import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

function maskedEmail(email:string){const [name,domain]=email.split('@');if(!domain)return email;return `${name.slice(0,2)}${name.length>2?'***':''}@${domain}`;}

export default function AccountMenu({client,email,status,mobile=false,active=false,onProfile,onLogin}:{client:SupabaseClient|null;email:string;status:string;mobile?:boolean;active?:boolean;onProfile:()=>void;onLogin:()=>void}){
 const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),initial=(email.trim()[0]??'人').toUpperCase();
 useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);},escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);root.current?.querySelector<HTMLButtonElement>('.account-trigger')?.focus();}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[open]);
 async function signOut(){const result=await client?.auth.signOut({scope:'local'});if(result?.error)return;setOpen(false);}
 return <div className={`account-entry ${mobile?'mobile-account':''} ${active?'active':''}`} ref={root}>
  <button className="account-trigger" aria-label={email?'打开账户菜单':'登录或打开个人档案'} aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
   <Avatar className="account-avatar" size="lg"><AvatarImage src="/user.svg" alt=""/><AvatarFallback>{initial}</AvatarFallback></Avatar>{!mobile&&<span className="account-copy"><strong>{email?maskedEmail(email):'登录 / 注册'}</strong><small>{email?'查看个人档案':'登录后可云端同步'}</small></span>}<span className="account-chevron" aria-hidden="true">⌃</span>
  </button>
  {open&&<div className="account-popover" role="menu">
   <div className="account-status"><strong>{email?maskedEmail(email):'当前为游客'}</strong><span>{status}</span></div>
   <button role="menuitem" onClick={()=>{setOpen(false);onProfile();}}>个人档案 <span>›</span></button>
   {email?<button role="menuitem" onClick={signOut}>退出登录</button>:<button role="menuitem" onClick={()=>{setOpen(false);onLogin();}}>邮箱登录 / 注册</button>}
  </div>}
 </div>;
}
