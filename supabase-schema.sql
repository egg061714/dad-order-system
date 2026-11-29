-- 爸爸訂單統計系統：Supabase 資料表、登入與權限規則
-- 請在新的 Supabase 專案中，到 SQL Editor 一次執行整份檔案。

create extension if not exists pgcrypto;

create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 100),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.package_presets (
  id uuid primary key default gen_random_uuid(),
  price integer not null unique check (price in (6000, 7000)),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.package_preset_items (
  package_id uuid not null references public.package_presets(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null check (quantity > 0 and quantity <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (package_id, product_id)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(trim(customer_name)) between 1 and 100),
  customer_phone text not null check (char_length(trim(customer_phone)) between 1 and 30),
  customer_address text not null check (char_length(trim(customer_address)) <= 300),
  total integer not null check (total > 0),
  package_price integer check (package_price is null or package_price in (6000, 7000)),
  package_customized boolean not null default false,
  order_date date,
  created_at timestamptz not null default now()
);

alter table public.orders add column if not exists package_price integer;
alter table public.orders add column if not exists package_customized boolean not null default false;
alter table public.orders add column if not exists order_date date;
alter table public.orders alter column order_date set default ((now() at time zone 'Asia/Taipei')::date);
alter table public.orders add column if not exists meal_period text check (meal_period in ('lunch', 'dinner'));
alter table public.orders add column if not exists package_count integer
  check (package_count is null or (package_price is not null and package_count between 1 and 100000));

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_package_price_check' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders add constraint orders_package_price_check
      check (package_price is null or package_price in (6000, 7000));
  end if;
end;
$$;

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now()
);

create index if not exists order_items_order_id_idx on public.order_items(order_id);
create index if not exists orders_created_at_idx on public.orders(created_at desc);
create index if not exists admin_profiles_status_idx on public.admin_profiles(status);
create index if not exists package_preset_items_product_id_idx on public.package_preset_items(product_id);

insert into public.products (name, sort_order)
values ('高麗菜', 1), ('白菜', 2), ('花椰菜', 3), ('玉米', 4)
on conflict (name) do nothing;

insert into public.package_presets (price, name)
values (6000, '6,000 元套餐'), (7000, '7,000 元套餐')
on conflict (price) do nothing;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
before update on public.products
for each row execute function public.set_updated_at();

drop trigger if exists package_presets_set_updated_at on public.package_presets;
create trigger package_presets_set_updated_at
before update on public.package_presets
for each row execute function public.set_updated_at();

drop trigger if exists package_preset_items_set_updated_at on public.package_preset_items;
create trigger package_preset_items_set_updated_at
before update on public.package_preset_items
for each row execute function public.set_updated_at();

drop trigger if exists admin_profiles_set_updated_at on public.admin_profiles;
create trigger admin_profiles_set_updated_at
before update on public.admin_profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_admin_applicant()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.admin_profiles (user_id, email, display_name, reason)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    coalesce(new.raw_user_meta_data ->> 'admin_reason', '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_admin_applicant();

-- 若執行本檔前已有 Auth 使用者，也補上待審核資料。
insert into public.admin_profiles (user_id, email, display_name, reason)
select
  id,
  coalesce(email, ''),
  coalesce(raw_user_meta_data ->> 'display_name', ''),
  coalesce(raw_user_meta_data ->> 'admin_reason', '')
from auth.users
on conflict (user_id) do nothing;

create or replace function public.is_approved_admin(check_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admin_profiles
    where user_id = check_user_id and status = 'approved'
  );
$$;

alter table public.admin_profiles enable row level security;
alter table public.products enable row level security;
alter table public.package_presets enable row level security;
alter table public.package_preset_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Applicants can read own profile" on public.admin_profiles;
create policy "Applicants can read own profile"
on public.admin_profiles for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Admins can read all profiles" on public.admin_profiles;
create policy "Admins can read all profiles"
on public.admin_profiles for select to authenticated
using ((select public.is_approved_admin()));

drop policy if exists "Public can read active products" on public.products;
create policy "Public can read active products"
on public.products for select to anon, authenticated
using (active = true);

drop policy if exists "Admins can read all products" on public.products;
create policy "Admins can read all products"
on public.products for select to authenticated
using ((select public.is_approved_admin()));

drop policy if exists "Admins can insert products" on public.products;
create policy "Admins can insert products"
on public.products for insert to authenticated
with check ((select public.is_approved_admin()));

drop policy if exists "Admins can update products" on public.products;
create policy "Admins can update products"
on public.products for update to authenticated
using ((select public.is_approved_admin()))
with check ((select public.is_approved_admin()));

drop policy if exists "Admins can delete products" on public.products;
create policy "Admins can delete products"
on public.products for delete to authenticated
using ((select public.is_approved_admin()));

drop policy if exists "Public can read active package presets" on public.package_presets;
create policy "Public can read active package presets"
on public.package_presets for select to anon, authenticated
using (active = true);

drop policy if exists "Admins can read all package presets" on public.package_presets;
create policy "Admins can read all package presets"
on public.package_presets for select to authenticated
using ((select public.is_approved_admin()));

drop policy if exists "Public can read active package items" on public.package_preset_items;
create policy "Public can read active package items"
on public.package_preset_items for select to anon, authenticated
using (
  exists (
    select 1
    from public.package_presets preset
    join public.products product on product.id = package_preset_items.product_id
    where preset.id = package_preset_items.package_id
      and preset.active = true
      and product.active = true
  )
);

drop policy if exists "Admins can read all package items" on public.package_preset_items;
create policy "Admins can read all package items"
on public.package_preset_items for select to authenticated
using ((select public.is_approved_admin()));

drop policy if exists "Admins can read orders" on public.orders;
create policy "Admins can read orders"
on public.orders for select to authenticated
using ((select public.is_approved_admin()));

drop policy if exists "Admins can delete orders" on public.orders;
create policy "Admins can delete orders"
on public.orders for delete to authenticated
using ((select public.is_approved_admin()));

drop policy if exists "Admins can read order items" on public.order_items;
create policy "Admins can read order items"
on public.order_items for select to authenticated
using ((select public.is_approved_admin()));

create or replace function public.save_package_presets(p_items_6000 jsonb, p_items_7000 jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  preset record;
  items jsonb;
  item jsonb;
  item_product_id uuid;
  item_quantity integer;
  item_total integer;
  seen_product_ids uuid[];
begin
  if not public.is_approved_admin(auth.uid()) then
    raise exception '只有已核准的管理者可以設定套餐';
  end if;

  for preset in
    select id, price from public.package_presets where price in (6000, 7000)
    order by price for update
  loop
    items := case preset.price when 6000 then p_items_6000 else p_items_7000 end;
    if jsonb_typeof(items) is distinct from 'array' then
      raise exception '套餐品項格式不正確';
    end if;
    if jsonb_array_length(items) > 100 then
      raise exception '每種套餐最多可包含 100 道菜色';
    end if;

    delete from public.package_preset_items as preset_item
    using public.products as product
    where preset_item.package_id = preset.id
      and product.id = preset_item.product_id
      and product.active = true;

    item_total := 0;
    seen_product_ids := '{}';
    for item in select value from jsonb_array_elements(items)
    loop
      item_product_id := (item ->> 'product_id')::uuid;
      item_quantity := (item ->> 'quantity')::integer;
      if item_quantity is null or item_quantity not between 1 and 100000 then
        raise exception '套餐菜色數量必須介於 1 與 100,000';
      end if;
      if item_product_id = any(seen_product_ids) then
        raise exception '同一套餐不可重複相同菜色';
      end if;
      if not exists (select 1 from public.products where id = item_product_id and active = true) then
        raise exception '套餐菜色不存在或已停用';
      end if;
      seen_product_ids := array_append(seen_product_ids, item_product_id);
      item_total := item_total + item_quantity;
      if item_total > 100000 then
        raise exception '每種套餐的份數總計不能超過 100,000';
      end if;
      insert into public.package_preset_items (package_id, product_id, quantity)
      values (preset.id, item_product_id, item_quantity);
    end loop;
  end loop;
end;
$$;

create or replace function public.submit_order(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_order_id uuid;
  order_address text := trim(coalesce(p_customer_address, ''));
  item jsonb;
  item_product_id uuid;
  item_quantity integer;
  item_product_name text;
  item_total integer := 0;
  seen_product_ids uuid[] := '{}';
begin
  if char_length(trim(coalesce(p_customer_name, ''))) not between 1 and 100 then
    raise exception '訂購人名稱格式不正確';
  end if;
  if char_length(trim(coalesce(p_customer_phone, ''))) not between 1 and 30 then
    raise exception '訂購人電話格式不正確';
  end if;
  if char_length(order_address) > 300 then
    raise exception '訂購人地址不可超過 300 個字元';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception '訂購品項格式不正確';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    item_product_id := (item ->> 'product_id')::uuid;
    item_quantity := (item ->> 'qty')::integer;
    if item_quantity <= 0 or item_quantity > 100000 then
      raise exception '品項數量格式不正確';
    end if;
    if item_product_id = any(seen_product_ids) then
      raise exception '訂購品項不可重複';
    end if;
    select name into item_product_name
    from public.products
    where id = item_product_id and active = true;
    if item_product_name is null then
      raise exception '訂購品項不存在或已停用';
    end if;
    seen_product_ids := array_append(seen_product_ids, item_product_id);
    item_total := item_total + item_quantity;
  end loop;

  if item_total <= 0 or item_total > 100000 then
    raise exception '訂購總數量格式不正確';
  end if;

  insert into public.orders (customer_name, customer_phone, customer_address, total)
  values (trim(p_customer_name), trim(p_customer_phone), order_address, item_total)
  returning id into new_order_id;

  for item in select value from jsonb_array_elements(p_items)
  loop
    item_product_id := (item ->> 'product_id')::uuid;
    item_quantity := (item ->> 'qty')::integer;
    select name into item_product_name from public.products where id = item_product_id;
    insert into public.order_items (order_id, product_id, product_name, quantity)
    values (new_order_id, item_product_id, item_product_name, item_quantity);
  end loop;

  return new_order_id;
end;
$$;

create or replace function public.submit_order_with_package(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_package_price integer,
  p_package_customized boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_order_id uuid;
begin
  if p_package_price not in (6000, 7000) then
    raise exception '套餐價位不正確';
  end if;

  new_order_id := public.submit_order(p_customer_name, p_customer_phone, p_customer_address, p_items);
  if p_package_price is not null then
    update public.orders
    set package_price = p_package_price,
        package_customized = coalesce(p_package_customized, false)
    where id = new_order_id;
  end if;

  return new_order_id;
end;
$$;

create or replace function public.submit_order_for_date(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_package_price integer,
  p_package_customized boolean,
  p_order_date date
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_order_id uuid;
begin
  if p_order_date is null or p_order_date not between date '2027-02-01' and date '2027-02-15' then
    raise exception '訂購日期限 2027 年 2 月 1 日至 2 月 15 日';
  end if;

  new_order_id := public.submit_order_with_package(
    p_customer_name, p_customer_phone, p_customer_address, p_items, p_package_price, p_package_customized
  );
  update public.orders set order_date = p_order_date where id = new_order_id;
  return new_order_id;
end;
$$;

create or replace function public.submit_order_for_meal(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_package_price integer,
  p_package_customized boolean,
  p_order_date date,
  p_meal_period text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_order_id uuid;
begin
  if p_meal_period is null or p_meal_period not in ('lunch', 'dinner') then
    raise exception '請選擇中午或晚上';
  end if;

  new_order_id := public.submit_order_for_date(
    p_customer_name, p_customer_phone, p_customer_address, p_items,
    p_package_price, p_package_customized, p_order_date
  );
  update public.orders set meal_period = p_meal_period where id = new_order_id;
  return new_order_id;
end;
$$;

create or replace function public.submit_order_for_meal_with_package_count(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_package_price integer,
  p_package_customized boolean,
  p_package_count integer,
  p_order_date date,
  p_meal_period text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_order_id uuid;
begin
  if p_package_price is null and p_package_count is not null then
    raise exception '未選套餐時不能輸入套餐套數';
  end if;
  if p_package_price is not null and (p_package_count is null or p_package_count not between 1 and 100000) then
    raise exception '套餐套數請輸入有效的整數';
  end if;

  new_order_id := public.submit_order_for_meal(
    p_customer_name, p_customer_phone, p_customer_address, p_items,
    p_package_price, p_package_customized, p_order_date, p_meal_period
  );
  if p_package_count is not null then
    update public.orders set package_count = p_package_count where id = new_order_id;
  end if;
  return new_order_id;
end;
$$;

create or replace function public.review_admin_application(p_user_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_approved_admin(auth.uid()) then
    raise exception '只有已核准的管理者可以審核申請';
  end if;
  if p_status not in ('approved', 'rejected') then
    raise exception '審核狀態不正確';
  end if;
  if p_user_id = auth.uid() and p_status <> 'approved' then
    raise exception '不可取消自己的管理權限';
  end if;

  update public.admin_profiles
  set status = p_status, reviewed_by = auth.uid(), reviewed_at = now()
  where user_id = p_user_id;

  if not found then
    raise exception '找不到這份管理者申請';
  end if;
end;
$$;

create or replace function public.clear_all_orders()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_approved_admin(auth.uid()) then
    raise exception '只有已核准的管理者可以清除訂單';
  end if;
  delete from public.orders where created_at <= statement_timestamp();
end;
$$;

revoke all on public.admin_profiles, public.products, public.package_presets, public.package_preset_items, public.orders, public.order_items from anon, authenticated;
grant select on public.products to anon, authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select on public.package_presets, public.package_preset_items to anon, authenticated;
grant select on public.admin_profiles to authenticated;
grant select, delete on public.orders to authenticated;
grant select on public.order_items to authenticated;

revoke all on function public.submit_order_with_package(text, text, text, jsonb, integer, boolean) from public, anon, authenticated;
revoke all on function public.submit_order(text, text, text, jsonb) from public;
revoke all on function public.save_package_presets(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.review_admin_application(uuid, text) from public;
revoke all on function public.clear_all_orders() from public, anon;
revoke all on function public.is_approved_admin(uuid) from public;
grant execute on function public.submit_order_with_package(text, text, text, jsonb, integer, boolean) to anon, authenticated;
grant execute on function public.submit_order(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.save_package_presets(jsonb, jsonb) to authenticated;
grant execute on function public.review_admin_application(uuid, text) to authenticated;
grant execute on function public.clear_all_orders() to authenticated;
grant execute on function public.is_approved_admin(uuid) to anon, authenticated;
revoke all on function public.submit_order_for_date(text, text, text, jsonb, integer, boolean, date) from public, anon, authenticated;
grant execute on function public.submit_order_for_date(text, text, text, jsonb, integer, boolean, date) to anon, authenticated;
revoke all on function public.submit_order_for_meal(text, text, text, jsonb, integer, boolean, date, text) from public, anon, authenticated;
grant execute on function public.submit_order_for_meal(text, text, text, jsonb, integer, boolean, date, text) to anon, authenticated;
revoke all on function public.submit_order_for_meal_with_package_count(text, text, text, jsonb, integer, boolean, integer, date, text) from public, anon, authenticated;
grant execute on function public.submit_order_for_meal_with_package_count(text, text, text, jsonb, integer, boolean, integer, date, text) to anon, authenticated;

-- 首位管理者設定方式：
-- 1. 先從 admin.html 的「申請成為管理者」建立自己的帳號並完成信箱驗證。
-- 2. 再將下方信箱改成自己的信箱，取消註解並執行一次。
-- update public.admin_profiles set status = 'approved', reviewed_at = now()
-- where email = 'your-admin@example.com';
