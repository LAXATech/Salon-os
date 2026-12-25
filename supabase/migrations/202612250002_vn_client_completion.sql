-- VN Company completion migration:
-- 1. Global unique staff login_id + safe 2-field login resolver RPC
-- 2. Unique normalized customer phone per salon (when safe)
-- 3. Super Admin salon back-view inspection RPC (customers, services, history, payouts)
-- 4. Allow staff to read salons/services/customers strictly scoped to their salon while restricting writes

-- Global case-insensitive uniqueness for 2-field Staff Login (User ID + Password)
do $$
begin
  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and indexname = 'idx_salon_staff_credentials_login_id_global'
  ) then
    if not exists (
      select lower(login_id)
      from public.salon_staff_credentials
      group by lower(login_id)
      having count(*) > 1
    ) then
      create unique index idx_salon_staff_credentials_login_id_global
        on public.salon_staff_credentials (lower(login_id));
    end if;
  end if;
end $$;

-- Resolves an active staff User ID to its internal synthetic Auth email for 2-field sign-in
create or replace function public.resolve_staff_login_email(p_login_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  if p_login_id is null or length(trim(p_login_id)) < 3 then
    return null;
  end if;

  select c.synthetic_email
    into v_email
  from public.salon_staff_credentials c
  join public.salons s on s.id = c.salon_id
  where lower(c.login_id) = lower(trim(p_login_id))
    and c.is_active = true
    and s.status = 'active'
  limit 1;

  return v_email;
end;
$$;

grant execute on function public.resolve_staff_login_email(text) to anon, authenticated;

-- Deduplicate guard index for normalized customer phone numbers per salon (only when clean)
do $$
begin
  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and indexname = 'idx_customers_salon_phone_digits_unique'
  ) then
    if not exists (
      select salon_id, regexp_replace(phone, '\D', '', 'g')
      from public.customers
      where length(regexp_replace(phone, '\D', '', 'g')) >= 6
      group by salon_id, regexp_replace(phone, '\D', '', 'g')
      having count(*) > 1
    ) then
      create unique index idx_customers_salon_phone_digits_unique
        on public.customers (salon_id, regexp_replace(phone, '\D', '', 'g'))
        where length(regexp_replace(phone, '\D', '', 'g')) >= 6;
    end if;
  end if;
end $$;

-- Helper to enforce billing-only vs manager/owner access on daybook RPC
create or replace function public.get_daily_daybook(
  p_salon_id uuid,
  p_days integer default 30
)
returns table (
  day date,
  bill_count integer,
  gross_sales numeric,
  cash_collected numeric,
  upi_collected numeric,
  card_collected numeric,
  total_collected numeric,
  payout_total numeric,
  net_cash_flow numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_features text[];
  v_is_owner_or_mgr boolean;
begin
  if not (public.has_salon_access(p_salon_id) or public.is_platform_admin()) then
    raise exception 'Not authorized to view daybook for this salon';
  end if;

  if not public.is_platform_admin() then
    select
      su.role in ('salon_owner'::public.salon_role, 'salon_manager'::public.salon_role),
      su.granted_features
    into v_is_owner_or_mgr, v_features
    from public.salon_users su
    where su.salon_id = p_salon_id
      and su.user_id = auth.uid()
      and su.is_active = true
    limit 1;

    if not coalesce(v_is_owner_or_mgr, false)
       and not ('daybook' = any(coalesce(v_features, array[]::text[])) or 'reports' = any(coalesce(v_features, array[]::text[]))) then
      raise exception 'Daybook access is restricted to owners and permitted staff';
    end if;
  end if;

  return query
  with days as (
    select generate_series(
      current_date - greatest(1, least(365, p_days)) + 1,
      current_date,
      interval '1 day'
    )::date as d
  ),
  daily_bills as (
    select
      b.created_at::date as d,
      count(*)::integer as bill_count,
      coalesce(sum(b.total_amount), 0)::numeric as gross_sales
    from public.bills b
    where b.salon_id = p_salon_id
      and b.status = 'completed'
      and b.created_at::date >= current_date - greatest(1, least(365, p_days)) + 1
    group by b.created_at::date
  ),
  daily_payments as (
    select
      p.paid_at::date as d,
      coalesce(sum(case when p.method = 'cash' then p.amount else 0 end), 0)::numeric as cash_collected,
      coalesce(sum(case when p.method = 'upi' then p.amount else 0 end), 0)::numeric as upi_collected,
      coalesce(sum(case when p.method = 'card' then p.amount else 0 end), 0)::numeric as card_collected,
      coalesce(sum(p.amount), 0)::numeric as total_collected
    from public.payments p
    join public.bills b on b.id = p.bill_id
    where b.salon_id = p_salon_id
      and b.status = 'completed'
      and p.paid_at::date >= current_date - greatest(1, least(365, p_days)) + 1
    group by p.paid_at::date
  ),
  daily_payouts as (
    select
      sp.payout_date as d,
      coalesce(sum(sp.amount), 0)::numeric as payout_total
    from public.staff_payouts sp
    where sp.salon_id = p_salon_id
      and sp.payout_date >= current_date - greatest(1, least(365, p_days)) + 1
    group by sp.payout_date
  )
  select
    days.d as day,
    coalesce(db.bill_count, 0) as bill_count,
    coalesce(db.gross_sales, 0) as gross_sales,
    coalesce(dp.cash_collected, 0) as cash_collected,
    coalesce(dp.upi_collected, 0) as upi_collected,
    coalesce(dp.card_collected, 0) as card_collected,
    coalesce(dp.total_collected, 0) as total_collected,
    coalesce(po.payout_total, 0) as payout_total,
    (coalesce(dp.total_collected, 0) - coalesce(po.payout_total, 0))::numeric as net_cash_flow
  from days
  left join daily_bills db on db.d = days.d
  left join daily_payments dp on dp.d = days.d
  left join daily_payouts po on po.d = days.d
  where coalesce(db.bill_count, 0) > 0
     or coalesce(dp.total_collected, 0) > 0
     or coalesce(po.payout_total, 0) > 0
  order by days.d desc;
end;
$$;

-- VN Company Super Admin back-view inspection RPC for any salon
create or replace function public.get_salon_inspection(p_salon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_salon jsonb;
  v_customer_count integer;
  v_bill_count integer;
  v_total_revenue numeric;
  v_total_payouts numeric;
  v_customers jsonb;
  v_services jsonb;
  v_recent_bills jsonb;
  v_staff_logins jsonb;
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

  return jsonb_build_object(
    'salon', v_salon,
    'customer_count', v_customer_count,
    'bill_count', v_bill_count,
    'total_revenue', v_total_revenue,
    'total_payouts', v_total_payouts,
    'customers', v_customers,
    'services', v_services,
    'recent_bills', v_recent_bills,
    'staff_logins', v_staff_logins
  );
end;
$$;

grant execute on function public.get_salon_inspection(uuid) to authenticated;
