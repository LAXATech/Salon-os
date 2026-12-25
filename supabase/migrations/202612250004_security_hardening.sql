-- Security Hardening Migration (C1, C4, H4, H6, M5)
-- 1. C1: Prevent non-platform-admins from reactivating suspended salons or changing status/company_id/feature_flags
-- 2. C4: Restrict salon-logos storage bucket MIME/size and scope writes to the owner's salon folder
-- 3. H4: Lock search_path = '' on newer SECURITY DEFINER functions and revoke public/anon execute where restricted
-- 4. H6: Revoke anon execute on resolve_staff_login_email (use rate-limited staff-login Edge Function instead)
-- 5. M5: Compute IST business date in daybook RPC

-- C1: Guard protected columns & suspended status on public.salons
create or replace function private.guard_salon_protected_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    if old.status <> 'active' then
      raise exception 'Salon is suspended and cannot be edited' using errcode = '42501';
    end if;
    if new.status is distinct from old.status
       or new.company_id is distinct from old.company_id
       or new.feature_flags is distinct from old.feature_flags then
      raise exception 'Only platform admins can change status, company, or feature flags' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.guard_salon_protected_columns() from public, anon, authenticated;

drop trigger if exists trg_guard_salon_protected_columns on public.salons;
create trigger trg_guard_salon_protected_columns
  before update on public.salons
  for each row execute function private.guard_salon_protected_columns();

-- C4: Restrict salon-logos bucket size/MIME and scope INSERT/UPDATE/DELETE to salon owner folder
update storage.buckets
  set file_size_limit = 2097152,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
  where id = 'salon-logos';

drop policy if exists "auth_upload_salon_logos" on storage.objects;
create policy "auth_upload_salon_logos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'salon-logos'
    and (
      public.is_platform_admin()
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and public.has_salon_role(
          ((storage.foldername(name))[1])::uuid,
          array['salon_owner'::public.salon_role]
        )
      )
    )
  );

drop policy if exists "auth_update_salon_logos" on storage.objects;
create policy "auth_update_salon_logos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'salon-logos'
    and (
      public.is_platform_admin()
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and public.has_salon_role(
          ((storage.foldername(name))[1])::uuid,
          array['salon_owner'::public.salon_role]
        )
      )
    )
  );

drop policy if exists "auth_delete_salon_logos" on storage.objects;
create policy "auth_delete_salon_logos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'salon-logos'
    and (
      public.is_platform_admin()
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and public.has_salon_role(
          ((storage.foldername(name))[1])::uuid,
          array['salon_owner'::public.salon_role]
        )
      )
    )
  );

-- H4 + H6: Lock search_path = '' and revoke anon access from staff email resolver
create or replace function public.resolve_staff_login_email(p_login_id text)
returns text
language plpgsql
security definer
set search_path = ''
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

revoke all on function public.resolve_staff_login_email(text) from public, anon, authenticated;
grant execute on function public.resolve_staff_login_email(text) to service_role;

-- H4 + M5: Lock search_path = '' and use IST business date in get_daily_daybook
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
set search_path = ''
as $$
declare
  v_features text[];
  v_is_owner_or_mgr boolean;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_start date := v_today - greatest(1, least(365, p_days)) + 1;
begin
  if not (public.has_salon_access(p_salon_id) or public.is_platform_admin()) then
    raise exception 'Not authorized to view daybook for this salon' using errcode = '42501';
  end if;

  if not public.is_platform_admin() then
    select
      su.role in ('salon_owner'::public.salon_role, 'salon_manager'::public.salon_role),
      su.granted_features
    into v_is_owner_or_mgr, v_features
    from public.salon_users su
    where su.salon_id = p_salon_id
      and su.user_id = (select auth.uid())
      and su.is_active = true
    limit 1;

    if not coalesce(v_is_owner_or_mgr, false)
       and not ('daybook' = any(coalesce(v_features, array[]::text[])) or 'reports' = any(coalesce(v_features, array[]::text[]))) then
      raise exception 'Daybook access is restricted to owners and permitted staff' using errcode = '42501';
    end if;
  end if;

  return query
  with days as (
    select generate_series(v_start, v_today, interval '1 day')::date as d
  ),
  daily_bills as (
    select
      (b.created_at at time zone 'Asia/Kolkata')::date as d,
      count(*)::integer as bill_count,
      coalesce(sum(b.total_amount), 0)::numeric as gross_sales
    from public.bills b
    where b.salon_id = p_salon_id
      and b.status = 'completed'
      and (b.created_at at time zone 'Asia/Kolkata')::date >= v_start
    group by (b.created_at at time zone 'Asia/Kolkata')::date
  ),
  daily_payments as (
    select
      (p.paid_at at time zone 'Asia/Kolkata')::date as d,
      coalesce(sum(case when p.method = 'cash' then p.amount else 0 end), 0)::numeric as cash_collected,
      coalesce(sum(case when p.method = 'upi' then p.amount else 0 end), 0)::numeric as upi_collected,
      coalesce(sum(case when p.method = 'card' then p.amount else 0 end), 0)::numeric as card_collected,
      coalesce(sum(p.amount), 0)::numeric as total_collected
    from public.payments p
    join public.bills b on b.id = p.bill_id
    where b.salon_id = p_salon_id
      and b.status = 'completed'
      and (p.paid_at at time zone 'Asia/Kolkata')::date >= v_start
    group by (p.paid_at at time zone 'Asia/Kolkata')::date
  ),
  daily_payouts as (
    select
      sp.payout_date as d,
      coalesce(sum(sp.amount), 0)::numeric as payout_total
    from public.staff_payouts sp
    where sp.salon_id = p_salon_id
      and sp.payout_date >= v_start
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

revoke all on function public.get_daily_daybook(uuid, integer) from public, anon;
grant execute on function public.get_daily_daybook(uuid, integer) to authenticated;

-- H4: Lock search_path = '' on get_salon_inspection
create or replace function public.get_salon_inspection(p_salon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
    raise exception 'Only VN Company Super Admin can inspect salons' using errcode = '42501';
  end if;

  select to_jsonb(s) into v_salon
  from public.salons s
  where s.id = p_salon_id;

  if v_salon is null then
    raise exception 'Salon not found' using errcode = 'P0002';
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

revoke all on function public.get_salon_inspection(uuid) from public, anon;
grant execute on function public.get_salon_inspection(uuid) to authenticated;
