-- Premium Salon OS: Phase 5 — Staff Management, GPS Attendance, Leave Requests, and Reports

create table if not exists public.staff_profiles (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  designation text not null default 'Stylist',
  monthly_salary numeric(12,2) not null default 0 check (monthly_salary >= 0),
  commission_percent numeric(5,2) not null default 0 check (commission_percent >= 0 and commission_percent <= 100),
  work_start_time text not null default '09:30',
  work_end_time text not null default '20:30',
  weekly_off text not null default 'Tuesday',
  joined_on date not null default current_date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, user_id)
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  attendance_date date not null default current_date,
  check_in_at timestamptz,
  check_in_lat double precision,
  check_in_lng double precision,
  check_in_accuracy_m double precision,
  check_in_distance_m double precision,
  check_out_at timestamptz,
  check_out_lat double precision,
  check_out_lng double precision,
  check_out_accuracy_m double precision,
  check_out_distance_m double precision,
  is_late boolean not null default false,
  is_outside_geofence boolean not null default false,
  status text not null default 'present' check (status in ('present', 'late', 'half_day', 'outside_alert')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (salon_id, user_id, attendance_date)
);

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null check (length(trim(reason)) >= 2),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index if not exists staff_profiles_salon_idx on public.staff_profiles(salon_id);
create index if not exists attendance_salon_date_idx on public.attendance(salon_id, attendance_date desc);
create index if not exists leave_requests_salon_idx on public.leave_requests(salon_id, status);

alter table public.staff_profiles enable row level security;
alter table public.attendance enable row level security;
alter table public.leave_requests enable row level security;

-- Salary/commission restricted: own row OR staff.salary.view permission
create policy "Authorized view staff profiles" on public.staff_profiles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_salon_permission(salon_id, 'staff.salary.view')
  );
create policy "Owners and admins manage staff profiles" on public.staff_profiles
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'staff.manage'))
  with check (public.has_salon_permission(salon_id, 'staff.manage'));

create policy "Staff read own attendance or managers read all" on public.attendance
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_salon_permission(salon_id, 'attendance.view_all')
  );

create policy "Staff read own leaves or managers read all" on public.leave_requests
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_salon_permission(salon_id, 'attendance.view_all')
  );
create policy "Staff create own leave requests" on public.leave_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.has_salon_access(salon_id));
create policy "Managers approve leave requests" on public.leave_requests
  for update to authenticated
  using (public.has_salon_permission(salon_id, 'attendance.view_all'))
  with check (public.has_salon_permission(salon_id, 'attendance.view_all'));

grant select, insert, update, delete on public.staff_profiles to authenticated;
grant select on public.attendance to authenticated;
grant select, insert, update on public.leave_requests to authenticated;

-- Haversine distance in meters
create or replace function public.haversine_meters(
  lat1 double precision, lon1 double precision,
  lat2 double precision, lon2 double precision
)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(
    sqrt(
      power(sin(radians((lat2 - lat1) / 2)), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians((lon2 - lon1) / 2)), 2)
    )
  );
$$;

