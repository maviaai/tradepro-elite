-- Private workspace: named watchlists, price alerts, manual holdings, and notes.
-- Existing favorites, paper positions, and preferences stay in place.

create table if not exists watchlists (
  id serial primary key,
  user_id text not null,
  name text not null,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists watchlists_user_idx on watchlists (user_id, sort);

create table if not exists watchlist_items (
  watchlist_id integer not null references watchlists (id) on delete cascade,
  user_id text not null,
  symbol text not null,
  sort integer not null default 0,
  primary key (watchlist_id, symbol)
);

create table if not exists price_alerts (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  price numeric not null,
  direction text not null,
  paused boolean not null default false,
  fired_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists price_alerts_user_idx on price_alerts (user_id, created_at desc);

create table if not exists manual_holdings (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  quantity numeric not null,
  entry_price numeric not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists manual_holdings_user_idx on manual_holdings (user_id, created_at desc);

create table if not exists ideas (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists ideas_user_idx on ideas (user_id, created_at desc);

alter table preferences add column if not exists widgets text not null default '';
