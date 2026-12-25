-- VN Client Plan Fixes:
-- 1. Fix create_catalog_bill to honor p_apply_tax (zeroes tax server-side when Tax toggle is OFF)
-- 2. Extend get_salon_inspection with owner profile, 30-day daybook (collections + payouts), and payouts list
-- 3. Allow staff explicitly granted the 'services' feature to manage service categories and services

-- 1. Replace 8-arg create_catalog_bill with 9-arg tax-aware signature (avoids ambiguous overload)
drop function if exists public.create_catalog_bill(uuid,uuid,jsonb,jsonb,text,numeric,text,text);

create or replace function public.create_catalog_bill(
  p_salon_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_discount_type text default 'fixed',
  p_discount_value numeric default 0,
  p_notes text default '',
  p_idempotency_key text default null,
  p_apply_tax boolean default null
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
  v_apply_tax boolean;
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

  if p_apply_tax is null then
    select coalesce(s.default_tax_enabled, false)
      into v_apply_tax
    from public.salons s
    where s.id = p_salon_id;
    v_apply_tax := coalesce(v_apply_tax, false);
  else
    v_apply_tax := p_apply_tax;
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
      v_tax_rate := case when v_apply_tax then v_product.tax_rate else 0 end;
    else
      select * into v_service from public.services
        where id = (v_item ->> 'service_id')::uuid and salon_id = p_salon_id and is_active;
      v_unit_price := v_service.price;
      v_unit_cost := 0;
      v_tax_rate := case when v_apply_tax then v_service.tax_rate else 0 end;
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
      v_tax_rate := case when v_apply_tax then v_product.tax_rate else 0 end;
      v_name := v_product.name;
    else
      select * into v_service from public.services
        where id = (v_item ->> 'service_id')::uuid and salon_id = p_salon_id and is_active;
      v_unit_price := v_service.price;
      v_unit_cost := 0;
      v_tax_rate := case when v_apply_tax then v_service.tax_rate else 0 end;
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

revoke all on function public.create_catalog_bill(uuid,uuid,jsonb,jsonb,text,numeric,text,text,boolean) from public, anon;
grant execute on function public.create_catalog_bill(uuid,uuid,jsonb,jsonb,text,numeric,text,text,boolean) to authenticated;

-- 2. Extend VN Company Super Admin salon back-view inspection RPC with owner, daybook, and payouts
create or replace function public.get_salon_inspection(p_salon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_salon jsonb;
  v_owner jsonb;
  v_customer_count integer;
  v_bill_count integer;
  v_total_revenue numeric;
  v_total_payouts numeric;
  v_customers jsonb;
  v_services jsonb;
  v_recent_bills jsonb;
  v_staff_logins jsonb;
  v_daybook jsonb;
  v_payouts jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Only VN Company Super Admin can inspect salons';
  end if;

  select to_jsonb(s) into v_salon
  from public.salons s
  where s.id = p_salon_id;

  if v_salon is null then
    raise exception 'Salon not found';
  end if;

  select jsonb_build_object(
    'user_id', p.id,
    'full_name', coalesce(p.full_name, ''),
    'email', coalesce(p.email, ''),
    'phone', coalesce(p.phone, '')
  )
    into v_owner
  from public.salon_users su
  join public.profiles p on p.id = su.user_id
  where su.salon_id = p_salon_id
    and su.role = 'salon_owner'::public.salon_role
    and su.is_active = true
  order by su.created_at asc
  limit 1;

  select count(*)::integer into v_customer_count
  from public.customers c
  where c.salon_id = p_salon_id;

  select count(*)::integer, coalesce(sum(b.total_amount), 0)::numeric
    into v_bill_count, v_total_revenue
  from public.bills b
  where b.salon_id = p_salon_id and b.status = 'completed';

  select coalesce(sum(sp.amount), 0)::numeric into v_total_payouts
  from public.staff_payouts sp
  where sp.salon_id = p_salon_id;

  select coalesce(jsonb_agg(row_data order by last_visit_at desc nulls last, created_at desc), '[]'::jsonb)
    into v_customers
  from (
    select
      c.id,
      c.full_name,
      c.phone,
      c.email,
      c.total_visits,
      c.total_spent,
      c.last_visit_at,
      c.created_at
    from public.customers c
    where c.salon_id = p_salon_id
    order by c.last_visit_at desc nulls last, c.created_at desc
    limit 200
  ) row_data;

  select coalesce(jsonb_agg(svc_row order by revenue desc), '[]'::jsonb)
    into v_services
  from (
    select
      bi.item_name,
      sum(bi.quantity)::numeric as count,
      sum(bi.line_total)::numeric as revenue
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    where b.salon_id = p_salon_id and b.status = 'completed'
    group by bi.item_name
    order by sum(bi.line_total) desc
    limit 100
  ) svc_row;

  select coalesce(jsonb_agg(bill_row order by created_at desc), '[]'::jsonb)
    into v_recent_bills
  from (
    select
      b.id,
      b.customer_id,
      b.invoice_number,
      b.total_amount,
      b.paid_amount,
      b.due_amount,
      b.payment_status,
      b.created_at,
      coalesce(c.full_name, 'Walk-in customer') as customer_name,
      coalesce(c.phone, '') as customer_phone,
      coalesce(
        (select string_agg(bi.item_name || case when bi.quantity > 1 then ' x' || bi.quantity::text else '' end, ', ')
         from public.bill_items bi where bi.bill_id = b.id),
        ''
      ) as items_summary
    from public.bills b
    left join public.customers c on c.id = b.customer_id
    where b.salon_id = p_salon_id and b.status = 'completed'
    order by b.created_at desc
    limit 100
  ) bill_row;

  select coalesce(jsonb_agg(st_row order by created_at desc), '[]'::jsonb)
    into v_staff_logins
  from (
    select
      sc.id,
      sc.display_name,
      sc.login_id,
      sc.allowed_features,
      sc.is_active,
      sc.created_at
    from public.salon_staff_credentials sc
    where sc.salon_id = p_salon_id
    order by sc.created_at desc
  ) st_row;

  select coalesce(jsonb_agg(db_row order by day desc), '[]'::jsonb)
    into v_daybook
  from (
    select * from public.get_daily_daybook(p_salon_id, 30)
  ) db_row;

  select coalesce(jsonb_agg(po_row order by payout_date desc, created_at desc), '[]'::jsonb)
    into v_payouts
  from (
    select
      sp.id,
      sp.staff_name,
      sp.payout_date,
      sp.amount,
      sp.method,
      sp.notes,
      sp.created_at
    from public.staff_payouts sp
    where sp.salon_id = p_salon_id
    order by sp.payout_date desc, sp.created_at desc
    limit 60
  ) po_row;

  return jsonb_build_object(
    'salon', v_salon,
    'owner', v_owner,
    'customer_count', v_customer_count,
    'bill_count', v_bill_count,
    'total_revenue', v_total_revenue,
    'total_payouts', v_total_payouts,
    'customers', v_customers,
    'services', v_services,
    'recent_bills', v_recent_bills,
    'staff_logins', v_staff_logins,
    'daybook', v_daybook,
    'payouts', v_payouts
  );
end;
$$;

grant execute on function public.get_salon_inspection(uuid) to authenticated;

-- 3. Allow staff explicitly granted the 'services' feature to manage categories & services
drop policy if exists "Staff with services feature manage service categories" on public.service_categories;
create policy "Staff with services feature manage service categories" on public.service_categories
  for all to authenticated
  using (
    exists (
      select 1 from public.salon_users su
      where su.salon_id = service_categories.salon_id
        and su.user_id = auth.uid()
        and su.is_active = true
        and 'services' = any(coalesce(su.granted_features, array[]::text[]))
    )
  )
  with check (
    exists (
      select 1 from public.salon_users su
      where su.salon_id = service_categories.salon_id
        and su.user_id = auth.uid()
        and su.is_active = true
        and 'services' = any(coalesce(su.granted_features, array[]::text[]))
    )
  );

drop policy if exists "Staff with services feature manage services" on public.services;
create policy "Staff with services feature manage services" on public.services
  for all to authenticated
  using (
    exists (
      select 1 from public.salon_users su
      where su.salon_id = services.salon_id
        and su.user_id = auth.uid()
        and su.is_active = true
        and 'services' = any(coalesce(su.granted_features, array[]::text[]))
    )
  )
  with check (
    exists (
      select 1 from public.salon_users su
      where su.salon_id = services.salon_id
        and su.user_id = auth.uid()
        and su.is_active = true
        and 'services' = any(coalesce(su.granted_features, array[]::text[]))
    )
  );
