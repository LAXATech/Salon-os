-- Support fractional product quantities and atomically update inventory at checkout.
alter table public.bill_items
  alter column quantity type numeric(12,3) using quantity::numeric;
alter table public.bill_items
  add column if not exists returned_quantity numeric(12,3) not null default 0;
alter table public.bill_items
  add column if not exists unit_cost numeric(12,2) not null default 0;
alter table public.bill_items
  add constraint bill_items_returned_quantity_check
  check (returned_quantity >= 0 and returned_quantity <= quantity);
alter table public.bill_items
  add constraint bill_items_unit_cost_check check (unit_cost >= 0);

create table if not exists public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  bill_id uuid not null,
  refund_id uuid not null references public.refunds(id),
  amount numeric(12,2) not null check (amount > 0),
  reason text not null check (length(trim(reason)) >= 2),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (bill_id, salon_id) references public.bills(id, salon_id)
);

create table if not exists public.sale_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null,
  salon_id uuid not null references public.salons(id) on delete cascade,
  bill_item_id uuid not null references public.bill_items(id),
  product_id uuid not null,
  quantity numeric(12,3) not null check (quantity > 0),
  refund_amount numeric(12,2) not null check (refund_amount > 0),
  foreign key (return_id, salon_id) references public.sale_returns(id, salon_id) on delete cascade,
  foreign key (product_id, salon_id) references public.products(id, salon_id)
);

create index if not exists sale_returns_bill_idx on public.sale_returns(salon_id, bill_id, created_at desc);
create index if not exists sale_return_items_bill_item_idx on public.sale_return_items(bill_item_id);

alter table public.sale_returns enable row level security;
alter table public.sale_return_items enable row level security;
create policy "Salon members read sale returns" on public.sale_returns
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read sale return items" on public.sale_return_items
  for select to authenticated using (public.has_salon_access(salon_id));
grant select on public.sale_returns, public.sale_return_items to authenticated;

