'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ArrowLeft, LoaderCircle, LogOut, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

type AccountPanelProps={
 client:SupabaseClient|null;
 email:string;
 mode?:'manual'|'first-visit';
 onClose:()=>void;
 onAuthenticated?:()=>void;
 onContinueAsGuest?:()=>void;
};

export default function AccountPanel({client,email,mode='manual',onClose,onAuthenticated,onContinueAsGuest}:AccountPanelProps){
 const [address,setAddress]=useState(email),[code,setCode]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[step,setStep]=useState<'email'|'code'>('email');
 async function perform(verify:boolean){
  if(!client)return;
  setBusy(true);setMessage('');
  try{
   const result=verify
    ?await client.auth.verifyOtp({email:address.trim(),token:code.trim(),type:'email'})
    :await client.auth.signInWithOtp({email:address.trim()});
   if(result.error)throw result.error;
   if(verify)(onAuthenticated??onClose)();
   else{setStep('code');setCode('');setMessage('验证码已发送，请查看邮箱。');}
  }catch(e){setMessage((e as Error).message);}
  finally{setBusy(false);}
 }
 function changeEmail(){setStep('email');setCode('');setMessage('');}
 const firstVisit=mode==='first-visit'&&!email;
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
  <DialogContent className="account-dialog app-dialog">
   <div className="account-login-brand" aria-hidden="true"><Image src="/manto-eat-logo-web.webp" alt="" width={168} height={126} loading="eager"/></div>
   <DialogHeader className="account-dialog-header">
    <DialogTitle>{email?'账户信息':step==='email'?(firstVisit?'欢迎使用 Manto Eat':'欢迎回来'):'输入邮箱验证码'}</DialogTitle>
    <DialogDescription>{email?'管理当前登录状态。':step==='email'?(firstVisit?'登录后可以跨设备保存个人档案、菜单和菜谱。':'使用邮箱验证码登录或注册 Manto Eat。'):'验证码已发送，请在邮箱中查收。'}</DialogDescription>
   </DialogHeader>
   {!client?<div className="account-signed-in"><div className="dialog-notice" role="status">云端尚未启用。目前可直接以游客身份使用，设置与菜谱保存在本机。</div>{firstVisit&&onContinueAsGuest&&<Button type="button" variant="outline" className="w-full" onClick={onContinueAsGuest}>先以游客身份体验</Button>}</div>
   :email?<div className="account-signed-in"><p>已登录：<strong>{email}</strong></p><Button variant="outline" className="w-full" disabled={busy} onClick={async()=>{setBusy(true);const {error}=await client.auth.signOut({scope:'local'});setBusy(false);if(error)setMessage(error.message);else onClose();}}>{busy?<LoaderCircle data-icon="inline-start" className="animate-spin"/>:<LogOut data-icon="inline-start"/>}退出账号</Button></div>
   :<form className="account-login-form" onSubmit={event=>{event.preventDefault();void perform(step==='code');}}>
    <FieldGroup>
     {step==='email'?<Field data-invalid={Boolean(message)}>
      <FieldLabel htmlFor="login-email">邮箱</FieldLabel>
      <Input id="login-email" type="email" autoComplete="email" autoFocus value={address} onChange={e=>{setAddress(e.target.value);setMessage('');}} placeholder="name@example.com" aria-invalid={Boolean(message)}/>
      <FieldDescription>我们会向这个邮箱发送一次性验证码。</FieldDescription>
     </Field>:<Field data-invalid={Boolean(message)&&!message.includes('已发送')}>
      <FieldLabel htmlFor="login-code">邮箱验证码</FieldLabel>
      <Input id="login-code" autoComplete="one-time-code" inputMode="numeric" autoFocus value={code} onChange={e=>{setCode(e.target.value);setMessage('');}} placeholder="请输入验证码" aria-invalid={Boolean(message)&&!message.includes('已发送')}/>
      <FieldDescription>验证码仅用于本次登录，请勿转发给他人。</FieldDescription>
     </Field>}
     {message&&(message.includes('已发送')?<p className="account-success" role="status">{message}</p>:<FieldError>{message}</FieldError>)}
    </FieldGroup>
    <Button size="lg" className="w-full" type="submit" disabled={busy||(step==='email'?!address.includes('@'):!code.trim())}>{busy?<LoaderCircle data-icon="inline-start" className="animate-spin"/>:<Mail data-icon="inline-start"/>}{busy?(step==='email'?'正在发送…':'正在登录…'):(step==='email'?'获取验证码':'登录 / 注册')}</Button>
    {step==='code'&&<Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={changeEmail}><ArrowLeft data-icon="inline-start"/>更换邮箱</Button>}
    {firstVisit&&step==='email'&&onContinueAsGuest&&<Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={onContinueAsGuest}>先以游客身份体验</Button>}
   </form>}
   {message&&email&&<p className="dialog-notice" role="status">{message}</p>}
   <p className="account-dialog-footnote">登录后可恢复该账号的设置、价格、反馈和个人菜谱。已有账号不会自动导入游客记录。</p>
  </DialogContent>
 </Dialog>;
}