-- Server-side GPS check-in / check-out RPC
create or replace function public.clock_attendance(
  p_salon_id uuid,
  p_action text, -- 'check_in' | 'check_out'
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m double precision
)
returns public.attendance language plpgsql security definer set search_path = '' as $$
declare
  v_salon public.salons;
  v_staff public.staff_profiles;
  v_existing public.attendance;
  v_distance double precision;
  v_outside boolean := false;
  v_late boolean := false;
  v_work_start text := '09:30';
  v_now_hhmm text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not public.has_salon_permission(p_salon_id, 'attendance.clock') then
    raise exception 'Not authorized to clock attendance for this salon' using errcode = '42501';
  end if;

  if p_lat is null or p_lng is null or p_accuracy_m is null then
    raise exception 'GPS coordinates and accuracy are required' using errcode = '22023';
  end if;
  if p_accuracy_m > 150 then
    raise exception 'GPS accuracy too low (%m). Move to an open area and retry.', round(p_accuracy_m::numeric, 1) using errcode = '22023';
  end if;

  select * into v_salon from public.salons where id = p_salon_id;
  if v_salon.latitude is null or v_salon.longitude is null then
    raise exception 'Salon GPS location is not configured yet. Ask your salon owner to set it in Settings.' using errcode = '22023';
  end if;

  v_distance := public.haversine_meters(v_salon.latitude, v_salon.longitude, p_lat, p_lng);
  v_outside := v_distance > v_salon.geofence_radius_m;

  select * into v_staff from public.staff_profiles where salon_id = p_salon_id and user_id = auth.uid();
  if found and v_staff.work_start_time is not null then
    v_work_start := v_staff.work_start_time;
  end if;

  v_now_hhmm := to_char(now() at time zone 'Asia/Kolkata', 'HH24:MI');
  v_late := v_now_hhmm > v_work_start;

  select * into v_existing from public.attendance
  where salon_id = p_salon_id and user_id = auth.uid() and attendance_date = current_date;

  if p_action = 'check_in' then
    if found and v_existing.check_in_at is not null then
      raise exception 'Already checked in today' using errcode = '23505';
    end if;

    if v_outside then
      raise exception 'Outside salon geofence (%m away, allowed %m).', round(v_distance::numeric, 1), v_salon.geofence_radius_m using errcode = '22023';
    end if;

    insert into public.attendance (
      salon_id, user_id, attendance_date, check_in_at,
      check_in_lat, check_in_lng, check_in_accuracy_m, check_in_distance_m,
      is_late, is_outside_geofence,
      status
    ) values (
      p_salon_id, auth.uid(), current_date, now(),
      p_lat, p_lng, p_accuracy_m, round(v_distance::numeric, 2),
      v_late, v_outside,
      case when v_late then 'late' else 'present' end
    )
    returning * into v_existing;
    return v_existing;
  elsif p_action = 'check_out' then
    if not found or v_existing.check_in_at is null then
      raise exception 'You must check in before checking out' using errcode = '22023';
    end if;
    if v_existing.check_out_at is not null then
      raise exception 'Already checked out today' using errcode = '23505';
    end if;

    update public.attendance
    set check_out_at = now(),
        check_out_lat = p_lat,
        check_out_lng = p_lng,
        check_out_accuracy_m = p_accuracy_m,
        check_out_distance_m = round(v_distance::numeric, 2),
        is_outside_geofence = is_outside_geofence or v_outside
    where id = v_existing.id
    returning * into v_existing;
    return v_existing;
  else
    raise exception 'Invalid attendance action: %', p_action using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.clock_attendance(uuid, text, double precision, double precision, double precision) from public, anon;
grant execute on function public.clock_attendance(uuid, text, double precision, double precision, double precision) to authenticated;

