create table if not exists stores (
  id text primary key,
  name text not null default 'ROUTE 832 STORE',
  city text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists store_members (
  store_id text not null references stores (id),
  user_id text not null,
  role text not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (store_id, user_id)
);
create index if not exists store_members_user_idx on store_members (user_id);

create table if not exists doc_counters (
  store_id text not null references stores (id),
  kind text not null,
  n integer not null default 0,
  primary key (store_id, kind)
);

create table if not exists categories (
  id text primary key,
  store_id text not null references stores (id),
  name text not null,
  created_at timestamptz not null default now(),
  unique (store_id, name)
);

create table if not exists suppliers (
  id text primary key,
  store_id text not null references stores (id),
  name text not null,
  contact text not null default '',
  whatsapp text not null default '',
  city text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists customers (
  id text primary key,
  store_id text not null references stores (id),
  name text not null,
  phone text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists products (
  id text primary key,
  store_id text not null references stores (id),
  sku text not null,
  name text not null,
  category_id text references categories (id) on delete set null,
  brand text not null default '',
  description text not null default '',
  photo text not null default '',
  supplier_id text references suppliers (id) on delete set null,
  sale_price_cents bigint not null default 0,
  min_stock integer not null default 0,
  notes text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, sku)
);
create index if not exists products_store_idx on products (store_id);

create table if not exists product_price_history (
  id text primary key,
  store_id text not null references stores (id),
  product_id text not null references products (id),
  old_cents bigint not null,
  new_cents bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists purchases (
  id text primary key,
  store_id text not null references stores (id),
  number text not null,
  supplier_id text references suppliers (id),
  purchased_at date not null,
  expected_at date,
  received_at date,
  freight_cents bigint not null default 0 check (freight_cents >= 0),
  fees_cents bigint not null default 0 check (fees_cents >= 0),
  extra_cents bigint not null default 0 check (extra_cents >= 0),
  payment_method text not null default '',
  status text not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (store_id, number)
);
create index if not exists purchases_store_idx on purchases (store_id, purchased_at);

create table if not exists purchase_items (
  id text primary key,
  store_id text not null references stores (id),
  purchase_id text not null references purchases (id),
  product_id text not null references products (id),
  qty_original integer not null,
  unit_cost_cents bigint not null,
  allocated_extra_cents bigint not null default 0,
  landed_total_cents bigint not null,
  qty_planned integer not null default 0,
  qty_transit integer not null default 0,
  qty_unchecked integer not null default 0,
  qty_available integer not null default 0,
  qty_reserved integer not null default 0,
  qty_sold integer not null default 0,
  qty_defective integer not null default 0,
  qty_cancelled integer not null default 0,
  cost_consumed_cents bigint not null default 0,
  created_at timestamptz not null default now(),
  constraint purchase_items_balance check (
    qty_original > 0
    and unit_cost_cents >= 0
    and allocated_extra_cents >= 0
    and landed_total_cents = qty_original * unit_cost_cents + allocated_extra_cents
    and qty_planned >= 0
    and qty_transit >= 0
    and qty_unchecked >= 0
    and qty_available >= 0
    and qty_reserved >= 0
    and qty_sold >= 0
    and qty_defective >= 0
    and qty_cancelled >= 0
    and cost_consumed_cents >= 0
    and cost_consumed_cents <= landed_total_cents
    and qty_planned + qty_transit + qty_unchecked + qty_available + qty_reserved + qty_sold + qty_defective + qty_cancelled = qty_original
  )
);
create index if not exists purchase_items_product_idx on purchase_items (store_id, product_id);
create index if not exists purchase_items_purchase_idx on purchase_items (purchase_id);

create table if not exists stock_movements (
  id text primary key,
  store_id text not null references stores (id),
  product_id text not null references products (id),
  purchase_item_id text references purchase_items (id),
  kind text not null,
  quantity integer not null check (quantity > 0),
  reason text not null default '',
  origin text not null default '',
  occurred_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists stock_movements_store_idx on stock_movements (store_id, occurred_on desc);

create table if not exists reservations (
  id text primary key,
  store_id text not null references stores (id),
  product_id text not null references products (id),
  customer_name text not null default '',
  quantity integer not null check (quantity > 0),
  status text not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists reservation_allocs (
  id text primary key,
  reservation_id text not null references reservations (id),
  purchase_item_id text not null references purchase_items (id),
  quantity integer not null check (quantity > 0)
);

create table if not exists sales (
  id text primary key,
  store_id text not null references stores (id),
  number text not null,
  customer_id text references customers (id),
  customer_name text not null default '',
  sold_at date not null,
  payment_method text not null default '',
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  fees_cents bigint not null default 0 check (fees_cents >= 0),
  delivery_cents bigint not null default 0 check (delivery_cents >= 0),
  notes text not null default '',
  status text not null,
  created_at timestamptz not null default now(),
  unique (store_id, number)
);
create index if not exists sales_store_idx on sales (store_id, sold_at);

create table if not exists sale_items (
  id text primary key,
  store_id text not null references stores (id),
  sale_id text not null references sales (id),
  product_id text not null references products (id),
  purchase_item_id text not null references purchase_items (id),
  quantity integer not null check (quantity > 0),
  qty_returned integer not null default 0 check (qty_returned >= 0 and qty_returned <= quantity),
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  net_revenue_cents bigint not null check (net_revenue_cents >= 0),
  revenue_returned_cents bigint not null default 0 check (revenue_returned_cents >= 0 and revenue_returned_cents <= net_revenue_cents),
  cogs_cents bigint not null check (cogs_cents >= 0),
  cogs_returned_cents bigint not null default 0 check (cogs_returned_cents >= 0 and cogs_returned_cents <= cogs_cents),
  created_at timestamptz not null default now()
);
create index if not exists sale_items_sale_idx on sale_items (sale_id);

create table if not exists sale_returns (
  id text primary key,
  store_id text not null references stores (id),
  sale_id text not null references sales (id),
  sale_item_id text not null references sale_items (id),
  quantity integer not null check (quantity > 0),
  revenue_cents bigint not null check (revenue_cents >= 0),
  cogs_cents bigint not null check (cogs_cents >= 0),
  destination text not null,
  returned_at date not null,
  created_at timestamptz not null default now()
);

create table if not exists expenses (
  id text primary key,
  store_id text not null references stores (id),
  category text not null,
  description text not null,
  amount_cents bigint not null check (amount_cents > 0),
  spent_at date not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists payments (
  id text primary key,
  store_id text not null references stores (id),
  sale_id text references sales (id),
  purchase_id text references purchases (id),
  expense_id text references expenses (id) on delete set null,
  direction text not null,
  amount_cents bigint not null check (amount_cents > 0),
  method text not null default '',
  paid_at date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint payments_direction check (direction in ('in', 'out'))
);
create index if not exists payments_store_idx on payments (store_id, paid_at);

create table if not exists audit_log (
  id text primary key,
  store_id text not null references stores (id),
  user_id text not null,
  action text not null,
  entity text not null,
  entity_id text not null default '',
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists audit_log_store_idx on audit_log (store_id, created_at desc);
