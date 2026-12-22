-- Run once in Supabase: SQL Editor > New query > paste this > Run.
-- Lets each client drag-reorder which contact button appears first on their
-- live page. Existing clients get the same order buttons have always shown
-- in, so nothing changes for them until they touch the new drag list.
alter table public.clients
  add column if not exists button_order text[] not null default
  '{call,sms,viber,whatsapp,instagram,facebook,messenger,tiktok,linkedin,website,store,review,map}';
