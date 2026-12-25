-- Client alignment migration:
-- 1. Salon branding socials, WhatsApp Cloud toggle, tax default, configurable customer fields, module toggles
-- 2. Customer gender field
-- 3. Staff User ID + Password credential registry
-- 4. Daily staff payouts ledger & daily daybook RPC
-- 5. Salon logos storage bucket

alter table public.salons
  add column if not exists instagram_url text not null default '',
  add column if not exists facebook_url text not null default '',
  add column if not exists youtube_url text not null default '',
  add column if not exists whatsapp_cloud_enabled boolean not null default false,
  add column if not exists default_tax_enabled boolean not null default true,
  add column if not exists customer_field_config jsonb not null default jsonb_build_object(
    'date_of_birth', 'off',
    'address', 'off',
    'gender', 'off',
    'email', 'off',
    'notes', 'optional'
  ),
  add column if not exists enabled_modules jsonb not null default jsonb_build_object(
    'staff', false,
    'inventory', false,
    'marketing', false,
    'gps_attendance', false
  );

alter table public.customers
  add column if not exists gender text not null default '';

-- Registry for owner-created staff User ID logins (mapped internally to synthetic Supabase Auth emails)
create table if not exists public.salon_staff_credentials (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  login_id text not null,
  synthetic_email text not null unique,
  display_name text not null default '',
  allowed_features text[] not null default array['billing']::text[],
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, login_id)
);

create index if not exists idx_salon_staff_credentials_salon
  on public.salon_staff_credentials(salon_id);

alter table public.salon_staff_credentials enable row level security;

drop policy if exists "owners_manage_staff_credentials" on public.salon_staff_credentials;
create policy "owners_manage_staff_credentials"
  on public.salon_staff_credentials
  for all
  using (
    public.has_salon_role(salon_id, array['salon_owner'::public.salon_role])
    or public.is_platform_admin()
    or user_id = auth.uid()
  )
  with check (
    public.has_salon_role(salon_id, array['salon_owner'::public.salon_role])
    or public.is_platform_admin()
  );

-- Daily staff payout / commission settlement ledger
create table if not exists public.staff_payouts (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  staff_user_id uuid references auth.users(id) on delete set null,
  staff_name text not null,
  payout_date date not null default current_date,
  amount numeric(12, 2) not null check (amount >= 0),
  method text not null default 'cash' check (method in ('cash', 'upi', 'card', 'bank')),
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_payouts_salon_date
  on public.staff_payouts(salon_id, payout_date desc);

alter table public.staff_payouts enable row level security;

drop policy if exists "salon_view_staff_payouts" on public.staff_payouts;
create policy "salon_view_staff_payouts"
  on public.staff_payouts
  for select
  using (
    public.has_salon_role(salon_id, array['salon_owner'::public.salon_role, 'salon_manager'::public.salon_role])
    or public.is_platform_admin()
  );

drop policy if exists "salon_manage_staff_payouts" on public.staff_payouts;
create policy "salon_manage_staff_payouts"
  on public.staff_payouts
  for all
  using (
    public.has_salon_role(salon_id, array['salon_owner'::public.salon_role, 'salon_manager'::public.salon_role])
    or public.is_platform_admin()
  )
  with check (
    public.has_salon_role(salon_id, array['salon_owner'::public.salon_role, 'salon_manager'::public.salon_role])
    or public.is_platform_admin()
  );

-- Day-by-day Daybook RPC combining collections (Cash/UPI/Card) and staff payouts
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
begin
  if not (public.has_salon_access(p_salon_id) or public.is_platform_admin()) then
    raise exception 'Not authorized to view daybook for this salon';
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

grant execute on function public.get_daily_daybook(uuid, integer) to authenticated;

-- Storage bucket for salon logos (public read for invoice rendering, authenticated write)
insert into storage.buckets (id, name, public)
values ('salon-logos', 'salon-logos', true)
on conflict (id) do nothing;

drop policy if exists "public_read_salon_logos" on storage.objects;
create policy "public_read_salon_logos"
  on storage.objects for select
  using (bucket_id = 'salon-logos');

drop policy if exists "auth_upload_salon_logos" on storage.objects;
create policy "auth_upload_salon_logos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'salon-logos');

drop policy if exists "auth_update_salon_logos" on storage.objects;
create policy "auth_update_salon_logos"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'salon-logos');
