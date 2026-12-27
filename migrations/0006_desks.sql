-- Named workspaces, chart templates, scanner presets, and recent markets.
-- Price alerts gain a percent mode and an optional expiry.

create table if not exists desks (
  id serial primary key,
  user_id text not null,
  name text not null,
  widgets text not null default '',
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists desks_user_idx on desks (user_id, sort);

create table if not exists chart_templates (
  id serial primary key,
  user_id text not null,
  name text not null,
  payload text not null,
  created_at timestamptz not null default now()
);

create index if not exists chart_templates_user_idx on chart_templates (user_id, created_at desc);

create table if not exists recent_markets (
  user_id text not null,
  symbol text not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

alter table price_alerts add column if not exists kind text not null default 'price';
alter table price_alerts add column if not exists change_pct numeric;
alter table price_alerts add column if not exists expires_at timestamptz;
