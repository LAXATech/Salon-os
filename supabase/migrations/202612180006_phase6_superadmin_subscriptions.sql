-- Premium Salon OS: Phase 6 — Subscriptions, Super Admin Console, Staff Provisioning, and Activity Logs

create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  monthly_price numeric(12,2) not null check (monthly_price >= 0),
  yearly_price numeric(12,2) not null check (yearly_price >= 0),
  max_staff integer not null default 10,
  features jsonb not null default '{"billing":true,"crm":true,"marketing":true,"attendance":true,"reports":true}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly', 'trial')),
  status text not null default 'trialing' check (status in ('trialing', 'active', 'past_due', 'expired', 'cancelled')),
  amount_paid numeric(12,2) not null default 0,
  starts_at date not null default current_date,
  expires_at date not null,
  auto_renew boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid references public.salons(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists subscriptions_salon_idx on public.subscriptions(salon_id, expires_at desc);
create index if not exists activity_logs_salon_idx on public.activity_logs(salon_id, created_at desc);

alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.activity_logs enable row level security;

create policy "Authenticated read subscription plans" on public.subscription_plans
  for select to authenticated using (true);
create policy "Platform admins manage subscription plans" on public.subscription_plans
  for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy "Salon members and platform admins read subscriptions" on public.subscriptions
  for select to authenticated
  using (public.has_salon_access(salon_id));
create policy "Platform admins manage subscriptions" on public.subscriptions
  for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy "Platform admins and salon owners read activity logs" on public.activity_logs
  for select to authenticated
  using (
    public.is_platform_admin()
    or (salon_id is not null and public.has_salon_role(salon_id, array['salon_owner']::public.salon_role[]))
  );
create policy "Authenticated insert activity logs for accessible salons" on public.activity_logs
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and (salon_id is null or public.has_salon_access(salon_id))
  );

grant select on public.subscription_plans to authenticated;
grant insert, update, delete on public.subscription_plans to authenticated;
grant select, insert, update, delete on public.subscriptions to authenticated;
grant select, insert on public.activity_logs to authenticated;

-- Seed default subscription plans
insert into public.subscription_plans (code, name, monthly_price, yearly_price, max_staff, features) values
  ('basic', 'Basic', 999, 9990, 5, '{"billing":true,"crm":true,"marketing":false,"attendance":false,"reports":true}'::jsonb),
  ('standard', 'Standard', 1999, 19990, 15, '{"billing":true,"crm":true,"marketing":true,"attendance":true,"reports":true}'::jsonb),
  ('premium', 'Premium', 3499, 34990, 50, '{"billing":true,"crm":true,"marketing":true,"attendance":true,"reports":true,"whatsapp_automation":true}'::jsonb)
on conflict (code) do nothing;

-- Assign staff member by existing user email (server-controlled membership)
create or replace function public.add_salon_member_by_email(
  p_salon_id uuid,
  p_email text,
  p_role public.salon_role,
  p_designation text default 'Stylist',
  p_monthly_salary numeric default 0,
  p_commission_percent numeric default 0
)
returns public.salon_users language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_membership public.salon_users;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not public.has_salon_permission(p_salon_id, 'staff.manage') then
    raise exception 'Permission denied to manage staff' using errcode = '42501';
  end if;

  select id into v_user_id from public.profiles where lower(email) = lower(trim(p_email)) limit 1;
  if v_user_id is null then
    raise exception 'No registered user found with email %. Ask them to sign up first.', trim(p_email) using errcode = 'P0002';
  end if;

  insert into public.salon_users (salon_id, user_id, role, is_active)
  values (p_salon_id, v_user_id, p_role, true)
  on conflict (salon_id, user_id) do update
    set role = excluded.role, is_active = true
  returning * into v_membership;

  insert into public.staff_profiles (salon_id, user_id, designation, monthly_salary, commission_percent)
  values (p_salon_id, v_user_id, coalesce(nullif(trim(p_designation), ''), 'Stylist'), coalesce(p_monthly_salary, 0), coalesce(p_commission_percent, 0))
  on conflict (salon_id, user_id) do update
    set designation = excluded.designation,
        monthly_salary = excluded.monthly_salary,
        commission_percent = excluded.commission_percent,
        is_active = true,
        updated_at = now();

  insert into public.activity_logs (salon_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_salon_id, auth.uid(), 'staff.assigned', 'salon_users', v_user_id::text, jsonb_build_object('role', p_role::text));

  return v_membership;
end;
$$;

