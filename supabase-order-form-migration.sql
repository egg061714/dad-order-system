-- 讓訂購地址可留空，並更新清除訂單的管理者函式。
-- 本遷移不執行清除訂單函式。

begin;

alter table public.orders
  drop constraint if exists orders_customer_address_check,
  add constraint orders_customer_address_check
    check (char_length(trim(customer_address)) <= 300);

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

revoke all on function public.clear_all_orders() from public, anon;
grant execute on function public.clear_all_orders() to authenticated;

commit;