-- Dashboard summary RPC
create or replace function public.get_salon_dashboard(
  p_salon_id uuid,
  p_start_date date default current_date,
  p_end_date date default current_date
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today_sales numeric(12,2);
  v_month_sales numeric(12,2);
  v_period_sales numeric(12,2);
  v_today_bills integer;
  v_pending_dues numeric(12,2);
  v_total_customers integer;
  v_present_today integer;
  v_total_staff integer;
  v_recent_bills jsonb;
  v_popular_services jsonb;
  v_daily_series jsonb;
begin
  if not public.has_salon_access(p_salon_id) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select coalesce(sum(total_amount - refunded_amount), 0), count(*)
  into v_today_sales, v_today_bills
  from public.bills
  where salon_id = p_salon_id and status = 'completed' and created_at::date = current_date;

  select coalesce(sum(total_amount - refunded_amount), 0)
  into v_month_sales
  from public.bills
  where salon_id = p_salon_id and status = 'completed'
    and date_trunc('month', created_at) = date_trunc('month', current_date);

  select coalesce(sum(total_amount - refunded_amount), 0)
  into v_period_sales
  from public.bills
  where salon_id = p_salon_id and status = 'completed'
    and created_at::date between p_start_date and p_end_date;

  select coalesce(sum(due_amount), 0)
  into v_pending_dues
  from public.bills
  where salon_id = p_salon_id and status = 'completed' and due_amount > 0;

  select count(*) into v_total_customers from public.customers where salon_id = p_salon_id;

  select count(*) into v_present_today
  from public.attendance where salon_id = p_salon_id and attendance_date = current_date and check_in_at is not null;

  select count(*) into v_total_staff
  from public.salon_users where salon_id = p_salon_id and is_active = true;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_recent_bills
  from (
    select b.id, b.invoice_number, b.total_amount, b.paid_amount, b.due_amount, b.payment_status, b.created_at,
           coalesce(c.full_name, 'Walk-in') as customer_name
    from public.bills b
    left join public.customers c on c.id = b.customer_id
    where b.salon_id = p_salon_id
    order by b.created_at desc
    limit 8
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_popular_services
  from (
    select bi.item_name, sum(bi.quantity) as count, sum(bi.line_total) as revenue
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    where bi.salon_id = p_salon_id and b.status = 'completed'
      and b.created_at::date between p_start_date and p_end_date
    group by bi.item_name
    order by count desc, revenue desc
    limit 5
  ) t;

  select coalesce(jsonb_agg(row_to_json(t) order by t.day), '[]'::jsonb) into v_daily_series
  from (
    select created_at::date as day, sum(total_amount - refunded_amount) as sales, count(*) as bills
    from public.bills
    where salon_id = p_salon_id and status = 'completed'
      and created_at::date >= current_date - interval '6 days'
    group by created_at::date
  ) t;

  return jsonb_build_object(
    'today_sales', v_today_sales,
    'month_sales', v_month_sales,
    'period_sales', v_period_sales,
    'today_bills', v_today_bills,
    'pending_dues', v_pending_dues,
    'total_customers', v_total_customers,
    'present_today', v_present_today,
    'total_staff', v_total_staff,
    'recent_bills', v_recent_bills,
    'popular_services', v_popular_services,
    'daily_series', v_daily_series
  );
end;
$$;

-- Sales Report RPC
create or replace function public.get_sales_report(
  p_salon_id uuid,
  p_start_date date,
  p_end_date date
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_summary jsonb;
  v_by_payment jsonb;
  v_by_service jsonb;
  v_by_staff jsonb;
  v_by_customer jsonb;
begin
  if not public.has_salon_permission(p_salon_id, 'reports.view') then
    raise exception 'Permission denied for reports' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'gross_sales', coalesce(sum(subtotal), 0),
    'discounts', coalesce(sum(discount_amount), 0),
    'taxes', coalesce(sum(tax_amount), 0),
    'net_billed', coalesce(sum(total_amount), 0),
    'collected', coalesce(sum(paid_amount), 0),
    'outstanding_dues', coalesce(sum(due_amount), 0),
    'refunds', coalesce(sum(refunded_amount), 0),
    'bill_count', count(*)
  ) into v_summary
  from public.bills
  where salon_id = p_salon_id and status = 'completed'
    and created_at::date between p_start_date and p_end_date;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_by_payment
  from (
    select method, sum(amount) as total, count(*) as count
    from public.payments
    where salon_id = p_salon_id and paid_at::date between p_start_date and p_end_date
    group by method
    order by total desc
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_by_service
  from (
    select bi.item_name, sum(bi.quantity) as quantity, sum(bi.line_total) as revenue
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    where bi.salon_id = p_salon_id and b.status = 'completed'
      and b.created_at::date between p_start_date and p_end_date
    group by bi.item_name
    order by revenue desc
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_by_staff
  from (
    select coalesce(p.full_name, 'Unassigned') as staff_name, sum(bi.line_total) as revenue, count(*) as items
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    left join public.profiles p on p.id = bi.staff_id
    where bi.salon_id = p_salon_id and b.status = 'completed'
      and b.created_at::date between p_start_date and p_end_date
    group by p.full_name
    order by revenue desc
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_by_customer
  from (
    select coalesce(c.full_name, 'Walk-in') as customer_name, count(*) as bills, sum(b.total_amount - b.refunded_amount) as net_spent
    from public.bills b
    left join public.customers c on c.id = b.customer_id
    where b.salon_id = p_salon_id and b.status = 'completed'
      and b.created_at::date between p_start_date and p_end_date
    group by c.full_name
    order by net_spent desc
    limit 20
  ) t;

  return jsonb_build_object(
    'summary', v_summary,
    'by_payment', v_by_payment,
    'by_service', v_by_service,
    'by_staff', v_by_staff,
    'by_customer', v_by_customer
  );
end;
$$;

revoke all on function public.get_salon_dashboard(uuid, date, date) from public, anon;
grant execute on function public.get_salon_dashboard(uuid, date, date) to authenticated;
revoke all on function public.get_sales_report(uuid, date, date) from public, anon;
grant execute on function public.get_sales_report(uuid, date, date) to authenticated;
