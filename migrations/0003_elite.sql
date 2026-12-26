-- TradePro Elite paper book. Balances are virtual USD. No broker orders.

create table if not exists fx_positions (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  side text not null check (side in ('buy', 'sell')),
  quantity numeric not null,
  entry_price numeric not null,
  stop_loss numeric,
  take_profit numeric,
  leverage numeric not null,
  margin numeric not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  exit_price numeric,
  realized_pnl numeric,
  strategy text not null default '',
  notes text not null default '',
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);

create index if not exists fx_positions_user_idx on fx_positions (user_id, status, opened_at desc);

create table if not exists fx_orders (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  side text not null check (side in ('buy', 'sell')),
  order_type text not null check (order_type in ('limit', 'stop')),
  quantity numeric not null,
  price numeric not null,
  stop_loss numeric,
  take_profit numeric,
  leverage numeric not null,
  margin numeric not null,
  status text not null default 'pending' check (status in ('pending', 'filled', 'cancelled', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fx_orders_user_idx on fx_orders (user_id, status, created_at desc);

create table if not exists preferences (
  user_id text primary key,
  risk_percent numeric not null default 1,
  default_leverage numeric not null default 30,
  peak_equity numeric not null default 100000,
  chart_layout text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists app_events (
  id serial primary key,
  level text not null,
  source text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists app_events_created_idx on app_events (created_at desc);
