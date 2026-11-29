-- 記錄每筆訂單的套餐套數。舊套餐訂單未記錄套數時，報表按一套統計。

begin;

alter table public.orders add column if not exists package_count integer
  check (package_count is null or (package_price is not null and package_count between 1 and 100000));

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

revoke all on function public.submit_order_for_meal_with_package_count(text, text, text, jsonb, integer, boolean, integer, date, text) from public, anon, authenticated;
grant execute on function public.submit_order_for_meal_with_package_count(text, text, text, jsonb, integer, boolean, integer, date, text) to anon, authenticated;

commit;
