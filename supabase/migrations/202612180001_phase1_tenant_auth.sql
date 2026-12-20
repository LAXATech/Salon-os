-- Premium Salon OS: Phase 1 identity and tenant foundation.
create extension if not exists pgcrypto with schema extensions;

create type public.salon_role as enum ('salon_owner', 'salon_manager', 'salon_staff');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.company_users (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('company_admin')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create table public.salons (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 160),
  created_by uuid not null references public.profiles(id),
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.salon_users (
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.salon_role not null,
  created_at timestamptz not null default now(),
  primary key (salon_id, user_id)
);

-- Platform admins are provisioned by a trusted operator through the SQL console.
-- No client-facing policy permits users to grant themselves platform access.
create table public.platform_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index salons_company_id_idx on public.salons(company_id);
create index salon_users_user_id_idx on public.salon_users(user_id);
create index company_users_user_id_idx on public.company_users(user_id);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()));
$$;

create or replace function public.is_company_admin(target_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_users cu
    where cu.company_id = target_company and cu.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_salon_access(target_salon uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin()
    or exists (select 1 from public.salon_users su where su.salon_id = target_salon and su.user_id = (select auth.uid()))
    or exists (
      select 1 from public.salons s join public.company_users cu on cu.company_id = s.company_id
      where s.id = target_salon and cu.user_id = (select auth.uid())
    );
$$;

create or replace function public.has_salon_role(target_salon uuid, allowed public.salon_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.salon_users su
    where su.salon_id = target_salon and su.user_id = (select auth.uid()) and su.role = any(allowed)
  );
$$;

-- A new salon and its creator's owner membership are committed together.
create or replace function public.create_salon(salon_name text)
returns public.salons language plpgsql security definer set search_path = '' as $$
declare created public.salons;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if length(trim(salon_name)) < 2 or length(trim(salon_name)) > 160 then
    raise exception 'Salon name must be between 2 and 160 characters' using errcode = '22023';
  end if;
  insert into public.salons (name, created_by) values (trim(salon_name), auth.uid()) returning * into created;
  insert into public.salon_users (salon_id, user_id, role) values (created.id, auth.uid(), 'salon_owner');
  return created;
end;
$$;

revoke all on function public.create_salon(text) from public, anon;
grant execute on function public.create_salon(text) to authenticated;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.is_company_admin(uuid) from public, anon;
revoke all on function public.has_salon_access(uuid) from public, anon;
revoke all on function public.has_salon_role(uuid, public.salon_role[]) from public, anon;
grant execute on function public.is_platform_admin(), public.is_company_admin(uuid), public.has_salon_access(uuid), public.has_salon_role(uuid, public.salon_role[]) to authenticated;

alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.company_users enable row level security;
alter table public.salons enable row level security;
alter table public.salon_users enable row level security;
alter table public.platform_admins enable row level security;

create policy "Users read their own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "Users update their own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "Company members and platform admins read companies" on public.companies for select to authenticated using (
  public.is_platform_admin() or exists (select 1 from public.company_users cu where cu.company_id = id and cu.user_id = (select auth.uid()))
);
create policy "Company admins manage company membership" on public.company_users for select to authenticated using (
  user_id = (select auth.uid()) or public.is_platform_admin() or public.is_company_admin(company_id)
);
create policy "Company members and platform admins read salons" on public.salons for select to authenticated using (
  public.has_salon_access(id)
);
create policy "Salon members read their memberships" on public.salon_users for select to authenticated using (
  user_id = (select auth.uid()) or public.has_salon_access(salon_id)
);
create policy "Platform admins read platform admin roster" on public.platform_admins for select to authenticated using (public.is_platform_admin());

grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.companies, public.company_users, public.salons, public.salon_users, public.platform_admins to authenticated;

-- Profile identity is user-controlled, but privileged identity fields live in other tables.
comment on table public.salon_users is 'Tenant membership and salon role. Writes are intentionally server-controlled; invitations are added in a later phase.';
comment on table public.platform_admins is 'Platform-wide privilege roster. Provision only through trusted operator tooling.';
