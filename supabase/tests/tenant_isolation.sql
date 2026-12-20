-- Run after migrations with: psql -v ON_ERROR_STOP=1 -f supabase/tests/tenant_isolation.sql
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000101','alpha@example.test','{"full_name":"Alpha Owner"}'),
 ('00000000-0000-0000-0000-000000000202','beta@example.test','{"full_name":"Beta Owner"}')
on conflict(id) do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select public.create_salon('Tenant Alpha');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000202',true);
select public.create_salon('Tenant Beta');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
do $$
declare visible_count integer;
begin
  select count(*) into visible_count from public.salons;
  if visible_count <> 1 then raise exception 'Tenant isolation failed: expected 1 visible salon, got %',visible_count; end if;
  if exists(select 1 from public.salons where name='Tenant Beta') then raise exception 'Tenant isolation failed: Alpha can see Beta salon'; end if;
  if not exists(select 1 from public.salons where name='Tenant Alpha') then raise exception 'Owner cannot see own salon'; end if;
end $$;

do $$
begin
  begin
    insert into public.customers(salon_id,full_name,phone,created_by)
    select id,'Cross Tenant','+10000000002',(select auth.uid()) from public.salons where name='Tenant Beta';
    raise exception 'Tenant isolation failed: cross-tenant customer insert succeeded';
  exception when insufficient_privilege then
    null;
  end;
end $$;

reset role;
rollback;
