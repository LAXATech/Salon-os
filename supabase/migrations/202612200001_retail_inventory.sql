-- Retail catalog, supplier purchasing, returns, and auditable stock movements.

alter table public.salons
  add column if not exists upi_id text not null default '',
  add column if not exists counter_name text not null default '',
  add column if not exists business_logo_url text not null default '';

alter table public.bill_items
  add column if not exists product_id uuid;

create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  color text not null default '#7667E8',
  created_at timestamptz not null default now(),
  unique (id, salon_id),
  unique (salon_id, name)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  category_id uuid,
  name text not null check (length(trim(name)) between 1 and 160),
  description text not null default '',
  sku text not null default '',
  barcode text not null default '',
  unit text not null default 'pcs' check (length(trim(unit)) between 1 and 24),
  cost_price numeric(12,2) not null default 0 check (cost_price >= 0),
  sale_price numeric(12,2) not null default 0 check (sale_price >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  stock_on_hand numeric(12,3) not null default 0 check (stock_on_hand >= 0),
  reorder_level numeric(12,3) not null default 0 check (reorder_level >= 0),
  image_url text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (category_id, salon_id)
    references public.product_categories(id, salon_id) on delete set null (category_id)
);

create unique index if not exists products_salon_sku_unique
  on public.products(salon_id, lower(sku)) where sku <> '';
create unique index if not exists products_salon_barcode_unique
  on public.products(salon_id, barcode) where barcode <> '';
create index if not exists products_salon_name_idx on public.products(salon_id, name);
create index if not exists products_low_stock_idx
  on public.products(salon_id, stock_on_hand, reorder_level) where is_active;

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 160),
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  tax_number text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, salon_id)
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  supplier_id uuid,
  invoice_number text not null default '',
  subtotal numeric(12,2) not null check (subtotal >= 0),
  tax_amount numeric(12,2) not null check (tax_amount >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
  returned_amount numeric(12,2) not null default 0 check (returned_amount >= 0),
  payment_status text not null default 'due'
    check (payment_status in ('paid', 'partial', 'due')),
  notes text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (supplier_id, salon_id)
    references public.suppliers(id, salon_id) on delete set null (supplier_id)
);

create index if not exists purchases_salon_created_idx on public.purchases(salon_id, created_at desc);
create index if not exists purchases_supplier_idx on public.purchases(supplier_id, created_at desc);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null,
  salon_id uuid not null references public.salons(id) on delete cascade,
  product_id uuid not null,
  product_name text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  returned_quantity numeric(12,3) not null default 0 check (returned_quantity >= 0),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (purchase_id, salon_id)
    references public.purchases(id, salon_id) on delete cascade,
  foreign key (product_id, salon_id)
    references public.products(id, salon_id),
  check (returned_quantity <= quantity)
);

create table if not exists public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  purchase_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null check (length(trim(reason)) >= 2),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (id, salon_id),
  foreign key (purchase_id, salon_id)
    references public.purchases(id, salon_id)
);

create table if not exists public.purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null,
  purchase_item_id uuid not null,
  salon_id uuid not null references public.salons(id) on delete cascade,
  product_id uuid not null,
  quantity numeric(12,3) not null check (quantity > 0),
  amount numeric(12,2) not null check (amount > 0),
  foreign key (return_id, salon_id)
    references public.purchase_returns(id, salon_id) on delete cascade,
  foreign key (purchase_item_id, salon_id)
    references public.purchase_items(id, salon_id),
  foreign key (product_id, salon_id)
    references public.products(id, salon_id)
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  product_id uuid not null,
  movement_type text not null check (
    movement_type in ('purchase', 'purchase_return', 'adjustment', 'sale', 'sale_return')
  ),
  quantity_change numeric(12,3) not null check (quantity_change <> 0),
  unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0),
  reference_type text not null default '',
  reference_id uuid,
  reason text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  foreign key (product_id, salon_id)
    references public.products(id, salon_id)
);

create index if not exists stock_movements_product_idx
  on public.stock_movements(salon_id, product_id, created_at desc);
create index if not exists purchase_return_purchase_idx
  on public.purchase_returns(salon_id, purchase_id, created_at desc);

alter table public.bill_items
  add constraint bill_items_product_same_salon_fk
  foreign key (product_id, salon_id)
  references public.products(id, salon_id) not valid;

