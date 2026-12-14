-- Create quotes table for The Design Theory quote requests
create table if not exists public.quotes (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) >= 2 and char_length(name) <= 120),
  email text not null check (char_length(email) <= 200),
  company text not null default '',
  service text not null check (service in ('brand-logo', 'product-logos', 'website-graphics', 'not-sure')),
  budget text not null default '',
  message text not null check (char_length(message) >= 10 and char_length(message) <= 4000),
  status text not null default 'new' check (status in ('new', 'replied', 'won', 'archived')),
  ip text,
  created_at timestamptz not null default now()
);

create index if not exists idx_quotes_status_id
  on public.quotes (status, id desc);

-- Lock down direct public Data API access; Express server connects using service_role / secret key
alter table public.quotes enable row level security;

revoke all on table public.quotes from anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.quotes to service_role;
