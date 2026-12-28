-- The Treasurer's page goes live (owner, 2026-12-28): Steve keeps who has paid into each pool and which pools have paid out.
-- Checkmarks only; the app never moves money. A row means "ticked".
alter table public.players add column if not exists is_treasurer boolean not null default false;

update public.players set is_treasurer = true
where first_name = 'Steve' and active
  and (select count(*) from public.players where first_name = 'Steve' and active) = 1;

create table if not exists public.treasurer_payments (
  season_year integer not null,
  player_id uuid not null references public.players(id) on delete cascade,
  pool text not null check (pool in ('pickem', 'survivor', 'bowl')),
  marked_by uuid references public.players(id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (season_year, player_id, pool)
);

create table if not exists public.treasurer_payouts (
  season_year integer not null,
  pool text not null check (pool in ('pickem', 'survivor', 'bowl')),
  marked_by uuid references public.players(id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (season_year, pool)
);

alter table public.treasurer_payments enable row level security;
alter table public.treasurer_payouts enable row level security;
revoke all on public.treasurer_payments, public.treasurer_payouts from public, anon, authenticated;
grant all on public.treasurer_payments, public.treasurer_payouts to service_role;