create or replace function public.create_catalog_bill(
  p_salon_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_discount_type text default 'fixed',
  p_discount_value numeric default 0,
  p_notes text default '',
  p_idempotency_key text default null
)
returns public.bills language plpgsql security definer set search_path = '' as $$
declare
  v_existing public.bills;
  v_bill public.bills;
  v_seq bigint;
  v_invoice_no text;
  v_item jsonb;
  v_pay jsonb;
  v_product public.products;
  v_service public.services;
  v_product_id uuid;
  v_kind text;
  v_name text;
  v_qty numeric(12,3);
  v_unit_price numeric(12,2);
  v_unit_cost numeric(12,2);
  v_tax_rate numeric(5,2);
  v_line_sub numeric(12,2);
  v_line_tax numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_discount_amount numeric(12,2) := 0;
  v_tax_amount numeric(12,2) := 0;
  v_total_amount numeric(12,2);
  v_paid_amount numeric(12,2) := 0;
  v_due_amount numeric(12,2);
  v_discount_ratio numeric := 1;
  v_payment_status text;
  v_requested numeric(12,3);
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not public.has_salon_permission(p_salon_id, 'billing.create') then
    raise exception 'Permission denied for billing' using errcode = '42501';
  end if;
  if p_discount_type not in ('fixed', 'percent') then
    raise exception 'Invalid discount type' using errcode = '22023';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers c where c.id = p_customer_id and c.salon_id = p_salon_id
  ) then raise exception 'Customer does not belong to this salon' using errcode = '22023'; end if;
  if p_idempotency_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_salon_id::text || ':' || p_idempotency_key, 0));
    select * into v_existing from public.bills
      where salon_id = p_salon_id and idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one service or product is required' using errcode = '22023';
  end if;

  -- Lock product rows in a stable order and validate aggregate quantities before charging.
  for v_product_id in
    select distinct (value ->> 'product_id')::uuid
    from jsonb_array_elements(p_items)
    where coalesce(value ->> 'item_type', 'service') = 'product'
    order by 1
  loop
    select * into v_product from public.products
      where id = v_product_id and salon_id = p_salon_id and is_active for update;
    if not found then raise exception 'Product is unavailable in this salon' using errcode = '22023'; end if;
    select coalesce(sum((value ->> 'quantity')::numeric), 0) into v_requested
      from jsonb_array_elements(p_items)
      where coalesce(value ->> 'item_type', 'service') = 'product'
        and (value ->> 'product_id')::uuid = v_product_id;
    if v_requested <= 0 or v_product.stock_on_hand < v_requested then
      raise exception 'Insufficient stock for % (available: %)', v_product.name, v_product.stock_on_hand
        using errcode = '22023';
    end if;
  end loop;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::numeric, 0);
    v_kind := coalesce(v_item ->> 'item_type', 'service');
    if v_qty <= 0 or v_qty > 1000000 then raise exception 'Invalid item quantity' using errcode = '22023'; end if;
    if v_kind = 'product' then
      select * into v_product from public.products
        where id = (v_item ->> 'product_id')::uuid and salon_id = p_salon_id and is_active;
      if not found then raise exception 'Product is unavailable in this salon' using errcode = '22023'; end if;
      v_unit_price := v_product.sale_price;
      v_unit_cost := v_product.cost_price;
    elsif v_kind in ('service', 'combo') then
      if v_qty <> trunc(v_qty) then raise exception 'Service quantity must be a whole number' using errcode = '22023'; end if;
      select * into v_service from public.services
        where id = (v_item ->> 'service_id')::uuid and salon_id = p_salon_id and is_active;
      if not found then raise exception 'Service is unavailable in this salon' using errcode = '22023'; end if;
      v_unit_price := v_service.price;
      v_unit_cost := 0;
    else
      raise exception 'Invalid bill item type' using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + round(v_qty * v_unit_price, 2);
  end loop;

  if p_discount_type = 'percent' then
    v_discount_amount := round(v_subtotal * least(100, greatest(0, coalesce(p_discount_value, 0))) / 100, 2);
  else
    v_discount_amount := round(least(v_subtotal, greatest(0, coalesce(p_discount_value, 0))), 2);
  end if;
  if v_subtotal > 0 then v_discount_ratio := (v_subtotal - v_discount_amount) / v_subtotal; end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::numeric;
    v_kind := coalesce(v_item ->> 'item_type', 'service');
    if v_kind = 'product' then
      select * into v_product from public.products
        where id = (v_item ->> 'product_id')::uuid and salon_id = p_salon_id and is_active;
      v_unit_price := v_product.sale_price;
      v_unit_cost := v_product.cost_price;
      v_tax_rate := v_product.tax_rate;
    else
      select * into v_service from public.services
        where id = (v_item ->> 'service_id')::uuid and salon_id = p_salon_id and is_active;
      v_unit_price := v_service.price;
      v_unit_cost := 0;
      v_tax_rate := v_service.tax_rate;
    end if;
    v_line_sub := round(v_qty * v_unit_price * v_discount_ratio, 2);
    v_line_tax := round(v_line_sub * v_tax_rate / 100, 2);
    v_tax_amount := v_tax_amount + v_line_tax;
  end loop;
  v_total_amount := round(v_subtotal - v_discount_amount + v_tax_amount, 2);

  if p_payments is not null then
    for v_pay in select * from jsonb_array_elements(p_payments) loop
      v_paid_amount := v_paid_amount + round(greatest(0, coalesce((v_pay ->> 'amount')::numeric, 0)), 2);
    end loop;
  end if;
  if v_paid_amount > v_total_amount then
    raise exception 'Payments exceed the bill total' using errcode = '22023';
  end if;
  v_due_amount := greatest(0, round(v_total_amount - v_paid_amount, 2));
  v_payment_status := case when v_due_amount = 0 then 'paid' when v_paid_amount > 0 then 'partial' else 'due' end;

  insert into public.salon_invoice_sequences (salon_id, last_number)
  values (p_salon_id, 1)
  on conflict (salon_id) do update
    set last_number = public.salon_invoice_sequences.last_number + 1
  returning last_number into v_seq;
  v_invoice_no := 'INV-' || to_char(now(), 'YYYYMM') || '-' || lpad(v_seq::text, 4, '0');

  insert into public.bills (
    salon_id, customer_id, invoice_number, idempotency_key, subtotal, discount_type,
    discount_value, discount_amount, tax_amount, total_amount, paid_amount, due_amount,
    payment_status, status, notes, created_by
  ) values (
    p_salon_id, p_customer_id, v_invoice_no, p_idempotency_key, v_subtotal,
    coalesce(p_discount_type, 'fixed'), coalesce(p_discount_value, 0), v_discount_amount,
    v_tax_amount, v_total_amount, v_paid_amount, v_due_amount, v_payment_status,
    'completed', coalesce(p_notes, ''), auth.uid()
  ) returning * into v_bill;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::numeric;
    v_kind := coalesce(v_item ->> 'item_type', 'service');
    v_unit_price := 0;
    if v_kind = 'product' then
      select * into v_product from public.products
        where id = (v_item ->> 'product_id')::uuid and salon_id = p_salon_id and is_active;
      v_unit_price := v_product.sale_price;
      v_unit_cost := v_product.cost_price;
      v_tax_rate := v_product.tax_rate;
      v_name := v_product.name;
    else
      select * into v_service from public.services
        where id = (v_item ->> 'service_id')::uuid and salon_id = p_salon_id and is_active;
      v_unit_price := v_service.price;
      v_unit_cost := 0;
      v_tax_rate := v_service.tax_rate;
      v_name := v_service.name;
      if nullif(v_item ->> 'staff_id', '') is not null and not exists (
        select 1 from public.salon_users su where su.salon_id = p_salon_id
          and su.user_id = (v_item ->> 'staff_id')::uuid and su.is_active
      ) then raise exception 'Assigned staff member is not active in this salon'; end if;
    end if;
    v_line_sub := round(v_qty * v_unit_price * v_discount_ratio, 2);
    v_line_tax := round(v_line_sub * v_tax_rate / 100, 2);

    insert into public.bill_items (
      bill_id, salon_id, service_id, product_id, staff_id, item_name, item_type,
      quantity, unit_price, unit_cost, tax_rate, tax_amount, line_total
    ) values (
      v_bill.id, p_salon_id,
      case when v_kind = 'product' then null else (v_item ->> 'service_id')::uuid end,
      case when v_kind = 'product' then (v_item ->> 'product_id')::uuid else null end,
      nullif(v_item ->> 'staff_id', '')::uuid, v_name, v_kind,
      v_qty, v_unit_price, v_unit_cost, v_tax_rate, v_line_tax, v_line_sub + v_line_tax
    );

    if v_kind = 'product' then
      update public.products
        set stock_on_hand = stock_on_hand - v_qty, updated_at = now()
        where id = v_product.id and salon_id = p_salon_id;
      insert into public.stock_movements (
        salon_id, product_id, movement_type, quantity_change, unit_cost,
        reference_type, reference_id, reason, created_by
      ) values (
        p_salon_id, v_product.id, 'sale', -v_qty, v_product.cost_price,
        'bill', v_bill.id, 'Product sold', auth.uid()
      );
    end if;
  end loop;

  if p_payments is not null then
    for v_pay in select * from jsonb_array_elements(p_payments) loop
      if coalesce((v_pay ->> 'amount')::numeric, 0) > 0 then
        insert into public.payments (
          bill_id, salon_id, method, amount, reference_no, is_advance, received_by
        ) values (
          v_bill.id, p_salon_id, coalesce(v_pay ->> 'method', 'cash'),
          round((v_pay ->> 'amount')::numeric, 2), coalesce(v_pay ->> 'reference_no', ''),
          coalesce((v_pay ->> 'is_advance')::boolean, false), auth.uid()
        );
      end if;
    end loop;
  end if;

  if p_customer_id is not null then
    insert into public.customer_visits (salon_id, customer_id, bill_id, notes)
    values (p_salon_id, p_customer_id, v_bill.id, 'Bill ' || v_invoice_no);
    perform public.refresh_customer_metrics_and_categories(p_salon_id, p_customer_id);
  end if;
  return v_bill;
