-- Premium Salon OS: Phase 3 — Smart Billing, Payment Ledger, Refunds, and Auto-Category Refresh

create table if not exists public.salon_invoice_sequences (
  salon_id uuid primary key references public.salons(id) on delete cascade,
  last_number bigint not null default 0
);

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  invoice_number text not null,
  idempotency_key text,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  discount_type text not null default 'fixed' check (discount_type in ('fixed', 'percent')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  due_amount numeric(12,2) not null default 0 check (due_amount >= 0),
  refunded_amount numeric(12,2) not null default 0 check (refunded_amount >= 0),
  payment_status text not null default 'paid' check (payment_status in ('paid', 'partial', 'due', 'refunded', 'partially_refunded')),
  status text not null default 'completed' check (status in ('completed', 'void')),
  notes text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (salon_id, invoice_number),
  unique (salon_id, idempotency_key)
);

create table if not exists public.bill_items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  salon_id uuid not null references public.salons(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  staff_id uuid references public.profiles(id) on delete set null,
  item_name text not null,
  item_type text not null default 'service' check (item_type in ('service', 'product', 'combo')),
  quantity integer not null default 1 check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  salon_id uuid not null references public.salons(id) on delete cascade,
  method text not null check (method in ('cash', 'upi', 'card', 'advance', 'due_settlement')),
  amount numeric(12,2) not null check (amount > 0),
  reference_no text not null default '',
  is_advance boolean not null default false,
  received_by uuid not null references public.profiles(id),
  paid_at timestamptz not null default now()
);

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  salon_id uuid not null references public.salons(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'upi', 'card')),
  reason text not null check (length(trim(reason)) >= 2),
  refunded_by uuid not null references public.profiles(id),
  refunded_at timestamptz not null default now()
);

create index if not exists bills_salon_created_idx on public.bills(salon_id, created_at desc);
create index if not exists bills_customer_idx on public.bills(customer_id, created_at desc);
create index if not exists bill_items_bill_idx on public.bill_items(bill_id);
create index if not exists bill_items_salon_service_idx on public.bill_items(salon_id, service_id);
create index if not exists payments_bill_idx on public.payments(bill_id);
create index if not exists payments_salon_paid_idx on public.payments(salon_id, paid_at desc);
create index if not exists refunds_bill_idx on public.refunds(bill_id);

alter table public.salon_invoice_sequences enable row level security;
alter table public.bills enable row level security;
alter table public.bill_items enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;

create policy "Salon members read bills" on public.bills
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read bill items" on public.bill_items
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read payments" on public.payments
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read refunds" on public.refunds
  for select to authenticated using (public.has_salon_access(salon_id));

-- Financial records are immutable from direct client writes; all writes go through RPCs.
grant select on public.bills, public.bill_items, public.payments, public.refunds to authenticated;

