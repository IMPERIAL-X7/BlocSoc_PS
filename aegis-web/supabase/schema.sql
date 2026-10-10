-- Operation Aegis: run once in the Supabase SQL editor.
create extension if not exists pgcrypto;

create table if not exists public.submissions (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  user_name   text not null,
  user_email  text,
  part        text not null check (part in ('A', 'B')),
  ii          integer not null,
  area        numeric not null,
  latency     integer,
  j           double precision,
  correct     boolean not null,
  secure      boolean not null,
  category    text not null check (category in ('FAIL', 'A_INSECURE', 'A_SECURE', 'B')),
  graph       jsonb not null,
  graph_hash  text not null,
  report      jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists submissions_user_time on public.submissions (user_id, created_at desc);
create index if not exists submissions_category on public.submissions (category);

-- Only the server (service-role key) reads/writes; no public access.
alter table public.submissions enable row level security;
