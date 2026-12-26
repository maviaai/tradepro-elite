-- Account identity, notices, and sign-in audit. Existing rows keep their data.

alter table profiles add column if not exists username text;
alter table profiles add column if not exists phone text not null default '';
alter table profiles add column if not exists country text not null default '';
alter table profiles add column if not exists avatar text not null default '';
alter table profiles add column if not exists terms_accepted_at timestamptz;
alter table profiles add column if not exists totp_secret text;
alter table profiles add column if not exists totp_enabled boolean not null default false;
alter table profiles add column if not exists mfa_until timestamptz;

create unique index if not exists profiles_username_uidx on profiles (lower(username)) where username is not null;

create table if not exists notifications (
  id serial primary key,
  user_id text not null,
  kind text not null,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists login_activity (
  id serial primary key,
  user_id text,
  email text not null default '',
  success boolean not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists login_activity_email_idx on login_activity (email, created_at desc);

create table if not exists announcements (
  id serial primary key,
  title text not null,
  body text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists email_changes (
  id serial primary key,
  user_id text not null,
  new_email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists email_changes_user_idx on email_changes (user_id, created_at desc);
