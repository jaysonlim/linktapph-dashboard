-- Run once in Supabase: SQL Editor > New query > paste this > Run.
-- Adds the new contact-link columns to an already-existing clients table.
-- Safe to run even if some columns already exist.
alter table public.clients add column if not exists whatsapp text default '';
alter table public.clients add column if not exists messenger text default '';
alter table public.clients add column if not exists tiktok text default '';
alter table public.clients add column if not exists linkedin text default '';
alter table public.clients add column if not exists website text default '';
alter table public.clients add column if not exists store_url text default '';
