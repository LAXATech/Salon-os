-- Premium Salon OS: Phase 2 — RBAC permissions, Salon settings, Services Catalog, and Customer CRM + Auto-Categories

-- 1. Extend profiles & salons & salon_users
alter table public.profiles
  add column if not exists email text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists preferred_language text not null default 'en' check (preferred_language in ('en', 'ta')),
  add column if not exists preferred_theme text not null default 'system' check (preferred_theme in ('light', 'dark', 'system'));

-- Update handle_new_user to capture email as well
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, '')
  )
  on conflict (id) do update set
    email = coalesce(excluded.email, public.profiles.email);
  return new;
end;
$$;

alter table public.salons
  add column if not exists phone text not null default '',
  add column if not exists email text not null default '',
  add column if not exists address text not null default '',
  add column if not exists gst_number text not null default '',
  add column if not exists currency text not null default 'INR',
  add column if not exists default_tax_rate numeric(5,2) not null default 18.00 check (default_tax_rate >= 0 and default_tax_rate <= 100),
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists geofence_radius_m integer not null default 50 check (geofence_radius_m between 5 and 100),
  add column if not exists opening_time text not null default '09:00',
  add column if not exists closing_time text not null default '21:00',
  add column if not exists whatsapp_enabled boolean not null default false,
  add column if not exists stock_enabled boolean not null default false,
  add column if not exists feature_flags jsonb not null default '{"billing":true,"crm":true,"marketing":true,"attendance":true,"reports":true}'::jsonb;

alter table public.salon_users
  add column if not exists is_active boolean not null default true;

-- Allow salon owners/managers (and company/platform admins) to update salon settings
create policy "Owners and admins update salons" on public.salons
  for update to authenticated
  using (
    public.is_platform_admin()
    or (company_id is not null and public.is_company_admin(company_id))
    or public.has_salon_role(id, array['salon_owner']::public.salon_role[])
  )
  with check (
    public.is_platform_admin()
    or (company_id is not null and public.is_company_admin(company_id))
    or public.has_salon_role(id, array['salon_owner']::public.salon_role[])
  );

-- 2. RBAC tables (roles, permissions, role_permissions)
create table if not exists public.roles (
  code text primary key,
  name text not null,
  scope text not null check (scope in ('platform', 'company', 'salon')),
  description text not null default ''
);

create table if not exists public.permissions (
  code text primary key,
  module text not null,
  description text not null default ''
);

create table if not exists public.role_permissions (
  role_code text not null references public.roles(code) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  primary key (role_code, permission_code)
);

insert into public.roles (code, name, scope, description) values
  ('super_admin', 'Super Admin', 'platform', 'Manage entire SaaS platform'),
  ('company_admin', 'Company Admin', 'company', 'Manage salons under company'),
  ('salon_owner', 'Salon Owner', 'salon', 'Manage individual salon business'),
  ('salon_manager', 'Salon Manager', 'salon', 'Handle daily salon operations'),
  ('salon_staff', 'Salon Staff', 'salon', 'Perform assigned salon activities')
on conflict (code) do nothing;

insert into public.permissions (code, module, description) values
  ('dashboard.view', 'dashboard', 'View salon dashboard'),
  ('services.view', 'services', 'View services and pricing'),
  ('services.manage', 'services', 'Create, edit, deactivate services'),
  ('customers.view', 'customers', 'View customer CRM'),
  ('customers.manage', 'customers', 'Create and edit customers'),
  ('billing.view', 'billing', 'View bills and invoices'),
  ('billing.create', 'billing', 'Create bills and record payments'),
  ('billing.refund', 'billing', 'Process bill refunds'),
  ('marketing.view', 'marketing', 'View WhatsApp campaigns and reminders'),
  ('marketing.manage', 'marketing', 'Send WhatsApp campaigns and configure reminders'),
  ('staff.view', 'staff', 'View staff directory'),
  ('staff.manage', 'staff', 'Manage staff profiles, roles, salaries, commissions'),
  ('staff.salary.view', 'staff', 'View confidential staff salary and commission details'),
  ('attendance.clock', 'attendance', 'GPS check-in and check-out'),
  ('attendance.view_all', 'attendance', 'View all staff attendance and approve leaves'),
  ('reports.view', 'reports', 'View sales reports and export'),
  ('settings.manage', 'settings', 'Configure salon settings'),
  ('platform.manage', 'platform', 'Super Admin platform and subscription control')