-- Helper: refresh customer spend, visits, and automatic categories from completed bills
create or replace function public.refresh_customer_metrics_and_categories(p_salon_id uuid, p_customer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_visits integer;
  v_last_visit timestamptz;
  v_net_spent numeric(12,2);
  v_recent_visits integer;
  v_cat_id uuid;
  v_service_names text;
begin
  if p_customer_id is null then return; end if;

  select
    count(*) filter (where status = 'completed'),
    max(created_at) filter (where status = 'completed'),
    coalesce(sum(greatest(0, paid_amount - refunded_amount)) filter (where status = 'completed'), 0)
  into v_visits, v_last_visit, v_net_spent
  from public.bills
  where salon_id = p_salon_id and customer_id = p_customer_id;

  update public.customers
  set total_visits = v_visits,
      last_visit_at = v_last_visit,
      total_spent = v_net_spent,
      updated_at = now()
  where id = p_customer_id and salon_id = p_salon_id;

  -- Clear system categories for this customer and recompute from bill_items
  delete from public.customer_category_members ccm
  using public.customer_categories cc
  where ccm.category_id = cc.id
    and cc.is_system = true
    and ccm.salon_id = p_salon_id
    and ccm.customer_id = p_customer_id;

  select coalesce(string_agg(lower(bi.item_name), ' | '), '')
  into v_service_names
  from public.bill_items bi
  join public.bills b on b.id = bi.bill_id
  where b.salon_id = p_salon_id and b.customer_id = p_customer_id and b.status = 'completed';

  -- Map service keywords to system categories
  for v_cat_id in
    select id from public.customer_categories
    where salon_id = p_salon_id and is_system = true and (
      (slug = 'haircut' and v_service_names ~ '(haircut|hair cut|trim|shave|beard)') or
      (slug = 'facial' and v_service_names ~ '(facial|cleanup|clean up)') or
      (slug = 'de-tan' and v_service_names ~ '(de-tan|detan|de tan|bleach)') or
      (slug = 'hair-spa' and v_service_names ~ '(hair spa|spa|keratin|smoothening)') or
      (slug = 'oil-massage' and v_service_names ~ '(massage|oil|champi)') or
      (slug = 'hair-colour' and v_service_names ~ '(colour|color|dye|highlights|global)')
    )
  loop
    insert into public.customer_category_members (category_id, customer_id, salon_id)
    values (v_cat_id, p_customer_id, p_salon_id)
    on conflict do nothing;
  end loop;

  -- Regular (>= 3 visits in 90 days)
  select count(*) into v_recent_visits
  from public.bills
  where salon_id = p_salon_id and customer_id = p_customer_id
    and status = 'completed' and created_at >= now() - interval '90 days';

  if v_recent_visits >= 3 then
    insert into public.customer_category_members (category_id, customer_id, salon_id)
    select id, p_customer_id, p_salon_id from public.customer_categories
    where salon_id = p_salon_id and slug = 'regular'
    on conflict do nothing;
  end if;

  -- Inactive (no visit in 60+ days)
  if v_last_visit is not null and v_last_visit < now() - interval '60 days' then
    insert into public.customer_category_members (category_id, customer_id, salon_id)
    select id, p_customer_id, p_salon_id from public.customer_categories
    where salon_id = p_salon_id and slug = 'inactive'
    on conflict do nothing;
  end if;
end;
$$;

-- Atomic bill creation RPC
-- p_items: jsonb array of { service_id, staff_id, item_name, item_type, quantity, unit_price, tax_rate }
-- p_payments: jsonb array of { method, amount, reference_no, is_advance }
create or replace function public.create_bill(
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
  v_subtotal numeric(12,2) := 0;
  v_discount_amount numeric(12,2) := 0;
  v_tax_amount numeric(12,2) := 0;
  v_total_amount numeric(12,2) := 0;
  v_paid_amount numeric(12,2) := 0;
  v_due_amount numeric(12,2) := 0;
  v_payment_status text;
  v_qty integer;
  v_unit_price numeric(12,2);
  v_tax_rate numeric(5,2);
  v_line_sub numeric(12,2);
  v_line_tax numeric(12,2);
  v_discount_ratio numeric := 1;
  v_service public.services;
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
  ) then
    raise exception 'Customer does not belong to this salon' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_salon_id::text || ':' || p_idempotency_key, 0));
    select * into v_existing from public.bills
    where salon_id = p_salon_id and idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one service or item is required' using errcode = '22023';
  end if;

  -- First pass: compute subtotal
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
    if v_qty < 1 or v_qty > 100 then raise exception 'Quantity must be between 1 and 100'; end if;
    select * into v_service from public.services
      where id = nullif(v_item ->> 'service_id', '')::uuid and salon_id = p_salon_id and is_active = true;
    if not found then raise exception 'Service is unavailable in this salon'; end if;
    v_unit_price := v_service.price;
    v_subtotal := v_subtotal + (v_qty * v_unit_price);
  end loop;

  if p_discount_type = 'percent' then
    v_discount_amount := round(v_subtotal * least(100, greatest(0, coalesce(p_discount_value, 0))) / 100.0, 2);
  else
    v_discount_amount := round(least(v_subtotal, greatest(0, coalesce(p_discount_value, 0))), 2);
  end if;

  if v_subtotal > 0 then
    v_discount_ratio := (v_subtotal - v_discount_amount) / v_subtotal;
  end if;

  -- Compute tax on discounted line amounts
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
    select * into v_service from public.services
      where id = nullif(v_item ->> 'service_id', '')::uuid and salon_id = p_salon_id and is_active = true;
    if not found then raise exception 'Service is unavailable in this salon'; end if;
    v_unit_price := v_service.price;
    v_tax_rate := v_service.tax_rate;
    v_line_sub := round((v_qty * v_unit_price) * v_discount_ratio, 2);
    v_line_tax := round(v_line_sub * v_tax_rate / 100.0, 2);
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

  if v_due_amount = 0 then
    v_payment_status := 'paid';
  elsif v_paid_amount > 0 then
    v_payment_status := 'partial';
  else
    v_payment_status := 'due';
  end if;

  -- Generate unique per-salon invoice number
  insert into public.salon_invoice_sequences (salon_id, last_number)
  values (p_salon_id, 1)
  on conflict (salon_id) do update
    set last_number = public.salon_invoice_sequences.last_number + 1
  returning last_number into v_seq;

  v_invoice_no := 'INV-' || to_char(now(), 'YYYYMM') || '-' || lpad(v_seq::text, 4, '0');

  insert into public.bills (
    salon_id, customer_id, invoice_number, idempotency_key,
    subtotal, discount_type, discount_value, discount_amount,
    tax_amount, total_amount, paid_amount, due_amount,
    payment_status, status, notes, created_by
  ) values (
    p_salon_id, p_customer_id, v_invoice_no, p_idempotency_key,
    v_subtotal, coalesce(p_discount_type, 'fixed'), coalesce(p_discount_value, 0), v_discount_amount,
    v_tax_amount, v_total_amount, v_paid_amount, v_due_amount,
    v_payment_status, 'completed', coalesce(p_notes, ''), auth.uid()
  ) returning * into v_bill;

  -- Insert bill items with historical price/tax snapshot
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 1);
    select * into v_service from public.services
      where id = nullif(v_item ->> 'service_id', '')::uuid and salon_id = p_salon_id and is_active = true;
    if not found then raise exception 'Service is unavailable in this salon'; end if;
    v_unit_price := v_service.price;
    v_tax_rate := v_service.tax_rate;
    if nullif(v_item ->> 'staff_id', '') is not null and not exists (
      select 1 from public.salon_users su where su.salon_id = p_salon_id
        and su.user_id = nullif(v_item ->> 'staff_id', '')::uuid and su.is_active
    ) then raise exception 'Assigned staff member is not active in this salon'; end if;
    v_line_sub := round((v_qty * v_unit_price) * v_discount_ratio, 2);
    v_line_tax := round(v_line_sub * v_tax_rate / 100.0, 2);

    insert into public.bill_items (
      bill_id, salon_id, service_id, staff_id, item_name, item_type,
      quantity, unit_price, tax_rate, tax_amount, line_total
    ) values (
      v_bill.id,
      p_salon_id,
      nullif(v_item ->> 'service_id', '')::uuid,
      nullif(v_item ->> 'staff_id', '')::uuid,
      v_service.name,
      'service',
      v_qty,
      v_unit_price,
      v_tax_rate,
      v_line_tax,
      v_line_sub + v_line_tax
    );
  end loop;

  -- Insert payments
  if p_payments is not null then
    for v_pay in select * from jsonb_array_elements(p_payments) loop
      if coalesce((v_pay ->> 'amount')::numeric, 0) > 0 then
        insert into public.payments (
          bill_id, salon_id, method, amount, reference_no, is_advance, received_by
        ) values (
          v_bill.id,
          p_salon_id,
          coalesce(v_pay ->> 'method', 'cash'),
          round((v_pay ->> 'amount')::numeric, 2),
          coalesce(v_pay ->> 'reference_no', ''),
          coalesce((v_pay ->> 'is_advance')::boolean, false),
          auth.uid()
        );
      end if;
    end loop;
  end if;

  -- Record visit and refresh CRM metrics + auto categories
  if p_customer_id is not null then
    insert into public.customer_visits (salon_id, customer_id, bill_id, notes)
    values (p_salon_id, p_customer_id, v_bill.id, 'Bill ' || v_invoice_no);

    perform public.refresh_customer_metrics_and_categories(p_salon_id, p_customer_id);
  end if;

  return v_bill;