insert into public.permissions (code, module, description) values
  ('inventory.view', 'inventory', 'View products, stock, suppliers, and purchase history'),
  ('inventory.manage', 'inventory', 'Manage products, suppliers, and stock adjustments'),
  ('purchases.manage', 'inventory', 'Receive purchases and record supplier returns')
on conflict (code) do nothing;

insert into public.role_permissions (role_code, permission_code)
select role_code, permission_code
from (values
  ('salon_owner', 'inventory.view'),
  ('salon_owner', 'inventory.manage'),
  ('salon_owner', 'purchases.manage'),
  ('salon_manager', 'inventory.view'),
  ('salon_manager', 'inventory.manage'),
  ('salon_manager', 'purchases.manage'),
  ('salon_staff', 'inventory.view'),
  ('company_admin', 'inventory.view'),
  ('company_admin', 'inventory.manage'),
  ('company_admin', 'purchases.manage')
) as grants(role_code, permission_code)
on conflict (role_code, permission_code) do nothing;

alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.purchase_returns enable row level security;
alter table public.purchase_return_items enable row level security;
alter table public.stock_movements enable row level security;

create policy "Salon members read product categories" on public.product_categories
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Managers manage product categories" on public.product_categories
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'inventory.manage'))
  with check (public.has_salon_permission(salon_id, 'inventory.manage'));

create policy "Salon members read products" on public.products
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Managers manage products" on public.products
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'inventory.manage'))
  with check (public.has_salon_permission(salon_id, 'inventory.manage'));

create policy "Salon members read suppliers" on public.suppliers
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Managers manage suppliers" on public.suppliers
  for all to authenticated
  using (public.has_salon_permission(salon_id, 'inventory.manage'))
  with check (public.has_salon_permission(salon_id, 'inventory.manage'));

create policy "Salon members read purchases" on public.purchases
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read purchase items" on public.purchase_items
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read purchase returns" on public.purchase_returns
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read purchase return items" on public.purchase_return_items
  for select to authenticated using (public.has_salon_access(salon_id));
create policy "Salon members read stock movements" on public.stock_movements
  for select to authenticated using (public.has_salon_access(salon_id));

grant select on public.product_categories, public.products, public.suppliers,
  public.purchases, public.purchase_items, public.purchase_returns,
  public.purchase_return_items, public.stock_movements to authenticated;

