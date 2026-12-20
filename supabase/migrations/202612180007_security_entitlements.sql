-- Security hardening: subscription gating, private authorization predicates and tenant-safe foreign keys.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and exists(select 1 from public.platform_admins pa where pa.user_id=(select auth.uid()));
$$;
create or replace function private.is_company_admin(target_company uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and exists(select 1 from public.company_users cu where cu.company_id=target_company and cu.user_id=(select auth.uid()));
$$;
create or replace function private.has_salon_membership(target_salon uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and (private.is_platform_admin()
  or exists(select 1 from public.salon_users su where su.salon_id=target_salon and su.user_id=(select auth.uid()) and su.is_active)
  or exists(select 1 from public.salons s join public.company_users cu on cu.company_id=s.company_id where s.id=target_salon and cu.user_id=(select auth.uid())));
$$;
create or replace function private.has_salon_access(target_salon uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select private.is_platform_admin() or (private.has_salon_membership(target_salon) and exists(
   select 1 from public.salons s where s.id=target_salon and s.status='active'
   and exists(select 1 from public.subscriptions sub where sub.salon_id=s.id and sub.status in ('active','trialing') and sub.expires_at>=current_date)
 ));
$$;
create or replace function private.has_salon_role(target_salon uuid, allowed public.salon_role[])
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.salon_users su where su.salon_id=target_salon and su.user_id=(select auth.uid()) and su.is_active and su.role=any(allowed));
$$;
create or replace function private.has_salon_permission(target_salon uuid, perm_code text)
returns boolean language sql stable security definer set search_path='' as $$
 select private.is_platform_admin() or (private.has_salon_access(target_salon) and (
   exists(select 1 from public.salons s join public.company_users cu on cu.company_id=s.company_id
     join public.role_permissions rp on rp.role_code='company_admin' and rp.permission_code=perm_code
     where s.id=target_salon and cu.user_id=(select auth.uid()))
   or exists(select 1 from public.salon_users su join public.role_permissions rp on rp.role_code=su.role::text and rp.permission_code=perm_code
     where su.salon_id=target_salon and su.user_id=(select auth.uid()) and su.is_active)
 ));
$$;
revoke all on function private.is_platform_admin(),private.is_company_admin(uuid),private.has_salon_membership(uuid),private.has_salon_access(uuid),private.has_salon_role(uuid,public.salon_role[]),private.has_salon_permission(uuid,text) from public,anon;
grant execute on function private.is_platform_admin(),private.is_company_admin(uuid),private.has_salon_membership(uuid),private.has_salon_access(uuid),private.has_salon_role(uuid,public.salon_role[]),private.has_salon_permission(uuid,text) to authenticated;

-- Public API predicates are invoker wrappers only; privileged membership lookups stay in the unexposed schema.
create or replace function public.is_platform_admin() returns boolean language sql stable security invoker set search_path='' as $$ select private.is_platform_admin(); $$;
create or replace function public.is_company_admin(target_company uuid) returns boolean language sql stable security invoker set search_path='' as $$ select private.is_company_admin(target_company); $$;
create or replace function public.has_salon_access(target_salon uuid) returns boolean language sql stable security invoker set search_path='' as $$ select private.has_salon_access(target_salon); $$;
create or replace function public.has_salon_role(target_salon uuid,allowed public.salon_role[]) returns boolean language sql stable security invoker set search_path='' as $$ select private.has_salon_role(target_salon,allowed); $$;
create or replace function public.has_salon_permission(target_salon uuid,perm_code text) returns boolean language sql stable security invoker set search_path='' as $$ select private.has_salon_permission(target_salon,perm_code); $$;
revoke all on function public.is_platform_admin(),public.is_company_admin(uuid),public.has_salon_access(uuid),public.has_salon_role(uuid,public.salon_role[]),public.has_salon_permission(uuid,text) from public,anon;
grant execute on function public.is_platform_admin(),public.is_company_admin(uuid),public.has_salon_access(uuid),public.has_salon_role(uuid,public.salon_role[]),public.has_salon_permission(uuid,text) to authenticated;

-- Keep a salon discoverable to its own members after expiry so the subscription can be renewed.
drop policy if exists "Salon members and platform admins read subscriptions" on public.subscriptions;
drop policy if exists "Salon members and platform admins read subscriptions" on public.subscriptions;
create policy "Members and admins read subscription history" on public.subscriptions for select to authenticated using(
 private.is_platform_admin() or private.has_salon_membership(salon_id));

-- New salons receive a 14-day Basic trial. Existing salons without an assignment receive the same trial.
create or replace function private.start_salon_trial()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_plan uuid;
begin
 select id into v_plan from public.subscription_plans where code='basic' and is_active limit 1;
 if v_plan is null then return new; end if;
 insert into public.subscriptions(salon_id,plan_id,billing_cycle,status,starts_at,expires_at)
 values(new.id,v_plan,'trial','trialing',current_date,current_date+14)
 on conflict do nothing;
 return new;
end;
$$;
revoke all on function private.start_salon_trial() from public,anon,authenticated;
drop trigger if exists salon_trial_on_create on public.salons;
create trigger salon_trial_on_create after insert on public.salons for each row execute function private.start_salon_trial();
insert into public.subscriptions(salon_id,plan_id,billing_cycle,status,starts_at,expires_at)
select s.id,p.id,'trial','trialing',current_date,current_date+14
from public.salons s cross join lateral(select id from public.subscription_plans where code='basic' and is_active limit 1)p
where not exists(select 1 from public.subscriptions sub where sub.salon_id=s.id)
on conflict do nothing;

-- Membership administration must not let managers grant an owner or company role.
create or replace function public.add_salon_member_by_email(
 p_salon_id uuid,p_email text,p_role public.salon_role,p_designation text default 'Stylist',
 p_monthly_salary numeric default 0,p_commission_percent numeric default 0
) returns public.salon_users language plpgsql security definer set search_path='' as $$
declare v_user_id uuid; v_membership public.salon_users; v_actor_role public.salon_role;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.is_platform_admin() and not private.can_grant_staff(p_salon_id,p_role) then raise exception 'Permission denied' using errcode='42501'; end if;
 if p_monthly_salary<0 or p_commission_percent not between 0 and 100 then raise exception 'Invalid compensation values'; end if;
 select id into v_user_id from public.profiles where lower(email)=lower(trim(p_email)) limit 1;
 if v_user_id is null then raise exception 'No registered user found'; end if;
 if v_user_id=(select auth.uid()) and p_role<>'salon_owner' then raise exception 'Invalid self-assignment'; end if;
 insert into public.salon_users(salon_id,user_id,role,is_active) values(p_salon_id,v_user_id,p_role,true)
 on conflict(salon_id,user_id) do update set role=excluded.role,is_active=true returning * into v_membership;
 insert into public.staff_profiles(salon_id,user_id,designation,monthly_salary,commission_percent)
 values(p_salon_id,v_user_id,coalesce(nullif(trim(p_designation),''),'Stylist'),coalesce(p_monthly_salary,0),coalesce(p_commission_percent,0))
 on conflict(salon_id,user_id) do update set designation=excluded.designation,monthly_salary=excluded.monthly_salary,commission_percent=excluded.commission_percent,is_active=true,updated_at=now();
 insert into public.activity_logs(salon_id,actor_id,action,entity_type,entity_id,metadata) values(p_salon_id,(select auth.uid()),'staff.assigned','salon_users',v_user_id::text,jsonb_build_object('role',p_role::text));
 return v_membership;
end; $$;
create or replace function private.can_grant_staff(target_salon uuid,target_role public.salon_role)
returns boolean language sql stable security definer set search_path='' as $$
 select private.has_salon_permission(target_salon,'staff.manage') and (target_role<>'salon_owner'
  or private.has_salon_role(target_salon,array['salon_owner']::public.salon_role[])
  or exists(select 1 from public.salons s join public.company_users cu on cu.company_id=s.company_id where s.id=target_salon and cu.user_id=(select auth.uid())));
$$;
revoke all on function private.can_grant_staff(uuid,public.salon_role) from public,anon;
grant execute on function private.can_grant_staff(uuid,public.salon_role) to authenticated;
insert into public.role_permissions(role_code,permission_code) values('company_admin','staff.manage') on conflict do nothing;
revoke all on function public.add_salon_member_by_email(uuid,text,public.salon_role,text,numeric,numeric) from public,anon;
grant execute on function public.add_salon_member_by_email(uuid,text,public.salon_role,text,numeric,numeric) to authenticated;

-- Tenant-safe composite foreign keys prevent linking records from another salon.
alter table public.service_categories add constraint service_categories_id_salon_unique unique(id,salon_id);
alter table public.services add constraint services_id_salon_unique unique(id,salon_id);
alter table public.services add constraint services_category_same_salon_fk foreign key(category_id,salon_id) references public.service_categories(id,salon_id) on delete set null (category_id) not valid;
alter table public.service_staff add constraint service_staff_service_same_salon_fk foreign key(service_id,salon_id) references public.services(id,salon_id) on delete cascade not valid;
alter table public.service_staff add constraint service_staff_member_same_salon_fk foreign key(salon_id,user_id) references public.salon_users(salon_id,user_id) on delete cascade not valid;
alter table public.customers add constraint customers_id_salon_unique unique(id,salon_id);
alter table public.customer_visits add constraint visits_customer_same_salon_fk foreign key(customer_id,salon_id) references public.customers(id,salon_id) on delete cascade not valid;
alter table public.customer_categories add constraint customer_categories_id_salon_unique unique(id,salon_id);
alter table public.customer_category_members add constraint category_member_customer_same_salon_fk foreign key(customer_id,salon_id) references public.customers(id,salon_id) on delete cascade not valid;
alter table public.customer_category_members add constraint category_member_category_same_salon_fk foreign key(category_id,salon_id) references public.customer_categories(id,salon_id) on delete cascade not valid;
alter table public.bills add constraint bills_id_salon_unique unique(id,salon_id);
alter table public.bills add constraint bills_customer_same_salon_fk foreign key(customer_id,salon_id) references public.customers(id,salon_id) not valid;
alter table public.bill_items add constraint bill_items_bill_same_salon_fk foreign key(bill_id,salon_id) references public.bills(id,salon_id) on delete cascade not valid;
alter table public.bill_items add constraint bill_items_service_same_salon_fk foreign key(service_id,salon_id) references public.services(id,salon_id) not valid;
alter table public.payments add constraint payments_bill_same_salon_fk foreign key(bill_id,salon_id) references public.bills(id,salon_id) not valid;
alter table public.refunds add constraint refunds_bill_same_salon_fk foreign key(bill_id,salon_id) references public.bills(id,salon_id) not valid;

-- Confidental profile fields are shared only inside a salon where the current user is also a member.
create policy "Members view same-salon profiles" on public.profiles for select to authenticated using(
 id=(select auth.uid()) or exists(select 1 from public.salon_users mine join public.salon_users peer on peer.salon_id=mine.salon_id where mine.user_id=(select auth.uid()) and peer.user_id=id and mine.is_active)
);

-- Restrict operational access automatically when a salon is suspended or its trial/subscription expires.
create or replace function public.set_salon_status(p_salon_id uuid,p_status text)
returns public.salons language plpgsql security definer set search_path='' as $$
declare v_salon public.salons;
begin
 if not private.is_platform_admin() then raise exception 'Super Admin access required' using errcode='42501'; end if;
 if p_status not in ('active','suspended','archived') then raise exception 'Invalid salon status'; end if;
 update public.salons set status=p_status,updated_at=now() where id=p_salon_id returning * into v_salon;
 if not found then raise exception 'Salon not found'; end if;
 insert into public.activity_logs(salon_id,actor_id,action,entity_type,entity_id,metadata) values(p_salon_id,(select auth.uid()),'salon.status_changed','salons',p_salon_id::text,jsonb_build_object('status',p_status));
 return v_salon;
end; $$;
revoke all on function public.set_salon_status(uuid,text) from public,anon;
grant execute on function public.set_salon_status(uuid,text) to authenticated;

create or replace function public.assign_salon_subscription(p_salon_id uuid,p_plan_id uuid,p_billing_cycle text,p_amount_paid numeric default 0)
returns public.subscriptions language plpgsql security definer set search_path='' as $$
declare v_sub public.subscriptions; v_plan public.subscription_plans; v_expires date;
begin
 if not private.is_platform_admin() then raise exception 'Super Admin access required' using errcode='42501'; end if;
 if p_billing_cycle not in ('trial','monthly','yearly') or coalesce(p_amount_paid,0)<0 then raise exception 'Invalid subscription details'; end if;
 select * into v_plan from public.subscription_plans where id=p_plan_id and is_active;
 if not found then raise exception 'Active plan not found'; end if;
 v_expires:=case p_billing_cycle when 'trial' then current_date+14 when 'yearly' then current_date+365 else current_date+30 end;
 update public.subscriptions set status='cancelled',updated_at=now() where salon_id=p_salon_id and status in ('active','trialing','past_due');
 insert into public.subscriptions(salon_id,plan_id,billing_cycle,status,amount_paid,starts_at,expires_at)
 values(p_salon_id,p_plan_id,p_billing_cycle,case when p_billing_cycle='trial' then 'trialing' else 'active' end,coalesce(p_amount_paid,0),current_date,v_expires)
 returning * into v_sub;
 update public.salons set feature_flags=v_plan.features,updated_at=now() where id=p_salon_id;
 if not found then raise exception 'Salon not found'; end if;
 insert into public.activity_logs(salon_id,actor_id,action,entity_type,entity_id,metadata) values(p_salon_id,(select auth.uid()),'subscription.assigned','subscriptions',v_sub.id::text,jsonb_build_object('plan',v_plan.code,'cycle',p_billing_cycle,'expires_at',v_expires));
 return v_sub;
end; $$;
revoke all on function public.assign_salon_subscription(uuid,uuid,text,numeric) from public,anon;
grant execute on function public.assign_salon_subscription(uuid,uuid,text,numeric) to authenticated;

-- Remove accidental direct access to internal trigger/metric helpers.
revoke all on function public.refresh_customer_metrics_and_categories(uuid,uuid) from public,anon,authenticated;
revoke all on function public.seed_salon_defaults() from public,anon,authenticated;
revoke all on function public.schedule_recall_from_bill_item() from public,anon,authenticated;
