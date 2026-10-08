-- 可选的后续云端数据模型。MVP 不连接 Supabase，不需要执行本文件。
create table if not exists public.users (
 id uuid primary key references auth.users(id) on delete cascade,
 gender text check (gender in ('male','female')),
 age integer check (age between 18 and 85), height numeric, weight numeric,
 activity_level text, training integer, goal text,
 created_at timestamptz default now()
);
create table if not exists public.meal_preferences (
 user_id uuid primary key references public.users(id) on delete cascade,
 weekly_budget numeric(12,2) check (weekly_budget > 0), days integer check (days between 1 and 7),
 preferences jsonb not null default '{}'::jsonb
);
create table if not exists public.foods (
 id text primary key, name text not null, category text not null, unit text not null,
 unit_grams numeric not null check (unit_grams > 0), reference_price numeric(12,2), min_price numeric(12,2), max_price numeric(12,2),
 calories numeric, protein numeric, carbs numeric, fat numeric, default_portion numeric, aliases jsonb default '[]'::jsonb
);
create table if not exists public.recipes (
 id text primary key, name text not null, meal_type text not null,
 cuisine jsonb not null, flavors jsonb not null, ingredients jsonb not null,
 instructions jsonb not null, cook_time integer, emoji text
);
create table if not exists public.plans (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.users(id) on delete cascade,
 weekly_budget numeric(12,2), estimated_cost numeric(12,2),
 daily_calories numeric, daily_protein numeric, daily_carbs numeric, daily_fat numeric,
 profile_snapshot jsonb not null, preference_snapshot jsonb not null,
 nutrition_targets jsonb not null, created_at timestamptz default now()
);
create table if not exists public.plan_meals (
 id uuid primary key default gen_random_uuid(), plan_id uuid not null references public.plans(id) on delete cascade,
 day integer not null, meal_type text not null, recipe_id text references public.recipes(id),
 ingredients jsonb not null, nutrition jsonb not null,
 unique(plan_id,day,meal_type)
);
create table if not exists public.plan_foods (
 plan_id uuid not null references public.plans(id) on delete cascade,
 food_id text not null references public.foods(id), quantity numeric not null,
 estimated_price numeric(12,2), actual_price numeric(12,2), primary key(plan_id,food_id)
);
create table if not exists public.user_food_prices (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.users(id) on delete cascade,
 food_id text not null references public.foods(id), price numeric(12,2) check(price >= 0),
 quantity numeric not null check(quantity > 0), unit text not null, created_at timestamptz default now()
);
create index if not exists user_prices_latest on public.user_food_prices(user_id,food_id,created_at desc);
alter table public.users enable row level security;
alter table public.meal_preferences enable row level security;
alter table public.foods enable row level security;
alter table public.recipes enable row level security;
alter table public.plans enable row level security;
alter table public.plan_meals enable row level security;
alter table public.plan_foods enable row level security;
alter table public.user_food_prices enable row level security;
create policy "users own profile" on public.users for all to authenticated using (auth.uid()=id) with check (auth.uid()=id);
create policy "users own preferences" on public.meal_preferences for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "read food catalog" on public.foods for select to authenticated,anon using (true);
create policy "read recipe catalog" on public.recipes for select to authenticated,anon using (true);
create policy "users own plans" on public.plans for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "users own prices" on public.user_food_prices for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "users own plan meals" on public.plan_meals for all to authenticated
 using (exists(select 1 from public.plans where plans.id=plan_meals.plan_id and plans.user_id=auth.uid()))
 with check (exists(select 1 from public.plans where plans.id=plan_meals.plan_id and plans.user_id=auth.uid()));
create policy "users own plan foods" on public.plan_foods for all to authenticated
 using (exists(select 1 from public.plans where plans.id=plan_foods.plan_id and plans.user_id=auth.uid()))
 with check (exists(select 1 from public.plans where plans.id=plan_foods.plan_id and plans.user_id=auth.uid()));