create or replace function public.receive_inventory_purchase(
  p_salon_id uuid,
  p_supplier_id uuid,
  p_invoice_number text,
  p_items jsonb,
  p_amount_paid numeric default 0,
  p_notes text default ''
)
returns public.purchases language plpgsql security definer set search_path = '' as $$
declare
  v_purchase public.purchases;
  v_product public.products;
  v_item jsonb;
  v_product_id uuid;
  v_qty numeric(12,3);
  v_cost numeric(12,2);
  v_tax numeric(5,2);
  v_subtotal numeric(12,2) := 0;
  v_tax_total numeric(12,2) := 0;
  v_total numeric(12,2);
  v_paid numeric(12,2);
  v_line numeric(12,2);
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not public.has_salon_permission(p_salon_id, 'purchases.manage') then
    raise exception 'Permission denied for purchases' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one purchase item is required' using errcode = '22023';
  end if;
  if p_supplier_id is not null and not exists (
    select 1 from public.suppliers s where s.id = p_supplier_id and s.salon_id = p_salon_id and s.is_active
  ) then raise exception 'Supplier is unavailable in this salon' using errcode = '22023'; end if;

  for v_product_id in
    select distinct (value ->> 'product_id')::uuid
    from jsonb_array_elements(p_items)
    order by 1
  loop
    select * into v_product from public.products
      where id = v_product_id and salon_id = p_salon_id and is_active
      for update;
    if not found then raise exception 'Product is unavailable in this salon' using errcode = '22023'; end if;
  end loop;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item ->> 'quantity')::numeric, 0);
    v_cost := coalesce((v_item ->> 'unit_cost')::numeric, 0);
    v_tax := coalesce((v_item ->> 'tax_rate')::numeric, 0);
    if v_qty <= 0 or v_qty > 1000000 or v_cost < 0 or v_tax not between 0 and 100 then
      raise exception 'Invalid purchase item values' using errcode = '22023';
    end if;
    select * into v_product from public.products
      where id = (v_item ->> 'product_id')::uuid and salon_id = p_salon_id and is_active;
    if not found then raise exception 'Product is unavailable in this salon' using errcode = '22023'; end if;
    v_line := round(v_qty * v_cost, 2);
    v_subtotal := v_subtotal + v_line;
    v_tax_total := v_tax_total + round(v_line * v_tax / 100, 2);
  end loop;

  v_total := round(v_subtotal + v_tax_total, 2);
  v_paid := round(coalesce(p_amount_paid, 0), 2);
  if v_paid < 0 or v_paid > v_total then raise exception 'Invalid amount paid' using errcode = '22023'; end if;

  insert into public.purchases (
    salon_id, supplier_id, invoice_number, subtotal, tax_amount, total_amount,
    amount_paid, payment_status, notes, created_by
  ) values (
    p_salon_id, p_supplier_id, coalesce(trim(p_invoice_number), ''), v_subtotal, v_tax_total,
    v_total, v_paid,
    case when v_paid = v_total then 'paid' when v_paid > 0 then 'partial' else 'due' end,
    coalesce(p_notes, ''), auth.uid()
  ) returning * into v_purchase;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::numeric;
    v_cost := (v_item ->> 'unit_cost')::numeric;
    v_tax := coalesce((v_item ->> 'tax_rate')::numeric, 0);
    select * into v_product from public.products
      where id = (v_item ->> 'product_id')::uuid and salon_id = p_salon_id
      for update;
    v_line := round(v_qty * v_cost * (1 + v_tax / 100), 2);

    insert into public.purchase_items (
      purchase_id, salon_id, product_id, product_name, quantity, unit_cost, tax_rate, line_total
    ) values (
      v_purchase.id, p_salon_id, v_product.id, v_product.name, v_qty, v_cost, v_tax, v_line
    );
    update public.products
      set stock_on_hand = stock_on_hand + v_qty, cost_price = v_cost, updated_at = now()
      where id = v_product.id and salon_id = p_salon_id;
    insert into public.stock_movements (
      salon_id, product_id, movement_type, quantity_change, unit_cost, reference_type,
      reference_id, reason, created_by
    ) values (
      p_salon_id, v_product.id, 'purchase', v_qty, v_cost, 'purchase', v_purchase.id,
      'Stock received', auth.uid()
    );
  end loop;

  return v_purchase;
end;
$$;

create or replace function public.adjust_inventory_stock(
  p_product_id uuid,
  p_quantity_change numeric,
  p_reason text
)
returns public.products language plpgsql security definer set search_path = '' as $$
declare
  v_product public.products;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if coalesce(p_quantity_change, 0) = 0 or abs(p_quantity_change) > 1000000
    or length(trim(coalesce(p_reason, ''))) < 2 then
    raise exception 'Enter a valid stock adjustment and reason' using errcode = '22023';
  end if;
  select * into v_product from public.products where id = p_product_id for update;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;
  if not public.has_salon_permission(v_product.salon_id, 'inventory.manage') then
    raise exception 'Permission denied for stock adjustments' using errcode = '42501';
  end if;
  if v_product.stock_on_hand + p_quantity_change < 0 then
    raise exception 'Adjustment would make stock negative' using errcode = '22023';
  end if;
  update public.products
    set stock_on_hand = stock_on_hand + p_quantity_change, updated_at = now()
    where id = v_product.id returning * into v_product;
  insert into public.stock_movements (
    salon_id, product_id, movement_type, quantity_change, unit_cost, reference_type, reason, created_by
  ) values (
    v_product.salon_id, v_product.id, 'adjustment', p_quantity_change, v_product.cost_price,
    'manual', trim(p_reason), auth.uid()
  );
  return v_product;
end;
$$;

