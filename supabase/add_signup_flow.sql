-- Run once in Supabase: SQL Editor > New query > paste this > Run.
-- Adds self-service signup support: a status column (so a page can be shut
-- off after the fact), a column to remember where the uploaded payment
-- screenshot is stored, a column marking how the row was created, and a
-- private storage bucket to hold those screenshots.
-- Safe to run even if some of this already exists.

alter table public.clients add column if not exists status text not null default 'active';
alter table public.clients add column if not exists payment_proof_path text default '';
alter table public.clients add column if not exists created_via text default 'admin';

insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;