end;
$$;

-- Record due payment against an existing bill
create or replace function public.record_bill_payment(
  p_bill_id uuid,
  p_method text,
  p_amount numeric,
  p_reference_no text default ''
)
returns public.bills language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_pay_amount numeric(12,2);
  v_new_paid numeric(12,2);
  v_new_due numeric(12,2);
  v_status text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found then raise exception 'Bill not found' using errcode = 'P0002'; end if;
  if not public.has_salon_permission(v_bill.salon_id, 'billing.create') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if v_bill.due_amount <= 0 then
    raise exception 'Bill has no remaining due amount' using errcode = '22023';
  end if;

  v_pay_amount := least(v_bill.due_amount, round(greatest(0, p_amount), 2));
  if v_pay_amount <= 0 then raise exception 'Payment amount must be positive' using errcode = '22023'; end if;

  insert into public.payments (bill_id, salon_id, method, amount, reference_no, received_by)
  values (v_bill.id, v_bill.salon_id, p_method, v_pay_amount, coalesce(p_reference_no, ''), auth.uid());

  v_new_paid := v_bill.paid_amount + v_pay_amount;
  v_new_due := greatest(0, v_bill.total_amount - v_new_paid);
  v_status := case when v_new_due = 0 then 'paid' else 'partial' end;

  update public.bills
  set paid_amount = v_new_paid, due_amount = v_new_due, payment_status = v_status
  where id = v_bill.id
  returning * into v_bill;

  if v_bill.customer_id is not null then
    perform public.refresh_customer_metrics_and_categories(v_bill.salon_id, v_bill.customer_id);
  end if;

  return v_bill;