on conflict (code) do nothing;

insert into public.role_permissions (role_code, permission_code) values
  -- Super Admin
  ('super_admin', 'platform.manage'), ('super_admin', 'dashboard.view'), ('super_admin', 'reports.view'),
  -- Company Admin
  ('company_admin', 'dashboard.view'), ('company_admin', 'services.view'), ('company_admin', 'customers.view'),
  ('company_admin', 'billing.view'), ('company_admin', 'staff.view'), ('company_admin', 'staff.salary.view'),
  ('company_admin', 'attendance.view_all'), ('company_admin', 'reports.view'), ('company_admin', 'settings.manage'),
  -- Salon Owner
  ('salon_owner', 'dashboard.view'), ('salon_owner', 'services.view'), ('salon_owner', 'services.manage'),
  ('salon_owner', 'customers.view'), ('salon_owner', 'customers.manage'),
  ('salon_owner', 'billing.view'), ('salon_owner', 'billing.create'), ('salon_owner', 'billing.refund'),
  ('salon_owner', 'marketing.view'), ('salon_owner', 'marketing.manage'),
  ('salon_owner', 'staff.view'), ('salon_owner', 'staff.manage'), ('salon_owner', 'staff.salary.view'),
  ('salon_owner', 'attendance.clock'), ('salon_owner', 'attendance.view_all'),
  ('salon_owner', 'reports.view'), ('salon_owner', 'settings.manage'),
  -- Salon Manager
  ('salon_manager', 'dashboard.view'), ('salon_manager', 'services.view'), ('salon_manager', 'services.manage'),
  ('salon_manager', 'customers.view'), ('salon_manager', 'customers.manage'),
  ('salon_manager', 'billing.view'), ('salon_manager', 'billing.create'), ('salon_manager', 'billing.refund'),
  ('salon_manager', 'marketing.view'), ('salon_manager', 'marketing.manage'),
  ('salon_manager', 'staff.view'), ('salon_manager', 'attendance.clock'), ('salon_manager', 'attendance.view_all'),
  ('salon_manager', 'reports.view'),
  -- Salon Staff
  ('salon_staff', 'services.view'), ('salon_staff', 'customers.view'),
  ('salon_staff', 'billing.view'), ('salon_staff', 'billing.create'),
  ('salon_staff', 'attendance.clock')
on conflict (role_code, permission_code) do nothing;

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;

create policy "Authenticated users read roles" on public.roles for select to authenticated using (true);
create policy "Authenticated users read permissions" on public.permissions for select to authenticated using (true);
create policy "Authenticated users read role_permissions" on public.role_permissions for select to authenticated using (true);
grant select on public.roles, public.permissions, public.role_permissions to authenticated;

create or replace function public.has_salon_permission(target_salon uuid, perm_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin()
    or exists (
      select 1 from public.salons s
      join public.company_users cu on cu.company_id = s.company_id
      join public.role_permissions rp on rp.role_code = 'company_admin' and rp.permission_code = perm_code
      where s.id = target_salon and cu.user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.salon_users su
      join public.role_permissions rp on rp.role_code = su.role::text and rp.permission_code = perm_code
      where su.salon_id = target_salon and su.user_id = (select auth.uid()) and su.is_active = true
    );
$$;

revoke all on function public.has_salon_permission(uuid, text) from public, anon;
grant execute on function public.has_salon_permission(uuid, text) to authenticated;

-- 3. Service Categories, Services, and Staff Assignment
create table if not exists public.service_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (salon_id, name)
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  category_id uuid references public.service_categories(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 160),
  description text not null default '',
  price numeric(12,2) not null check (price >= 0),
  tax_rate numeric(5,2) not null default 18.00 check (tax_rate >= 0 and tax_rate <= 100),
  duration_minutes integer not null default 30 check (duration_minutes > 0),
  is_combo boolean not null default false,
  combo_service_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.service_staff (
  service_id uuid not null references public.services(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  salon_id uuid not null references public.salons(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (service_id, user_id)
);

create index if not exists service_categories_salon_idx on public.service_categories(salon_id);
create index if not exists services_salon_idx on public.services(salon_id);
create index if not exists service_staff_salon_idx on public.service_staff(salon_id);

alter table public.service_categories enable row level security;
alter table public.services enable row level security;
alter table public.service_staff enable row level security;

create policy "Salon members read service categories" on public.service_categories
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Managers and owners manage service categories" on public.service_categories
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'services.manage'))
  with check (public.has_salon_permission(salon_id, 'services.manage'));

create policy "Salon members read services" on public.services
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Managers and owners manage services" on public.services
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'services.manage'))
  with check (public.has_salon_permission(salon_id, 'services.manage'));