create or replace function public.record_purchase_return(
  p_purchase_id uuid,
  p_items jsonb,
  p_reason text
)
returns public.purchase_returns language plpgsql security definer set search_path = '' as $$
declare
  v_purchase public.purchases;
  v_return public.purchase_returns;
  v_purchase_item public.purchase_items;
  v_product public.products;
  v_item jsonb;
  v_qty numeric(12,3);
  v_amount numeric(12,2);
  v_total numeric(12,2) := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found then raise exception 'Purchase not found' using errcode = 'P0002'; end if;
  if not public.has_salon_permission(v_purchase.salon_id, 'purchases.manage') then
    raise exception 'Permission denied for purchase returns' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
    or length(trim(coalesce(p_reason, ''))) < 2 then
    raise exception 'Select items and enter a return reason' using errcode = '22023';
  end if;

  for v_item in
    select jsonb_build_object(
      'purchase_item_id', value ->> 'purchase_item_id',
      'quantity', sum((value ->> 'quantity')::numeric)
    )
    from jsonb_array_elements(p_items)
    group by value ->> 'purchase_item_id'
    order by value ->> 'purchase_item_id'
  loop
    v_qty := coalesce((v_item ->> 'quantity')::numeric, 0);
    if v_qty <= 0 then raise exception 'Return quantity must be positive' using errcode = '22023'; end if;
    select * into v_purchase_item from public.purchase_items
      where id = (v_item ->> 'purchase_item_id')::uuid
        and purchase_id = p_purchase_id and salon_id = v_purchase.salon_id
      for update;
    if not found or v_purchase_item.returned_quantity + v_qty > v_purchase_item.quantity then
      raise exception 'Return quantity exceeds the remaining purchased quantity' using errcode = '22023';
    end if;
    select * into v_product from public.products
      where id = v_purchase_item.product_id and salon_id = v_purchase.salon_id
      for update;
    if v_product.stock_on_hand < v_qty then
      raise exception 'Cannot return more stock than is currently on hand' using errcode = '22023';
    end if;
    v_amount := round(
      (v_purchase_item.returned_quantity + v_qty) * v_purchase_item.line_total / v_purchase_item.quantity,
      2
    ) - coalesce((
      select sum(pri.amount) from public.purchase_return_items pri
      where pri.purchase_item_id = v_purchase_item.id
    ), 0);
    if v_amount <= 0 then
      raise exception 'Return value is below the minimum currency unit' using errcode = '22023';
    end if;
    v_total := v_total + v_amount;
  end loop;

  insert into public.purchase_returns (salon_id, purchase_id, amount, reason, created_by)
  values (v_purchase.salon_id, v_purchase.id, v_total, trim(p_reason), auth.uid())
  returning * into v_return;

  for v_item in
    select jsonb_build_object(
      'purchase_item_id', value ->> 'purchase_item_id',
      'quantity', sum((value ->> 'quantity')::numeric)
    )
    from jsonb_array_elements(p_items)
    group by value ->> 'purchase_item_id'
    order by value ->> 'purchase_item_id'
  loop
    v_qty := (v_item ->> 'quantity')::numeric;
    select * into v_purchase_item from public.purchase_items
      where id = (v_item ->> 'purchase_item_id')::uuid and purchase_id = p_purchase_id
      for update;
    select * into v_product from public.products where id = v_purchase_item.product_id for update;
    v_amount := round(
      (v_purchase_item.returned_quantity + v_qty) * v_purchase_item.line_total / v_purchase_item.quantity,
      2
    ) - coalesce((
      select sum(pri.amount) from public.purchase_return_items pri
      where pri.purchase_item_id = v_purchase_item.id
    ), 0);
    update public.purchase_items
      set returned_quantity = returned_quantity + v_qty where id = v_purchase_item.id;
    update public.products
      set stock_on_hand = stock_on_hand - v_qty, updated_at = now() where id = v_product.id;
    insert into public.purchase_return_items (
      return_id, purchase_item_id, salon_id, product_id, quantity, amount
    ) values (
      v_return.id, v_purchase_item.id, v_purchase.salon_id, v_product.id, v_qty, v_amount
    );
    insert into public.stock_movements (
      salon_id, product_id, movement_type, quantity_change, unit_cost, reference_type,
      reference_id, reason, created_by
    ) values (
      v_purchase.salon_id, v_product.id, 'purchase_return', -v_qty, v_purchase_item.unit_cost,
      'purchase_return', v_return.id, trim(p_reason), auth.uid()
    );
  end loop;

  update public.purchases
    set returned_amount = returned_amount + v_total
    where id = v_purchase.id;
  return v_return;
end;
$$;

revoke all on function public.receive_inventory_purchase(uuid,uuid,text,jsonb,numeric,text) from public, anon;
grant execute on function public.receive_inventory_purchase(uuid,uuid,text,jsonb,numeric,text) to authenticated;
revoke all on function public.adjust_inventory_stock(uuid,numeric,text) from public, anon;
grant execute on function public.adjust_inventory_stock(uuid,numeric,text) to authenticated;
revoke all on function public.record_purchase_return(uuid,jsonb,text) from public, anon;
grant execute on function public.record_purchase_return(uuid,jsonb,text) to authenticated;