end;
$$;

-- Refund RPC (records immutable refund row without erasing bill history)
create or replace function public.create_refund(
  p_bill_id uuid,
  p_amount numeric,
  p_method text,
  p_reason text
)
returns public.refunds language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_refund public.refunds;
  v_refundable numeric(12,2);
  v_amt numeric(12,2);
  v_new_refunded numeric(12,2);
  v_status text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found then raise exception 'Bill not found' using errcode = 'P0002'; end if;
  if not public.has_salon_permission(v_bill.salon_id, 'billing.refund') then
    raise exception 'Permission denied for refunds' using errcode = '42501';
  end if;

  v_refundable := greatest(0, v_bill.paid_amount - v_bill.refunded_amount);
  v_amt := round(greatest(0, p_amount), 2);
  if v_amt <= 0 or v_amt > v_refundable then
    raise exception 'Invalid refund amount (max refundable: %)', v_refundable using errcode = '22023';
  end if;

  insert into public.refunds (bill_id, salon_id, amount, method, reason, refunded_by)
  values (v_bill.id, v_bill.salon_id, v_amt, p_method, trim(p_reason), auth.uid())
  returning * into v_refund;

  v_new_refunded := v_bill.refunded_amount + v_amt;
  v_status := case when v_new_refunded >= v_bill.paid_amount then 'refunded' else 'partially_refunded' end;

  update public.bills
  set refunded_amount = v_new_refunded, payment_status = v_status
  where id = v_bill.id;

  if v_bill.customer_id is not null then
    perform public.refresh_customer_metrics_and_categories(v_bill.salon_id, v_bill.customer_id);
  end if;

  return v_refund;
end;
$$;

revoke all on function public.create_bill(uuid, uuid, jsonb, jsonb, text, numeric, text, text) from public, anon;
grant execute on function public.create_bill(uuid, uuid, jsonb, jsonb, text, numeric, text, text) to authenticated;
revoke all on function public.record_bill_payment(uuid, text, numeric, text) from public, anon;
grant execute on function public.record_bill_payment(uuid, text, numeric, text) to authenticated;
revoke all on function public.create_refund(uuid, numeric, text, text) from public, anon;
grant execute on function public.create_refund(uuid, numeric, text, text) to authenticated;