end;
$$;

create or replace function public.create_product_sales_return(
  p_bill_id uuid,
  p_items jsonb,
  p_method text,
  p_reason text
)
returns public.sale_returns language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_return public.sale_returns;
  v_refund public.refunds;
  v_item jsonb;
  v_bill_item public.bill_items;
  v_product public.products;
  v_product_id uuid;
  v_qty numeric(12,3);
  v_amount numeric(12,2);
  v_total numeric(12,2) := 0;
  v_paid_refundable numeric(12,2);
  v_already_returned numeric(12,3);
  v_next_refunded numeric(12,2);
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found then raise exception 'Bill not found' using errcode = 'P0002'; end if;
  if not public.has_salon_permission(v_bill.salon_id, 'billing.refund') then
    raise exception 'Permission denied for refunds' using errcode = '42501';
  end if;
  if p_method not in ('cash', 'upi', 'card') or length(trim(coalesce(p_reason, ''))) < 2
    or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Enter a valid product return, refund method, and reason' using errcode = '22023';
  end if;

  for v_product_id in
    select distinct bi.product_id
    from public.bill_items bi
    join jsonb_array_elements(p_items) request on bi.id = (request.value ->> 'bill_item_id')::uuid
    where bi.bill_id = v_bill.id and bi.salon_id = v_bill.salon_id
      and bi.item_type = 'product' and bi.product_id is not null
    order by bi.product_id
  loop
    select * into v_product from public.products
      where id = v_product_id and salon_id = v_bill.salon_id for update;
  end loop;

  for v_item in
    select jsonb_build_object(
      'bill_item_id', value ->> 'bill_item_id',
      'quantity', sum((value ->> 'quantity')::numeric)
    )
    from jsonb_array_elements(p_items)
    group by value ->> 'bill_item_id'
    order by value ->> 'bill_item_id'
  loop
    v_qty := coalesce((v_item ->> 'quantity')::numeric, 0);
    if v_qty <= 0 then raise exception 'Return quantity must be positive' using errcode = '22023'; end if;
    select * into v_bill_item from public.bill_items
      where id = (v_item ->> 'bill_item_id')::uuid and bill_id = v_bill.id
        and salon_id = v_bill.salon_id and item_type = 'product' and product_id is not null
      for update;
    if not found then raise exception 'Product line was not found on this bill' using errcode = '22023'; end if;
    v_already_returned := v_bill_item.returned_quantity;
    if v_already_returned + v_qty > v_bill_item.quantity then
      raise exception 'Return quantity exceeds the unreturned bill quantity' using errcode = '22023';
    end if;
    select * into v_product from public.products
      where id = v_bill_item.product_id and salon_id = v_bill.salon_id for update;
    v_amount := round(
      (v_bill_item.returned_quantity + v_qty) * v_bill_item.line_total / v_bill_item.quantity,
      2
    ) - coalesce((
      select sum(sri.refund_amount) from public.sale_return_items sri
      where sri.bill_item_id = v_bill_item.id
    ), 0);
    if v_amount <= 0 then
      raise exception 'Return value is below the minimum currency unit' using errcode = '22023';
    end if;
    update public.bill_items
      set returned_quantity = returned_quantity + v_qty
      where id = v_bill_item.id;
    v_total := v_total + v_amount;
  end loop;

  v_paid_refundable := greatest(0, v_bill.paid_amount - v_bill.refunded_amount);
  if v_total <= 0 or v_total > v_paid_refundable then
    raise exception 'Refund exceeds the amount paid on this bill' using errcode = '22023';
  end if;

  insert into public.refunds (bill_id, salon_id, amount, method, reason, refunded_by)
  values (v_bill.id, v_bill.salon_id, v_total, p_method, trim(p_reason), auth.uid())
  returning * into v_refund;
  insert into public.sale_returns (salon_id, bill_id, refund_id, amount, reason, created_by)
  values (v_bill.salon_id, v_bill.id, v_refund.id, v_total, trim(p_reason), auth.uid())
  returning * into v_return;

  for v_item in
    select jsonb_build_object(
      'bill_item_id', value ->> 'bill_item_id',
      'quantity', sum((value ->> 'quantity')::numeric)
    )
    from jsonb_array_elements(p_items)
    group by value ->> 'bill_item_id'
    order by value ->> 'bill_item_id'
  loop
    v_qty := (v_item ->> 'quantity')::numeric;
    select * into v_bill_item from public.bill_items
      where id = (v_item ->> 'bill_item_id')::uuid and bill_id = v_bill.id for update;
    select * into v_product from public.products where id = v_bill_item.product_id for update;
    v_amount := round(
      v_bill_item.returned_quantity * v_bill_item.line_total / v_bill_item.quantity,
      2
    ) - coalesce((
      select sum(sri.refund_amount) from public.sale_return_items sri
      where sri.bill_item_id = v_bill_item.id
    ), 0);
    update public.products
      set stock_on_hand = stock_on_hand + v_qty, updated_at = now()
      where id = v_product.id;
    insert into public.sale_return_items (
      return_id, salon_id, bill_item_id, product_id, quantity, refund_amount
    ) values (
      v_return.id, v_bill.salon_id, v_bill_item.id, v_product.id, v_qty, v_amount
    );
    insert into public.stock_movements (
      salon_id, product_id, movement_type, quantity_change, unit_cost,
      reference_type, reference_id, reason, created_by
    ) values (
      v_bill.salon_id, v_product.id, 'sale_return', v_qty, v_bill_item.unit_cost,
      'sale_return', v_return.id, trim(p_reason), auth.uid()
    );
  end loop;

  v_next_refunded := v_bill.refunded_amount + v_total;
  update public.bills
    set refunded_amount = v_next_refunded,
        payment_status = case when v_next_refunded >= v_bill.paid_amount
          then 'refunded' else 'partially_refunded' end
    where id = v_bill.id;
  if v_bill.customer_id is not null then
    perform public.refresh_customer_metrics_and_categories(v_bill.salon_id, v_bill.customer_id);
  end if;
  return v_return;
end;
$$;

revoke all on function public.create_catalog_bill(uuid,uuid,jsonb,jsonb,text,numeric,text,text) from public, anon;
grant execute on function public.create_catalog_bill(uuid,uuid,jsonb,jsonb,text,numeric,text,text) to authenticated;
revoke all on function public.create_product_sales_return(uuid,jsonb,text,text) from public, anon;
grant execute on function public.create_product_sales_return(uuid,jsonb,text,text) to authenticated;
