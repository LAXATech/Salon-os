-- Allow owners to include the new inventory area in employee access grants.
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
    'dashboard', 'billing', 'customers', 'services', 'staff', 'marketing',
    'inventory', 'reports', 'settings'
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

  loop
    v_code := 'SLN-' || upper(substr(replace(extensions.gen_random_uuid()::text, '-', ''), 1, 4))
              || '-' || upper(substr(replace(extensions.gen_random_uuid()::text, '-', ''), 5, 4));
    exit when not exists (select 1 from public.employee_access_grants g where g.access_code = v_code);
  end loop;

  v_url := 'premiumsalonos://access?code=' || v_code;

  insert into public.employee_access_grants (
    salon_id, created_by, employee_name, target_user_id, access_code, access_url, granted_features
  ) values (
    p_salon_id, v_uid, coalesce(nullif(trim(p_employee_name), ''), 'Employee'),
    p_target_user_id, v_code, v_url, v_clean_features
  )
  returning * into v_grant;

  insert into public.activity_logs (salon_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    p_salon_id, v_uid, 'employee_access.granted', 'employee_access_grants',
    v_grant.id::text, jsonb_build_object('employee_name', v_grant.employee_name, 'features', v_clean_features)
  );

  return v_grant;
end;
$$;

revoke all on function public.create_employee_access_grant(uuid, text, uuid, text[]) from public, anon;
grant execute on function public.create_employee_access_grant(uuid, text, uuid, text[]) to authenticated;
