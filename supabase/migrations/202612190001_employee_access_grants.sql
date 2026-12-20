-- ============================================================================
-- Premium Salon OS: Owner-to-Employee Feature Access Grants & Unique Code/URL
-- ============================================================================

-- Track owner-granted feature list per salon_users membership (NULL = role default)
alter table public.salon_users
  add column if not exists granted_features text[] default null;

create table if not exists public.employee_access_grants (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  employee_name text not null default '',
  target_user_id uuid references public.profiles(id) on delete set null,
  access_code text not null unique,
  access_url text not null,
  granted_features text[] not null default '{}',
  is_active boolean not null default true,
  redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_access_grants_features_nonempty check (cardinality(granted_features) > 0)
);

create index if not exists idx_employee_access_grants_salon
  on public.employee_access_grants(salon_id, created_at desc);

create index if not exists idx_employee_access_grants_target_user
  on public.employee_access_grants(target_user_id);

alter table public.employee_access_grants enable row level security;

-- Helper: check if the current user has a specific app feature enabled in a salon
create or replace function private.has_salon_feature(target_salon uuid, feature_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_platform_admin()
    or (
      private.has_salon_access(target_salon)
      and (
        private.has_salon_role(target_salon, array['salon_owner']::public.salon_role[])
        or exists (
          select 1
          from public.salons s
          join public.company_users cu on cu.company_id = s.company_id
          where s.id = target_salon and cu.user_id = (select auth.uid())
        )
        or exists (
          select 1
          from public.salon_users su
          where su.salon_id = target_salon
            and su.user_id = (select auth.uid())
            and su.is_active
            and (su.granted_features is null or feature_key = any(su.granted_features))
        )
      )
    );
$$;

create or replace function public.has_salon_feature(target_salon uuid, feature_key text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.has_salon_feature(target_salon, feature_key);
$$;

revoke all on function private.has_salon_feature(uuid, text) from public, anon;
grant execute on function private.has_salon_feature(uuid, text) to authenticated;
revoke all on function public.has_salon_feature(uuid, text) from public, anon;
grant execute on function public.has_salon_feature(uuid, text) to authenticated;

-- RLS Policies on employee_access_grants
create policy "Owners and admins read salon access grants"
  on public.employee_access_grants
  for select
  to authenticated
  using (
    private.is_platform_admin()
    or private.has_salon_role(salon_id, array['salon_owner']::public.salon_role[])
    or target_user_id = (select auth.uid())
  );

create policy "Owners manage salon access grants"
  on public.employee_access_grants
  for all
  to authenticated
  using (
    private.is_platform_admin()
    or private.has_salon_role(salon_id, array['salon_owner']::public.salon_role[])
  )
  with check (
    private.is_platform_admin()
    or private.has_salon_role(salon_id, array['salon_owner']::public.salon_role[])
  );

grant select, insert, update, delete on public.employee_access_grants to authenticated;

-- ============================================================================
-- RPC: Create an employee access grant with unique code & URL
-- ============================================================================
create or replace function public.create_employee_access_grant(
  p_salon_id uuid,
  p_employee_name text default '',
  p_target_user_id uuid default null,
  p_granted_features text[] default '{}'
)
returns public.employee_access_grants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_allowed_features constant text[] := array[
    'dashboard', 'billing', 'customers', 'services', 'staff', 'marketing', 'reports', 'settings'
  ];
  v_clean_features text[];
  v_code text;
  v_url text;
  v_grant public.employee_access_grants;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not (
    private.is_platform_admin()
    or private.has_salon_role(p_salon_id, array['salon_owner']::public.salon_role[])
  ) then
    raise exception 'Only salon owners can grant employee access' using errcode = '42501';
  end if;

  select array_agg(distinct f)
  into v_clean_features
  from unnest(coalesce(p_granted_features, '{}')) as f
  where f = any(v_allowed_features);

  if v_clean_features is null or cardinality(v_clean_features) = 0 then
    raise exception 'Select at least one feature to grant access' using errcode = '22023';
  end if;

  -- Generate unique human-friendly code: SLN-XXXX-XXXX
  loop
    v_code := 'SLN-' || upper(substr(replace(extensions.gen_random_uuid()::text, '-', ''), 1, 4))
              || '-' || upper(substr(replace(extensions.gen_random_uuid()::text, '-', ''), 5, 4));
    exit when not exists (select 1 from public.employee_access_grants g where g.access_code = v_code);
  end loop;

  v_url := 'premiumsalonos://access?code=' || v_code;

  insert into public.employee_access_grants (
    salon_id,
    created_by,
    employee_name,
    target_user_id,
    access_code,
    access_url,
    granted_features
  ) values (
    p_salon_id,
    v_uid,
    coalesce(nullif(trim(p_employee_name), ''), 'Employee'),
    p_target_user_id,
    v_code,
    v_url,
    v_clean_features
  )
  returning * into v_grant;

  insert into public.activity_logs (salon_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    p_salon_id,
    v_uid,
    'employee_access.granted',
    'employee_access_grants',
    v_grant.id::text,
    jsonb_build_object('employee_name', v_grant.employee_name, 'features', v_clean_features)
  );

  return v_grant;
end;
$$;

revoke all on function public.create_employee_access_grant(uuid, text, uuid, text[]) from public, anon;
grant execute on function public.create_employee_access_grant(uuid, text, uuid, text[]) to authenticated;

-- ============================================================================
-- RPC: Redeem an employee access code or URL
-- ============================================================================
create or replace function public.redeem_employee_access_code(p_code_or_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_raw text := trim(coalesce(p_code_or_url, ''));
  v_code text;
  v_grant public.employee_access_grants;
  v_salon public.salons;
  v_existing_role public.salon_role;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if v_raw = '' then
    raise exception 'Please paste a valid access code or URL' using errcode = '22023';
  end if;

  -- Extract code if a URL was pasted (e.g. ?code=SLN-XXXX-XXXX or /access/SLN-XXXX-XXXX)
  if position('code=' in lower(v_raw)) > 0 then
    v_code := upper(split_part(split_part(v_raw, 'code=', 2), '&', 1));
  elsif position('/' in v_raw) > 0 then
    v_code := upper(regexp_replace(v_raw, '^.*/([^/?#]+)(\?.*)?$', '\1'));
  else
    v_code := upper(v_raw);
  end if;

  v_code := trim(v_code);

  select *
  into v_grant
  from public.employee_access_grants g
  where upper(g.access_code) = v_code
    and g.is_active = true
  limit 1;

  if v_grant.id is null then
    raise exception 'Invalid or revoked access code' using errcode = '22023';
  end if;

  if v_grant.target_user_id is not null and v_grant.target_user_id <> v_uid then
    raise exception 'This access code is assigned to another employee' using errcode = '42501';
  end if;

  select * into v_salon from public.salons s where s.id = v_grant.salon_id;
  if v_salon.id is null or v_salon.status <> 'active' then
    raise exception 'This salon workspace is not active' using errcode = '42501';
  end if;

  select su.role into v_existing_role
  from public.salon_users su
  where su.salon_id = v_grant.salon_id and su.user_id = v_uid;

  if v_existing_role = 'salon_owner' then
    -- Do not downgrade an existing owner; still return granted_features for preview
    null;
  else
    insert into public.salon_users (salon_id, user_id, role, is_active, granted_features)
    values (v_grant.salon_id, v_uid, 'salon_staff', true, v_grant.granted_features)
    on conflict (salon_id, user_id) do update
      set is_active = true,
          granted_features = excluded.granted_features;
  end if;

  update public.employee_access_grants
  set target_user_id = coalesce(target_user_id, v_uid),
      redeemed_at = coalesce(redeemed_at, now()),
      updated_at = now()
  where id = v_grant.id
  returning * into v_grant;

  return jsonb_build_object(
    'salon', to_jsonb(v_salon),
    'role', coalesce(v_existing_role::text, 'salon_staff'),
    'granted_features', to_jsonb(v_grant.granted_features),
    'grant', to_jsonb(v_grant)
  );
end;
$$;

revoke all on function public.redeem_employee_access_code(text) from public, anon;
grant execute on function public.redeem_employee_access_code(text) to authenticated;

-- ============================================================================
-- RPC: Revoke an employee access grant
-- ============================================================================
create or replace function public.revoke_employee_access_grant(p_grant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_grant public.employee_access_grants;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into v_grant from public.employee_access_grants where id = p_grant_id;
  if v_grant.id is null then
    raise exception 'Access grant not found';
  end if;

  if not (
    private.is_platform_admin()
    or private.has_salon_role(v_grant.salon_id, array['salon_owner']::public.salon_role[])
  ) then
    raise exception 'Permission denied' using errcode = '42501';
  end if;

  update public.employee_access_grants
  set is_active = false, updated_at = now()
  where id = p_grant_id;

  if v_grant.target_user_id is not null then
    update public.salon_users
    set is_active = false
    where salon_id = v_grant.salon_id
      and user_id = v_grant.target_user_id
      and role <> 'salon_owner';
  end if;
end;
$$;

revoke all on function public.revoke_employee_access_grant(uuid) from public, anon;
grant execute on function public.revoke_employee_access_grant(uuid) to authenticated;
