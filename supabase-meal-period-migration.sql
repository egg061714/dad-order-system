-- 新增中午／晚上餐期，舊訂單仍可列在未指定餐期。

begin;

alter table public.orders add column if not exists meal_period text check (meal_period in ('lunch', 'dinner'));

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

revoke all on function public.submit_order_for_meal(text, text, text, jsonb, integer, boolean, date, text) from public, anon, authenticated;
grant execute on function public.submit_order_for_meal(text, text, text, jsonb, integer, boolean, date, text) to anon, authenticated;

commit;
