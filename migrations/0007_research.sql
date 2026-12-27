-- Saved backtests and public research posts. Hidden posts stay in the table for moderation.

create table if not exists strategies (
  id serial primary key,
  user_id text not null,
  name text not null,
  symbol text not null,
  interval text not null,
  rule text not null,
  params text not null,
  created_at timestamptz not null default now()
);

create index if not exists strategies_user_idx on strategies (user_id, created_at desc);

create table if not exists posts (
  id serial primary key,
  user_id text not null,
  symbol text not null,
  title text not null,
  body text not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists posts_visible_idx on posts (hidden, created_at desc);

create table if not exists post_comments (
  id serial primary key,
  post_id integer not null references posts (id) on delete cascade,
  user_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists post_likes (
  post_id integer not null references posts (id) on delete cascade,
  user_id text not null,
  primary key (post_id, user_id)
);

create table if not exists post_reports (
  id serial primary key,
  post_id integer not null,
  user_id text not null,
  reason text not null,
  created_at timestamptz not null default now()
);
