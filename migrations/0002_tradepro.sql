-- TradePro paper-trading schema. All balances are virtual.

create table if not exists profiles (
  user_id text primary key,
  display_name text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  seeded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists wallets (
  user_id text not null,
  asset text not null,
  available numeric not null default 0,
  locked numeric not null default 0,
  primary key (user_id, asset)
);

create table if not exists positions (
  user_id text not null,
  asset text not null,
  quantity numeric not null default 0,
  avg_cost numeric not null default 0,
  primary key (user_id, asset)
);

create table if not exists favorites (
  user_id text not null,
  symbol text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

create table if not exists orders (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  base_asset text not null,
  quote_asset text not null default 'USDT',
  side text not null check (side in ('buy', 'sell')),
  order_type text not null check (order_type in ('market', 'limit')),
  price numeric,
  stop_loss numeric,
  take_profit numeric,
  quantity numeric not null,
  reserved numeric not null default 0,
  filled_qty numeric not null default 0,
  avg_fill_price numeric,
  status text not null default 'open' check (status in ('open', 'filled', 'cancelled', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_idx on orders (user_id, status, created_at);

create table if not exists trades (
  id serial primary key,
  user_id text not null,
  order_id integer,
  symbol text not null,
  side text not null,
  price numeric not null,
  quantity numeric not null,
  quote_qty numeric not null,
  fee numeric not null default 0,
  realized_pnl numeric not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists trades_user_idx on trades (user_id, created_at desc);

create table if not exists ledger (
  id serial primary key,
  user_id text not null,
  asset text not null,
  kind text not null,
  amount numeric not null,
  status text not null default 'completed',
  note text not null default '',
  simulated boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists ledger_user_idx on ledger (user_id, created_at desc);

create table if not exists protections (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  base_asset text not null,
  quantity numeric not null,
  stop_loss numeric,
  take_profit numeric,
  status text not null default 'active' check (status in ('active', 'triggered', 'cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists protections_user_idx on protections (user_id, status);

create table if not exists market_settings (
  symbol text primary key,
  enabled boolean not null default true
);

create table if not exists auth_codes (
  id serial primary key,
  email text not null,
  purpose text not null check (purpose in ('reset', 'verify')),
  code_hash text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists auth_codes_lookup_idx on auth_codes (email, purpose, created_at desc);
