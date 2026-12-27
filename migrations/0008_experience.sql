-- Customer experience blob and support tickets. Existing preference columns stay.

alter table preferences add column if not exists experience text not null default '';

create table if not exists support_tickets (
  id serial primary key,
  user_id text not null,
  category text not null,
  subject text not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_user_idx on support_tickets (user_id, updated_at desc);

create table if not exists support_messages (
  id serial primary key,
  ticket_id integer not null references support_tickets (id) on delete cascade,
  user_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);
