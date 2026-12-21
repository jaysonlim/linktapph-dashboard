-- Run once in Supabase: SQL Editor > New query > Run
create table if not exists public.clients (
  id uuid primary key references auth.users(id) on delete cascade,
  slug text unique not null,
  name text not null default 'Your Business',
  tagline text default '',
  location text default '',
  phone text default '',
  email text default '',
  viber text default '',
  whatsapp text default '',
  instagram text default '',
  facebook text default '',
  messenger text default '',
  tiktok text default '',
  linkedin text default '',
  website text default '',
  store_url text default '',
  review_url text default '',
  map_url text default '',
  show_buttons text[] not null default array['call','sms','viber','instagram','review'],
  updated_at timestamptz not null default now()
);

alter table public.clients enable row level security;

-- Each logged-in client can read and edit only their own row.
create policy "client reads own row" on public.clients
  for select using (auth.uid() = id);
create policy "client updates own row" on public.clients
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- New client rows are created by you (admin), not by clients.