create policy "Salon members read service staff" on public.service_staff
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Managers and owners manage service staff" on public.service_staff
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'services.manage'))
  with check (public.has_salon_permission(salon_id, 'services.manage'));

grant select, insert, update, delete on public.service_categories, public.services, public.service_staff to authenticated;

-- 4. Customer CRM & Automatic Categories
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 160),
  phone text not null check (length(trim(phone)) between 6 and 25),
  email text not null default '',
  address text not null default '',
  date_of_birth date,
  notes text not null default '',
  marketing_consent boolean not null default false,
  opted_out boolean not null default false,
  last_visit_at timestamptz,
  total_visits integer not null default 0,
  total_spent numeric(12,2) not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, phone)
);

create table if not exists public.customer_visits (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  bill_id uuid,
  visited_at timestamptz not null default now(),
  notes text not null default ''
);

create table if not exists public.customer_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  slug text not null,
  name text not null,
  is_system boolean not null default true,
  created_at timestamptz not null default now(),
  unique (salon_id, slug)
);

create table if not exists public.customer_category_members (
  category_id uuid not null references public.customer_categories(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  salon_id uuid not null references public.salons(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (category_id, customer_id)
);

create index if not exists customers_salon_phone_idx on public.customers(salon_id, phone);
create index if not exists customers_salon_name_idx on public.customers(salon_id, full_name);
create index if not exists customer_visits_customer_idx on public.customer_visits(customer_id, visited_at desc);
create index if not exists customer_cat_members_salon_idx on public.customer_category_members(salon_id, customer_id);

alter table public.customers enable row level security;
alter table public.customer_visits enable row level security;
alter table public.customer_categories enable row level security;
alter table public.customer_category_members enable row level security;

create policy "Salon members read customers" on public.customers
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Authorized staff manage customers" on public.customers
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'customers.manage'))
  with check (public.has_salon_permission(salon_id, 'customers.manage'));

create policy "Salon members read customer visits" on public.customer_visits
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Authorized staff insert customer visits" on public.customer_visits
  for insert to authenticated
  with check (public.has_salon_permission(salon_id, 'billing.create') or public.has_salon_permission(salon_id, 'customers.manage'));

create policy "Salon members read customer categories" on public.customer_categories
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read customer category members" on public.customer_category_members
  for select to authenticated using (public.has_salon_access(salon_id));

grant select, insert, update, delete on public.customers to authenticated;
grant select, insert on public.customer_visits to authenticated;
grant select on public.customer_categories, public.customer_category_members to authenticated;

-- Seed system customer categories when a salon is created
create or replace function public.seed_salon_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.customer_categories (salon_id, slug, name, is_system) values
    (new.id, 'haircut', 'Haircut Customers', true),
    (new.id, 'facial', 'Facial Customers', true),
    (new.id, 'de-tan', 'De-Tan Customers', true),
    (new.id, 'hair-spa', 'Hair Spa Customers', true),
    (new.id, 'oil-massage', 'Oil Massage Customers', true),
    (new.id, 'hair-colour', 'Hair Colour Customers', true),
    (new.id, 'regular', 'Regular Customers', true),
    (new.id, 'inactive', 'Inactive Customers', true)
  on conflict (salon_id, slug) do nothing;
  return new;
end;
$$;

drop trigger if exists on_salon_created_seed_defaults on public.salons;
create trigger on_salon_created_seed_defaults
  after insert on public.salons
  for each row execute procedure public.seed_salon_defaults();

-- Backfill system categories for any existing salons
insert into public.customer_categories (salon_id, slug, name, is_system)
select s.id, v.slug, v.name, true
from public.salons s
cross join (values
  ('haircut', 'Haircut Customers'),
  ('facial', 'Facial Customers'),
  ('de-tan', 'De-Tan Customers'),
  ('hair-spa', 'Hair Spa Customers'),
  ('oil-massage', 'Oil Massage Customers'),
  ('hair-colour', 'Hair Colour Customers'),
  ('regular', 'Regular Customers'),
  ('inactive', 'Inactive Customers')
) as v(slug, name)
on conflict (salon_id, slug) do nothing;
