-- Run once in Supabase: SQL Editor > New query > paste this > Run.
-- Adds a column to hold where to ship the physical NFC cards for a
-- self-service signup. Safe to run even if it already exists.

alter table public.clients add column if not exists delivery_address text default '';
