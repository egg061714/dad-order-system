-- 已上線專案的套餐功能遷移
-- 建立共用品項對應的 6,000／7,000 元套餐，並保留既有訂單。

begin;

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

alter table public.orders add column if not exists package_price integer;
alter table public.orders add column if not exists package_customized boolean not null default false;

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

create index if not exists package_preset_items_product_id_idx
  on public.package_preset_items(product_id);

insert into public.package_presets (price, name)
values (6000, '6,000 元套餐'), (7000, '7,000 元套餐')
on conflict (price) do nothing;

drop trigger if exists package_presets_set_updated_at on public.package_presets;
create trigger package_presets_set_updated_at
before update on public.package_presets
for each row execute function public.set_updated_at();

drop trigger if exists package_preset_items_set_updated_at on public.package_preset_items;
create trigger package_preset_items_set_updated_at
before update on public.package_preset_items
for each row execute function public.set_updated_at();

alter table public.package_presets enable row level security;
alter table public.package_preset_items enable row level security;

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

revoke all on public.package_presets, public.package_preset_items from anon, authenticated;
grant select on public.package_presets, public.package_preset_items to anon, authenticated;

revoke all on function public.save_package_presets(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.submit_order_with_package(text, text, text, jsonb, integer, boolean) from public, anon, authenticated;
grant execute on function public.save_package_presets(jsonb, jsonb) to authenticated;
grant execute on function public.submit_order_with_package(text, text, text, jsonb, integer, boolean) to anon, authenticated;

commit;
