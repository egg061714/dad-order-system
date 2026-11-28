-- 新增訂購日期，保留既有訂單與下單介面的相容性。
-- 舊訂單若沒有訂購日期，後台會使用台灣時間的建立日期。

begin;

alter table public.orders add column if not exists order_date date;
alter table public.orders alter column order_date set default ((now() at time zone 'Asia/Taipei')::date);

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
  if p_order_date is null or p_order_date not between date '1900-01-01' and date '9999-12-31' then
    raise exception '請選擇有效的訂購日期';
  end if;

  new_order_id := public.submit_order_with_package(
    p_customer_name, p_customer_phone, p_customer_address, p_items, p_package_price, p_package_customized
  );
  update public.orders set order_date = p_order_date where id = new_order_id;
  return new_order_id;
end;
$$;

revoke all on function public.submit_order_for_date(text, text, text, jsonb, integer, boolean, date) from public, anon, authenticated;
grant execute on function public.submit_order_for_date(text, text, text, jsonb, integer, boolean, date) to anon, authenticated;

commit;
