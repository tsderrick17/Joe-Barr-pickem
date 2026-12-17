-- Competition parity audit (2026-12-17), part 2: a Bowl final ESPN changes after the pool graded it gets the NFL's treatment (autopilot 5,
-- 20261203020000_score_correction_reviews.sql). The Bowl worker compares the last three days' finals with ESPN; a different final is a review;
-- once ESPN has said the same new score on two looks 10+ minutes apart the Commissioner is told, with old vs new and whose picks it changes.
-- Nothing is corrected until the Commissioner taps Apply (owner, 2026-12-17: "tap like the NFL"). Before this a corrected bowl score was never
-- noticed: the worker stopped reading a game once it was final.
create table public.bowl_score_correction_reviews (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.bowl_pool_games(id) on delete cascade,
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
create unique index bowl_score_correction_reviews_one_open_idx on public.bowl_score_correction_reviews(game_id) where resolved_at is null;
alter table public.bowl_score_correction_reviews enable row level security;
revoke all on table public.bowl_score_correction_reviews from public, anon, authenticated;
grant all privileges on public.bowl_score_correction_reviews to service_role;

-- What ESPN said of a final bowl. Same rules as note_score_correction_seen.
create or replace function public.note_bowl_score_correction_seen(target_game_id uuid, provider_away integer, provider_home integer, seen_at timestamptz default clock_timestamp())
returns table(review_id uuid, confirmed boolean, needs_notice boolean)
language plpgsql security definer set search_path = public as $$
declare
  game_row public.bowl_pool_games%rowtype;
  open_row public.bowl_score_correction_reviews%rowtype;
begin
  if provider_away is null or provider_home is null or provider_away < 0 or provider_home < 0 then
    raise exception 'A provider final needs both scores.';
  end if;
  select * into game_row from public.bowl_pool_games where id = target_game_id for update;
  if not found or game_row.status <> 'final' or game_row.away_score is null or game_row.home_score is null then
    return;
  end if;
  select * into open_row from public.bowl_score_correction_reviews where game_id = target_game_id and resolved_at is null for update;

  if provider_away = game_row.away_score and provider_home = game_row.home_score then
    if open_row.id is not null then
      update public.bowl_score_correction_reviews set resolved_at = seen_at, resolution = 'withdrawn' where id = open_row.id;
    end if;
    return;
  end if;

  if open_row.id is null then
    if exists (select 1 from public.bowl_score_correction_reviews r where r.game_id = target_game_id and r.resolution = 'kept'
      and r.saved_away_score = game_row.away_score and r.saved_home_score = game_row.home_score
      and r.provider_away_score = provider_away and r.provider_home_score = provider_home) then
      return;   -- already looked at and kept as is
    end if;
    insert into public.bowl_score_correction_reviews(game_id, saved_away_score, saved_home_score, provider_away_score, provider_home_score, first_seen_at, last_seen_at)
    values (target_game_id, game_row.away_score, game_row.home_score, provider_away, provider_home, seen_at, seen_at)
    returning * into open_row;
  elsif open_row.provider_away_score <> provider_away or open_row.provider_home_score <> provider_home
    or open_row.saved_away_score <> game_row.away_score or open_row.saved_home_score <> game_row.home_score then
    update public.bowl_score_correction_reviews
    set saved_away_score = game_row.away_score, saved_home_score = game_row.home_score, provider_away_score = provider_away,
      provider_home_score = provider_home, first_seen_at = seen_at, last_seen_at = seen_at, notified_at = null
    where id = open_row.id returning * into open_row;
  else
    update public.bowl_score_correction_reviews set last_seen_at = greatest(last_seen_at, seen_at) where id = open_row.id returning * into open_row;
  end if;

  return query select open_row.id, open_row.last_seen_at - open_row.first_seen_at >= interval '10 minutes',
    open_row.last_seen_at - open_row.first_seen_at >= interval '10 minutes' and open_row.notified_at is null;
end; $$;

-- The Commissioner's Apply, in one transaction: the new score, every graded pick on the game graded again by grade_bowl_pool_final_picks (the
-- same rule as on game day, so the pick history records each new result), the audit receipt, and a note in the pool chat as for the NFL.
-- A season whose champion is already crowned is refused: the crown is final, and that rare case is the Commissioner's to settle by hand.
create or replace function public.apply_bowl_score_correction_review(target_review_id uuid, reviewer_id uuid)
returns table(picks_regraded integer, results_changed integer)
language plpgsql security definer set search_path = public as $$
declare
  review_row public.bowl_score_correction_reviews%rowtype;
  game_row public.bowl_pool_games%rowtype;
  season_year_value integer;
  regraded integer := 0;
  changed integer := 0;
  commissioner_id uuid;
  before_results jsonb;
