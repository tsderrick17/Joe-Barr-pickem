-- Autopilot 5 (owner, 2026-12-02, "do autopilot things"): a final score ESPN later changes is put in front of the Commissioner with old vs new
-- and whose picks it changes, and one tap applies it (through the existing audited correct_final_game_score_atomically) or keeps the score as
-- is. Nothing is ever corrected without that tap. A review is "confirmed" once ESPN has said the same new score on two looks 10+ minutes apart.
create table public.score_correction_reviews (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  saved_away_score integer not null,
  saved_home_score integer not null,
  provider_away_score integer not null check (provider_away_score >= 0),
  provider_home_score integer not null check (provider_home_score >= 0),
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  notified_at timestamptz,
  resolved_at timestamptz,
  resolution text check (resolution in ('applied', 'kept', 'withdrawn')),
  resolved_by uuid references public.players(id),
  check ((resolved_at is null) = (resolution is null))
);
create unique index score_correction_reviews_one_open_idx on public.score_correction_reviews(game_id) where resolved_at is null;
alter table public.score_correction_reviews enable row level security;
revoke all on table public.score_correction_reviews from public, anon, authenticated;
grant all privileges on public.score_correction_reviews to service_role;

-- What ESPN said of a final game. Equal to the saved score: any open review is withdrawn. Different: the open review is kept up to date (a new
-- different score starts the two-look confirmation again), unless the Commissioner already kept the saved score against this same ESPN score.
create or replace function public.note_score_correction_seen(target_game_id uuid, provider_away integer, provider_home integer, seen_at timestamptz default clock_timestamp())
returns table(review_id uuid, confirmed boolean, needs_notice boolean)
language plpgsql security definer set search_path = public as $$
declare
  game_row public.games%rowtype;
  open_row public.score_correction_reviews%rowtype;
begin
  if provider_away is null or provider_home is null or provider_away < 0 or provider_home < 0 then
    raise exception 'A provider final needs both scores.';
  end if;
  select * into game_row from public.games where id = target_game_id for update;
  if not found or game_row.status <> 'final' or game_row.away_score is null or game_row.home_score is null then
    return;
  end if;
  select * into open_row from public.score_correction_reviews where game_id = target_game_id and resolved_at is null for update;

  if provider_away = game_row.away_score and provider_home = game_row.home_score then
    if open_row.id is not null then
      update public.score_correction_reviews set resolved_at = seen_at, resolution = 'withdrawn' where id = open_row.id;
    end if;
    return;
  end if;

  if open_row.id is null then
    if exists (select 1 from public.score_correction_reviews r where r.game_id = target_game_id and r.resolution = 'kept'
      and r.saved_away_score = game_row.away_score and r.saved_home_score = game_row.home_score
      and r.provider_away_score = provider_away and r.provider_home_score = provider_home) then
      return;   -- already looked at and kept as is
    end if;
    insert into public.score_correction_reviews(game_id, saved_away_score, saved_home_score, provider_away_score, provider_home_score, first_seen_at, last_seen_at)
    values (target_game_id, game_row.away_score, game_row.home_score, provider_away, provider_home, seen_at, seen_at)
    returning * into open_row;
  elsif open_row.provider_away_score <> provider_away or open_row.provider_home_score <> provider_home
    or open_row.saved_away_score <> game_row.away_score or open_row.saved_home_score <> game_row.home_score then
    update public.score_correction_reviews
    set saved_away_score = game_row.away_score, saved_home_score = game_row.home_score, provider_away_score = provider_away,
      provider_home_score = provider_home, first_seen_at = seen_at, last_seen_at = seen_at, notified_at = null
    where id = open_row.id returning * into open_row;
  else
    update public.score_correction_reviews set last_seen_at = greatest(last_seen_at, seen_at) where id = open_row.id returning * into open_row;
  end if;

  return query select open_row.id, open_row.last_seen_at - open_row.first_seen_at >= interval '10 minutes',
    open_row.last_seen_at - open_row.first_seen_at >= interval '10 minutes' and open_row.notified_at is null;
end; $$;

-- The Commissioner's Apply: only an open review, and only while the game still has the score the review was found against.
create or replace function public.apply_score_correction_review(target_review_id uuid, reviewer_id uuid)
returns table(ats_results_changed integer, survivor_results_changed integer)
language plpgsql security definer set search_path = public as $$
declare
  review_row public.score_correction_reviews%rowtype;
  game_row public.games%rowtype;
  corrected record;
begin
  select * into review_row from public.score_correction_reviews where id = target_review_id for update;
  if not found or review_row.resolved_at is not null then
    raise exception 'This score correction was already settled.';
  end if;
  select * into game_row from public.games where id = review_row.game_id for update;
  if game_row.status <> 'final' or game_row.away_score is distinct from review_row.saved_away_score or game_row.home_score is distinct from review_row.saved_home_score then
    raise exception 'The saved score changed since this was found. Refresh and check the game again.';
  end if;
  select * into corrected from public.correct_final_game_score_atomically(review_row.game_id, review_row.provider_away_score, review_row.provider_home_score, reviewer_id);
  update public.score_correction_reviews set resolved_at = clock_timestamp(), resolution = 'applied', resolved_by = reviewer_id where id = target_review_id;
  return query select corrected.ats_results_changed, corrected.survivor_results_changed;
end; $$;

-- The Commissioner's Keep as is: the saved score stands, recorded, and the same ESPN score never asks again.
create or replace function public.keep_score_as_is(target_review_id uuid, reviewer_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  review_row public.score_correction_reviews%rowtype;
begin
  select * into review_row from public.score_correction_reviews where id = target_review_id for update;
  if not found or review_row.resolved_at is not null then
    raise exception 'This score correction was already settled.';
  end if;
  update public.score_correction_reviews set resolved_at = clock_timestamp(), resolution = 'kept', resolved_by = reviewer_id where id = target_review_id;
  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (reviewer_id, 'score_correction_kept', 'game', review_row.game_id, jsonb_build_object(
    'saved_away_score', review_row.saved_away_score, 'saved_home_score', review_row.saved_home_score,
    'provider_away_score', review_row.provider_away_score, 'provider_home_score', review_row.provider_home_score));
end; $$;

revoke all on function public.note_score_correction_seen(uuid, integer, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.apply_score_correction_review(uuid, uuid) from public, anon, authenticated;
revoke all on function public.keep_score_as_is(uuid, uuid) from public, anon, authenticated;
grant execute on function public.note_score_correction_seen(uuid, integer, integer, timestamptz) to service_role;
grant execute on function public.apply_score_correction_review(uuid, uuid) to service_role;
grant execute on function public.keep_score_as_is(uuid, uuid) to service_role;
