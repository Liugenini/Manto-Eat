'use client';

import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ChevronDown, LogIn, LogOut, UserRound } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
 DropdownMenu,
 DropdownMenuContent,
 DropdownMenuGroup,
 DropdownMenuItem,
 DropdownMenuLabel,
 DropdownMenuSeparator,
 DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

function maskedEmail(email:string){const [name,domain]=email.split('@');if(!domain)return email;return `${name.slice(0,2)}${name.length>2?'***':''}@${domain}`;}

function AccountAvatarIcon(){
 return <svg className="account-avatar-icon" viewBox="0 0 1024 1024" aria-hidden="true">
  <path d="M512 148.5c49.1 0 96.7 9.6 141.5 28.5 43.3 18.3 82.2 44.5 115.6 77.9 33.4 33.4 59.6 72.3 77.9 115.6 18.9 44.8 28.5 92.4 28.5 141.5s-9.6 96.7-28.5 141.5c-18.3 43.3-44.5 82.2-77.9 115.6-33.4 33.4-72.3 59.6-115.6 77.9-44.8 18.9-92.4 28.5-141.5 28.5s-96.7-9.6-141.5-28.5c-43.3-18.3-82.2-44.5-115.6-77.9-33.4-33.4-59.6-72.3-77.9-115.6-18.9-44.8-28.5-92.4-28.5-141.5s9.6-96.7 28.5-141.5c18.3-43.3 44.5-82.2 77.9-115.6s72.3-59.6 115.6-77.9c44.8-18.9 92.4-28.5 141.5-28.5m0-50C283.6 98.5 98.5 283.6 98.5 512S283.6 925.5 512 925.5 925.5 740.4 925.5 512 740.4 98.5 512 98.5z"/>
  <circle cx="512" cy="401" r="106"/>
  <path d="M514.5 540.8c-105.1 0-195 68.8-231.6 166.2 28.2 27.9 60.4 50.1 95.9 65.9 40.2 18 83 27.1 127.1 27.1s86.9-9.1 127.1-27.1c38.9-17.4 73.8-42.3 103.8-74.1 1.4-1.5 2.7-3 4.1-4.4-39.2-90.6-125.8-153.6-226.4-153.6z"/>
 </svg>;
}

export default function AccountMenu({client,email,status,mobile=false,active=false,onProfile,onLogin}:{client:SupabaseClient|null;email:string;status:string;mobile?:boolean;active?:boolean;onProfile:()=>void;onLogin:()=>void}){
 const [open,setOpen]=useState(false);
 async function signOut(){const result=await client?.auth.signOut({scope:'local'});if(result?.error)return;setOpen(false);}
 return <div className={`account-entry ${mobile?'mobile-account':''} ${active?'active':''}`}>
  <DropdownMenu open={open} onOpenChange={setOpen}>
   <DropdownMenuTrigger render={<button className="account-trigger" aria-label={email?'打开账户菜单':'登录或打开个人档案'}/>}>
    <Avatar className="account-avatar" size="lg"><AvatarFallback><AccountAvatarIcon/></AvatarFallback></Avatar>
    {!mobile&&<span className="account-copy"><strong>{email?maskedEmail(email):'登录 / 注册'}</strong><small>{email?'查看个人档案':'登录后可云端同步'}</small></span>}
    <ChevronDown className="account-chevron" aria-hidden="true"/>
   </DropdownMenuTrigger>
   <DropdownMenuContent className="account-popover" side={mobile?'bottom':'top'} align={mobile?'end':'start'} sideOffset={8}>
    <DropdownMenuGroup>
     <DropdownMenuLabel className="account-status"><strong>{email?maskedEmail(email):'当前为游客'}</strong><span>{status}</span></DropdownMenuLabel>
     <DropdownMenuItem onClick={()=>{setOpen(false);onProfile();}}><UserRound/>个人档案<span className="menu-arrow">›</span></DropdownMenuItem>
    </DropdownMenuGroup>
    <DropdownMenuSeparator/>
    <DropdownMenuGroup>
     {email?<DropdownMenuItem variant="destructive" onClick={()=>void signOut()}><LogOut/>退出登录</DropdownMenuItem>:<DropdownMenuItem onClick={()=>{setOpen(false);onLogin();}}><LogIn/>邮箱登录 / 注册</DropdownMenuItem>}
    </DropdownMenuGroup>
   </DropdownMenuContent>
  </DropdownMenu>
 </div>;
}
