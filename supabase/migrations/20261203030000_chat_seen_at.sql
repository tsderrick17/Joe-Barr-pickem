-- The clubhouse's new-message envelope (owner, 2026-12-02): when each player last had the pool chat open. A message from someone else after it
-- puts the envelope on the Chat sign. Existing players start caught up.
alter table public.players add column if not exists chat_seen_at timestamptz not null default now();
