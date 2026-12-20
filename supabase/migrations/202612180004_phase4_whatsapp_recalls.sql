-- Premium Salon OS: Phase 4 — WhatsApp Marketing Automation & Service Recall Reminders

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 160),
  campaign_type text not null default 'promotional' check (campaign_type in ('promotional', 'birthday', 'festival', 'recall')),
  target_scope text not null default 'all' check (target_scope in ('all', 'category', 'individual')),
  target_category_id uuid references public.customer_categories(id) on delete set null,
  template_name text not null default 'salon_offer_general',
  message_body text not null check (length(trim(message_body)) >= 2),
  poster_url text not null default '',
  status text not null default 'queued' check (status in ('draft', 'queued', 'sending', 'completed', 'failed')),
  total_recipients integer not null default 0,
  sent_count integer not null default 0,
  delivered_count integer not null default 0,
  failed_count integer not null default 0,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  recipient_phone text not null,
  message_type text not null default 'campaign' check (message_type in ('campaign', 'invoice', 'recall')),
  template_name text not null default '',
  body text not null,
  media_url text not null default '',
  provider_message_id text,
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'skipped_opt_out')),
  error_message text not null default '',
  sent_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.reminder_settings (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  service_id uuid references public.services(id) on delete cascade,
  service_keyword text not null default '',
  reminder_days integer not null check (reminder_days between 1 and 365),
  template_name text not null default 'service_recall_reminder',
  message_template text not null default 'Hi {{name}}, it is time for your next {{service}} at {{salon}}! Reply to book.',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  bill_id uuid references public.bills(id) on delete set null,
  service_id uuid references public.services(id) on delete set null,
  service_name text not null,
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'delivered', 'cancelled', 'failed')),
  message_id uuid references public.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (salon_id, customer_id, service_name, due_date)
);

create index if not exists campaigns_salon_idx on public.campaigns(salon_id, created_at desc);
create index if not exists messages_salon_status_idx on public.messages(salon_id, status, created_at desc);
create index if not exists messages_provider_idx on public.messages(provider_message_id);
create index if not exists reminder_settings_salon_idx on public.reminder_settings(salon_id);
create index if not exists reminders_due_idx on public.reminders(salon_id, status, due_date);

alter table public.campaigns enable row level security;
alter table public.messages enable row level security;
alter table public.reminder_settings enable row level security;
alter table public.reminders enable row level security;

create policy "Salon members read campaigns" on public.campaigns
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Authorized manage campaigns" on public.campaigns
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'marketing.manage'))
  with check (public.has_salon_permission(salon_id, 'marketing.manage'));

create policy "Salon members read messages" on public.messages
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Authorized manage messages" on public.messages
  for insert to authenticated
  with check (public.has_salon_permission(salon_id, 'marketing.manage') or public.has_salon_permission(salon_id, 'billing.create'));

create policy "Salon members read reminder settings" on public.reminder_settings
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Authorized manage reminder settings" on public.reminder_settings
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'marketing.manage'))
  with check (public.has_salon_permission(salon_id, 'marketing.manage'));

create policy "Salon members read reminders" on public.reminders
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Authorized manage reminders" on public.reminders
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'marketing.manage'))
  with check (public.has_salon_permission(salon_id, 'marketing.manage'));

grant select, insert, update, delete on public.campaigns, public.reminder_settings, public.reminders to authenticated;
grant select, insert on public.messages to authenticated;

-- Automatically schedule service recall reminders when bill_items are inserted
create or replace function public.schedule_recall_from_bill_item()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_customer public.customers;
  v_rule public.reminder_settings;
begin
  select * into v_bill from public.bills where id = new.bill_id;
  if v_bill.customer_id is null or v_bill.status <> 'completed' then
    return new;
  end if;

  select * into v_customer from public.customers where id = v_bill.customer_id;
  if not found or v_customer.opted_out = true or v_customer.marketing_consent = false then
    return new;
  end if;

  for v_rule in
    select * from public.reminder_settings
    where salon_id = new.salon_id and is_active = true
      and (
        (service_id is not null and service_id = new.service_id)
        or (service_id is null and service_keyword <> '' and lower(new.item_name) like '%' || lower(service_keyword) || '%')
      )
  loop
    insert into public.reminders (
      salon_id, customer_id, bill_id, service_id, service_name, due_date, status
    ) values (
      new.salon_id, v_bill.customer_id, v_bill.id, new.service_id, new.item_name,
      (current_date + v_rule.reminder_days), 'pending'
    )
    on conflict (salon_id, customer_id, service_name, due_date) do nothing;
  end loop;

  return new;
end;
$$;

drop trigger if exists on_bill_item_schedule_recall on public.bill_items;
create trigger on_bill_item_schedule_recall
  after insert on public.bill_items
  for each row execute procedure public.schedule_recall_from_bill_item();

-- Queue a WhatsApp campaign respecting marketing_consent and opted_out
create or replace function public.create_whatsapp_campaign(
  p_salon_id uuid,
  p_title text,
  p_campaign_type text,
  p_target_scope text,
  p_target_category_id uuid,
  p_customer_ids uuid[],
  p_template_name text,
  p_message_body text,
  p_poster_url text default ''
)
returns public.campaigns language plpgsql security definer set search_path = '' as $$
declare
  v_campaign public.campaigns;
  v_cust record;
  v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not public.has_salon_permission(p_salon_id, 'marketing.manage') then
    raise exception 'Permission denied for marketing' using errcode = '42501';
  end if;

  insert into public.campaigns (
    salon_id, title, campaign_type, target_scope, target_category_id,
    template_name, message_body, poster_url, status, created_by
  ) values (
    p_salon_id, trim(p_title), p_campaign_type, p_target_scope, p_target_category_id,
    coalesce(nullif(trim(p_template_name), ''), 'salon_offer_general'),
    trim(p_message_body), coalesce(p_poster_url, ''), 'queued', auth.uid()
  ) returning * into v_campaign;

  for v_cust in
    select c.id, c.phone, c.full_name
    from public.customers c
    where c.salon_id = p_salon_id
      and c.marketing_consent = true
      and c.opted_out = false
      and (
        p_target_scope = 'all'
        or (p_target_scope = 'category' and exists (
          select 1 from public.customer_category_members ccm
          where ccm.category_id = p_target_category_id and ccm.customer_id = c.id
        ))
        or (p_target_scope = 'individual' and c.id = any(coalesce(p_customer_ids, '{}')))
      )
  loop
    insert into public.messages (
      salon_id, campaign_id, customer_id, recipient_phone, message_type,
      template_name, body, media_url, status
    ) values (
      p_salon_id, v_campaign.id, v_cust.id, v_cust.phone, 'campaign',
      v_campaign.template_name,
      replace(v_campaign.message_body, '{{name}}', v_cust.full_name),
      v_campaign.poster_url,
      'queued'
    );
    v_count := v_count + 1;
  end loop;

  update public.campaigns set total_recipients = v_count where id = v_campaign.id returning * into v_campaign;
  return v_campaign;
end;
$$;

revoke all on function public.create_whatsapp_campaign(uuid, text, text, text, uuid, uuid[], text, text, text) from public, anon;
grant execute on function public.create_whatsapp_campaign(uuid, text, text, text, uuid, uuid[], text, text, text) to authenticated;
