-- 春節訂購檔期僅接受 2027 年 2 月 1 日至 2 月 15 日，包含首尾兩天。

begin;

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

commit;