-- Super Admin: assign or renew salon subscription
create or replace function public.assign_salon_subscription(
  p_salon_id uuid,
  p_plan_id uuid,
  p_billing_cycle text,
  p_amount_paid numeric default 0
)
returns public.subscriptions language plpgsql security definer set search_path = '' as $$
declare
  v_sub public.subscriptions;
  v_expires date;
  v_plan public.subscription_plans;
begin
  if not public.is_platform_admin() then
    raise exception 'Super Admin access required' using errcode = '42501';
  end if;

  select * into v_plan from public.subscription_plans where id = p_plan_id;
  if not found then raise exception 'Plan not found' using errcode = 'P0002'; end if;

  v_expires := case
    when p_billing_cycle = 'trial' then current_date + 14
    when p_billing_cycle = 'yearly' then current_date + 365
    else current_date + 30
  end;

  insert into public.subscriptions (
    salon_id, plan_id, billing_cycle, status, amount_paid, starts_at, expires_at
  ) values (
    p_salon_id, p_plan_id, p_billing_cycle,
    case when p_billing_cycle = 'trial' then 'trialing' else 'active' end,
    coalesce(p_amount_paid, 0), current_date, v_expires
  ) returning * into v_sub;

  update public.salons
  set feature_flags = v_plan.features, updated_at = now()
  where id = p_salon_id;

  insert into public.activity_logs (salon_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_salon_id, auth.uid(), 'subscription.assigned', 'subscriptions', v_sub.id::text,
    jsonb_build_object('plan', v_plan.code, 'cycle', p_billing_cycle, 'expires_at', v_expires));

  return v_sub;
end;
$$;

-- Super Admin: toggle salon active/suspended
create or replace function public.set_salon_status(p_salon_id uuid, p_status text)
returns public.salons language plpgsql security definer set search_path = '' as $$
declare v_salon public.salons;
begin
  if not public.is_platform_admin() then
    raise exception 'Super Admin access required' using errcode = '42501';
  end if;
  update public.salons set status = p_status, updated_at = now()
  where id = p_salon_id returning * into v_salon;
  if not found then raise exception 'Salon not found' using errcode = 'P0002'; end if;

  insert into public.activity_logs (salon_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_salon_id, auth.uid(), 'salon.status_changed', 'salons', p_salon_id::text, jsonb_build_object('status', p_status));
  return v_salon;
end;
$$;

-- Super Admin: platform overview
create or replace function public.get_platform_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_total_salons integer;
  v_active_salons integer;
  v_platform_revenue numeric(12,2);
  v_active_subs integer;
  v_salons jsonb;
  v_logs jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Super Admin access required' using errcode = '42501';
  end if;

  select count(*), count(*) filter (where status = 'active')
  into v_total_salons, v_active_salons from public.salons;

  select coalesce(sum(amount_paid), 0), count(*) filter (where status in ('active', 'trialing') and expires_at >= current_date)
  into v_platform_revenue, v_active_subs from public.subscriptions;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_salons
  from (
    select s.id, s.name, s.status, s.created_at, s.feature_flags,
           (select sp.name from public.subscriptions sub join public.subscription_plans sp on sp.id = sub.plan_id
            where sub.salon_id = s.id order by sub.created_at desc limit 1) as plan_name,
           (select sub.expires_at from public.subscriptions sub
            where sub.salon_id = s.id order by sub.created_at desc limit 1) as expires_at
    from public.salons s
    order by s.created_at desc
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_logs
  from (
    select al.id, al.action, al.entity_type, al.created_at, al.metadata,
           coalesce(s.name, 'Platform') as salon_name
    from public.activity_logs al
    left join public.salons s on s.id = al.salon_id
    order by al.created_at desc
    limit 20
  ) t;

  return jsonb_build_object(
    'total_salons', v_total_salons,
    'active_salons', v_active_salons,
    'platform_revenue', v_platform_revenue,
    'active_subscriptions', v_active_subs,
    'salons', v_salons,
    'activity_logs', v_logs
  );
end;
$$;

revoke all on function public.add_salon_member_by_email(uuid, text, public.salon_role, text, numeric, numeric) from public, anon;
grant execute on function public.add_salon_member_by_email(uuid, text, public.salon_role, text, numeric, numeric) to authenticated;
revoke all on function public.assign_salon_subscription(uuid, uuid, text, numeric) from public, anon;
grant execute on function public.assign_salon_subscription(uuid, uuid, text, numeric) to authenticated;
revoke all on function public.set_salon_status(uuid, text) from public, anon;
grant execute on function public.set_salon_status(uuid, text) to authenticated;
revoke all on function public.get_platform_overview() from public, anon;
grant execute on function public.get_platform_overview() to authenticated;