begin
  if not exists (select 1 from public.players where id = reviewer_id and is_commissioner and active) then
    raise exception 'Commissioner access is required.';
  end if;
  select * into review_row from public.bowl_score_correction_reviews where id = target_review_id for update;
  if not found or review_row.resolved_at is not null then
    raise exception 'This score correction was already settled.';
  end if;
  select * into game_row from public.bowl_pool_games where id = review_row.game_id for update;
  if game_row.status <> 'final' or game_row.away_score is distinct from review_row.saved_away_score or game_row.home_score is distinct from review_row.saved_home_score then
    raise exception 'The saved score changed since this was found. Refresh and check the game again.';
  end if;
  if exists (select 1 from public.bowl_pool_championships where season_id = game_row.season_id) then
    raise exception 'The Bowl Pool champion is already crowned, so this final cannot be changed here.';
  end if;

  select coalesce(jsonb_object_agg(id::text, result), '{}'::jsonb) into before_results
  from public.bowl_pool_picks where game_id = game_row.id and result in ('win', 'loss');

  update public.bowl_pool_games set away_score = review_row.provider_away_score, home_score = review_row.provider_home_score where id = game_row.id;
  update public.bowl_pool_picks set result = 'pending', graded_at = null where game_id = game_row.id and result in ('win', 'loss');
  get diagnostics regraded = row_count;
  perform public.grade_bowl_pool_final_picks(clock_timestamp());
  select count(*) into changed from public.bowl_pool_picks pick
  where pick.game_id = game_row.id and before_results ? pick.id::text and pick.result is distinct from before_results ->> pick.id::text;

  update public.bowl_score_correction_reviews set resolved_at = clock_timestamp(), resolution = 'applied', resolved_by = reviewer_id where id = target_review_id;
  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (reviewer_id, 'bowl_final_score_corrected', 'bowl_game', game_row.id, jsonb_build_object(
    'bowl', game_row.bowl_name,
    'prior_away_score', review_row.saved_away_score, 'prior_home_score', review_row.saved_home_score,
    'corrected_away_score', review_row.provider_away_score, 'corrected_home_score', review_row.provider_home_score,
    'picks_regraded', regraded, 'results_changed', changed));

  select season_year into season_year_value from public.bowl_pool_seasons where id = game_row.season_id;
  select id into commissioner_id from public.players where is_commissioner = true order by created_at limit 1;
  if commissioner_id is not null then
    insert into public.pool_chat_messages(season_id, player_id, body, is_moderator)
    select season.id, commissioner_id,
      format('Scoring correction — %s: final score updated. Bowl Pool results were automatically regraded; the standings were refreshed.', game_row.bowl_name),
      true
    from public.seasons season where season.year = season_year_value;
  end if;

  return query select regraded, changed;
end; $$;

create or replace function public.keep_bowl_score_as_is(target_review_id uuid, reviewer_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  review_row public.bowl_score_correction_reviews%rowtype;
begin
  if not exists (select 1 from public.players where id = reviewer_id and is_commissioner and active) then
    raise exception 'Commissioner access is required.';
  end if;
  select * into review_row from public.bowl_score_correction_reviews where id = target_review_id for update;
  if not found or review_row.resolved_at is not null then
    raise exception 'This score correction was already settled.';
  end if;
  update public.bowl_score_correction_reviews set resolved_at = clock_timestamp(), resolution = 'kept', resolved_by = reviewer_id where id = target_review_id;
  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (reviewer_id, 'bowl_score_correction_kept', 'bowl_game', review_row.game_id, jsonb_build_object(
    'saved_away_score', review_row.saved_away_score, 'saved_home_score', review_row.saved_home_score,
    'provider_away_score', review_row.provider_away_score, 'provider_home_score', review_row.provider_home_score));
end; $$;

revoke all on function public.note_bowl_score_correction_seen(uuid, integer, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.apply_bowl_score_correction_review(uuid, uuid) from public, anon, authenticated;
revoke all on function public.keep_bowl_score_as_is(uuid, uuid) from public, anon, authenticated;
grant execute on function public.note_bowl_score_correction_seen(uuid, integer, integer, timestamptz) to service_role;
grant execute on function public.apply_bowl_score_correction_review(uuid, uuid) to service_role;
grant execute on function public.keep_bowl_score_as_is(uuid, uuid) to service_role;
