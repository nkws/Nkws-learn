-- ============================================================================
-- 和Koko聊天: every turn of the Mandarin chat, so a parent can read it back and
-- the server can count turns against the daily limit.
-- ============================================================================
-- Additive only: one new table. The app's server writes to it with the service
-- role key; a signed-in parent can only READ their own rows, and nobody can
-- write from the browser.
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → paste this → Run. Idempotent.
-- Until it is run, the chat refuses to start.
-- ============================================================================
create table if not exists public.koko_chats (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references auth.users on delete cascade,
  child_id      uuid        not null references public.children(id) on delete cascade,
  chat_id       uuid        not null,          -- one conversation
  topic         text        not null,
  child_text    text        not null,
  koko_text     text,                          -- null = the reply failed
  english       text,
  tell_parent   boolean     not null default false,
  model         text,
  input_tokens  int,
  output_tokens int,
  created_at    timestamptz not null default now()
);
create index if not exists koko_chats_user_created_idx on public.koko_chats (user_id, created_at);
create index if not exists koko_chats_chat_idx on public.koko_chats (chat_id, created_at);

alter table public.koko_chats enable row level security;
drop policy if exists "Owner can read their Koko chats" on public.koko_chats;
create policy "Owner can read their Koko chats"
  on public.koko_chats
  for select
  using (user_id = auth.uid());
