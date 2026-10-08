-- Run after schema.sql. No secret/service-role key is needed by the website.
begin;
create table if not exists public.user_states(user_id uuid primary key references auth.users(id) on delete cascade,state jsonb not null,revision bigint not null default 0,updated_at timestamptz not null default now());
create table if not exists public.user_recipes(user_id uuid references auth.users(id) on delete cascade,id text not null,recipe jsonb not null,primary key(user_id,id));
create table if not exists public.user_custom_foods(user_id uuid references auth.users(id) on delete cascade,id text not null,food jsonb not null,primary key(user_id,id));
create table if not exists public.recipe_admins(user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists public.recipe_submissions(id uuid primary key default gen_random_uuid(),author_id uuid not null references auth.users(id) on delete cascade,recipe jsonb not null,fingerprint text not null,status text not null default 'pending' check(status in ('pending','published','returned','rejected')),reason text not null default '',created_at timestamptz not null default now(),unique(author_id,fingerprint));
create table if not exists public.public_recipes(id uuid primary key references public.recipe_submissions(id),origin_key text unique not null,recipe jsonb not null,published_at timestamptz not null default now());
create or replace function public.normalize_submission() returns trigger language plpgsql set search_path='' as $$
declare clean jsonb;
begin
 if jsonb_typeof(new.recipe) is distinct from 'object' or jsonb_typeof(new.recipe->'ingredients') is distinct from 'array' or jsonb_typeof(new.recipe->'customFoods') is distinct from 'array' or jsonb_typeof(new.recipe->'instructions') is distinct from 'array' or jsonb_typeof(new.recipe->'equipment') is distinct from 'array' or coalesce(length(new.recipe->>'name'),0)=0 or coalesce(length(new.recipe->>'id'),0)=0 or octet_length(new.recipe::text)>150000 then raise exception 'Invalid recipe';end if;
 select jsonb_object_agg(key,value) into clean from jsonb_each(new.recipe) where key in ('id','name','servings','ingredients','customFoods','instructions','cookTime','equipment','storage','freezerFriendly','kind','cuisine','updatedAt');
 new.recipe:=clean||jsonb_build_object('recommend',false);
 new.fingerprint:=md5((clean-'id'-'updatedAt')::text);
 return new;
end $$;
drop trigger if exists normalize_submission on public.recipe_submissions;
create trigger normalize_submission before insert on public.recipe_submissions for each row execute function public.normalize_submission();
alter table public.user_states enable row level security;
alter table public.user_recipes enable row level security;
alter table public.user_custom_foods enable row level security;
alter table public.recipe_admins enable row level security;
alter table public.recipe_submissions enable row level security;
alter table public.public_recipes enable row level security;
create or replace function public.is_recipe_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.recipe_admins where user_id=auth.uid()) $$;
revoke all on function public.is_recipe_admin() from public;
grant execute on function public.is_recipe_admin() to authenticated;
drop policy if exists own_states on public.user_states;
create policy own_states on public.user_states for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists own_recipes on public.user_recipes;
create policy own_recipes on public.user_recipes for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists own_custom_foods on public.user_custom_foods;
create policy own_custom_foods on public.user_custom_foods for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists read_submissions on public.recipe_submissions;
create policy read_submissions on public.recipe_submissions for select to authenticated using(author_id=(select auth.uid()) or public.is_recipe_admin());
drop policy if exists insert_submission on public.recipe_submissions;
create policy insert_submission on public.recipe_submissions for insert to authenticated with check(author_id=(select auth.uid()) and status='pending' and reason='');
drop policy if exists published_catalog on public.public_recipes;
create policy published_catalog on public.public_recipes for select to anon,authenticated using(true);
grant select on public.user_states,public.user_recipes,public.user_custom_foods,public.recipe_submissions to authenticated;
grant insert on public.recipe_submissions to authenticated;
grant select on public.public_recipes to anon,authenticated;
revoke all on public.recipe_admins from anon,authenticated;
revoke insert,update,delete on public.user_states,public.user_recipes,public.user_custom_foods,public.public_recipes from anon,authenticated;

create or replace function public.save_user_state(payload jsonb,expected_revision bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare account uuid:=auth.uid(); current_record public.user_states%rowtype; next_revision bigint; item jsonb; food jsonb;
begin
 if account is null then raise exception 'Authentication required'; end if;
 if expected_revision is null or expected_revision<0 or payload->>'version' is distinct from '2' or jsonb_typeof(payload->'personalRecipes') is distinct from 'array' or octet_length(payload::text)>2000000 then raise exception 'Invalid state'; end if;
 -- An account advisory lock also serializes creation of the first record.
 perform pg_advisory_xact_lock(hashtextextended(account::text,0));
 select * into current_record from public.user_states where user_id=account for update;
 if coalesce(current_record.revision,0)<>expected_revision then return jsonb_build_object('conflict',true,'state',current_record.state||jsonb_build_object('revision',current_record.revision)); end if;
 next_revision:=expected_revision+1;
 insert into public.user_states(user_id,state,revision) values(account,payload||jsonb_build_object('revision',next_revision),next_revision) on conflict(user_id) do update set state=excluded.state,revision=excluded.revision,updated_at=now();
 delete from public.user_recipes where user_id=account; delete from public.user_custom_foods where user_id=account;
 for item in select value from jsonb_array_elements(coalesce(payload->'personalRecipes','[]')) loop
  insert into public.user_recipes(user_id,id,recipe) values(account,item->>'id',item);
  for food in select value from jsonb_array_elements(coalesce(item->'customFoods','[]')) loop
   insert into public.user_custom_foods(user_id,id,food) values(account,food->>'id',food) on conflict(user_id,id) do update set food=excluded.food;
  end loop;
 end loop;
 return jsonb_build_object('conflict',false,'revision',next_revision);
end $$;
revoke all on function public.save_user_state(jsonb,bigint) from public;
grant execute on function public.save_user_state(jsonb,bigint) to authenticated;

create or replace function public.review_recipe(submission_id uuid,decision text,review_reason text) returns void language plpgsql security definer set search_path='' as $$
declare selected public.recipe_submissions%rowtype;
begin
 if not public.is_recipe_admin() then raise exception 'Administrator required'; end if;
 if decision not in ('published','returned','rejected') or (decision<>'published' and trim(review_reason)='') then raise exception 'Invalid review'; end if;
 select * into selected from public.recipe_submissions where id=submission_id for update;
 if selected.id is null or selected.status<>'pending' then raise exception 'Submission is not pending'; end if;
 update public.recipe_submissions set status=decision,reason=review_reason where id=submission_id;
 if decision='published' then
  if exists(select 1 from public.recipe_submissions where status='published' and fingerprint=selected.fingerprint and id<>selected.id) then raise exception 'Recipe already published';end if;
  insert into public.public_recipes(id,origin_key,recipe) values(selected.id,md5(selected.author_id::text||':'||(selected.recipe->>'id')),selected.recipe)
  on conflict(origin_key) do update set recipe=excluded.recipe,published_at=now();
 end if;
end $$;
revoke all on function public.review_recipe(uuid,text,text) from public;
grant execute on function public.review_recipe(uuid,text,text) to authenticated;
commit;
