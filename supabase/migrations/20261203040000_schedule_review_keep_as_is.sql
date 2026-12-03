-- Autopilot, NFL schedule reviews (owner, 2026-12-03: "finishing up the control desk and automation"): a schedule change the importer may not
-- apply by itself (a locked game's new time, a game the provider puts in another week, changed teams) was an alert with no way to settle it.
-- The Commissioner can now look at it on Game day and Keep as is: the saved game stands, recorded, and the same provider schedule never asks
-- again. Nothing is ever moved by this; a real change is still made with the existing audited tools (postponed games, moves, corrections).
alter table public.schedule_change_reviews
  add column if not exists resolution text check (resolution in ('cleared', 'kept')),
  add column if not exists resolved_by uuid references public.players(id);
update public.schedule_change_reviews set resolution = 'cleared' where resolved_at is not null and resolution is null;
grant all privileges on public.schedule_change_reviews to service_role;

create or replace function public.reconcile_full_schedule_atomically(
  target_season_id uuid,
  schedule_games jsonb,
  imported_at timestamptz default clock_timestamp()
)
returns table(rescheduled_games integer, review_games integer)
language plpgsql security definer set search_path = public as $$
declare
  changed_count integer := 0;
  review_count integer := 0;
begin
  -- The provider must carry exactly the season's canonical games, however many
  -- the season has; the identity check below also requires the same set.
  if jsonb_typeof(schedule_games) is distinct from 'array'
    or (select count(*) from jsonb_to_recordset(schedule_games) as game(schedule_source_event_id text))
      <> (select count(*) from public.games saved
          join public.scoring_periods period on period.id = saved.scoring_period_id
          where saved.schedule_source = 'nflverse' and period.season_id = target_season_id) then
    raise exception 'A live full-schedule reconciliation must carry exactly the season''s canonical games.';
  end if;
  if not exists (select 1 from public.seasons where id = target_season_id) then
    raise exception 'The reconciliation season does not exist.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target_season_id::text || ':schedule-import', 0));

  if exists (
    select 1
    from jsonb_to_recordset(schedule_games) as incoming(
      schedule_source_event_id text, scoring_period_id uuid, away_team_id uuid,
      home_team_id uuid, kickoff_at timestamptz, line_lock_at timestamptz, is_international boolean
    )
    left join public.scoring_periods as period on period.id = incoming.scoring_period_id
    where incoming.schedule_source_event_id is null or incoming.scoring_period_id is null
      or incoming.away_team_id is null or incoming.home_team_id is null
      or incoming.kickoff_at is null or incoming.line_lock_at is null
      or incoming.line_lock_at >= incoming.kickoff_at
      or incoming.away_team_id = incoming.home_team_id
      or period.season_id <> target_season_id or period.period_type <> 'regular'
  ) then raise exception 'The full provider returned an invalid schedule game.'; end if;

  if exists (
    select schedule_source_event_id from jsonb_to_recordset(schedule_games) as incoming(schedule_source_event_id text)
    group by schedule_source_event_id having count(*) > 1
  ) then raise exception 'The full provider repeated a schedule game identifier.'; end if;

  -- The source identity is immutable. An unknown or duplicated source event
  -- must stop the run rather than letting a changed provider shape rewrite data.
  if exists (
    select 1 from jsonb_to_recordset(schedule_games) as incoming(schedule_source_event_id text)
    left join public.games as saved on saved.schedule_source = 'nflverse'
      and saved.schedule_source_event_id = incoming.schedule_source_event_id
    where saved.id is null
  ) or exists (
    select 1 from public.games as saved
    where saved.schedule_source = 'nflverse'
      and exists (select 1 from public.scoring_periods as period where period.id = saved.scoring_period_id and period.season_id = target_season_id)
      and not exists (select 1 from jsonb_to_recordset(schedule_games) as incoming(schedule_source_event_id text)
        where incoming.schedule_source_event_id = saved.schedule_source_event_id)
  ) then raise exception 'Schedule review required: the provider no longer matches the canonical game identity set.'; end if;

  with differences as (
    select saved.id as game_id,
      case
        when saved.away_team_id <> incoming.away_team_id or saved.home_team_id <> incoming.home_team_id then 'team_identity_change'
        when saved.scoring_period_id <> incoming.scoring_period_id then 'scoring_period_change'
        else 'timing_after_lock'
      end as review_type,
      jsonb_build_object('scoring_period_id', saved.scoring_period_id, 'away_team_id', saved.away_team_id,
        'home_team_id', saved.home_team_id, 'kickoff_at', saved.kickoff_at, 'line_lock_at', saved.line_lock_at,
        'status', saved.status, 'gameweek_key', saved.gameweek_key) as saved_snapshot,
      jsonb_build_object('scoring_period_id', incoming.scoring_period_id, 'away_team_id', incoming.away_team_id,
        'home_team_id', incoming.home_team_id, 'kickoff_at', incoming.kickoff_at, 'line_lock_at', incoming.line_lock_at) as provider_snapshot
    from public.games as saved
    join jsonb_to_recordset(schedule_games) as incoming(
      schedule_source_event_id text, scoring_period_id uuid, away_team_id uuid,
      home_team_id uuid, kickoff_at timestamptz, line_lock_at timestamptz, is_international boolean
    ) on saved.schedule_source = 'nflverse' and saved.schedule_source_event_id = incoming.schedule_source_event_id
    where saved.scoring_period_id <> incoming.scoring_period_id
      or saved.away_team_id <> incoming.away_team_id or saved.home_team_id <> incoming.home_team_id
      or ((saved.kickoff_at is distinct from incoming.kickoff_at or saved.line_lock_at is distinct from incoming.line_lock_at)
        and (saved.status <> 'scheduled' or saved.line_lock_at <= imported_at))
  ), upserted as (
    insert into public.schedule_change_reviews(game_id, review_type, saved_snapshot, provider_snapshot)
    select d.game_id, d.review_type, d.saved_snapshot, d.provider_snapshot from differences d
    -- Kept as is by the Commissioner against this same provider schedule: not asked again (a game going final does not count as new).
    where not exists (select 1 from public.schedule_change_reviews kept
      where kept.game_id = d.game_id and kept.review_type = d.review_type and kept.resolution = 'kept'
        and kept.provider_snapshot = d.provider_snapshot and (kept.saved_snapshot - 'status') = (d.saved_snapshot - 'status'))
    on conflict (game_id, review_type) where resolved_at is null do update
      set last_seen_at = imported_at, saved_snapshot = excluded.saved_snapshot, provider_snapshot = excluded.provider_snapshot
    returning game_id
  ) select count(*) into review_count from upserted;

  -- If a provider corrects itself back to the saved value, close the alert.
  update public.schedule_change_reviews as review set resolved_at = imported_at, last_seen_at = imported_at, resolution = 'cleared'
  where review.resolved_at is null and not exists (
    select 1 from public.games as saved
    join jsonb_to_recordset(schedule_games) as incoming(
      schedule_source_event_id text, scoring_period_id uuid, away_team_id uuid,
      home_team_id uuid, kickoff_at timestamptz, line_lock_at timestamptz, is_international boolean
    ) on saved.schedule_source = 'nflverse' and saved.schedule_source_event_id = incoming.schedule_source_event_id
    where saved.id = review.game_id and (
      saved.scoring_period_id <> incoming.scoring_period_id
      or saved.away_team_id <> incoming.away_team_id or saved.home_team_id <> incoming.home_team_id
      or ((saved.kickoff_at is distinct from incoming.kickoff_at or saved.line_lock_at is distinct from incoming.line_lock_at)
        and (saved.status <> 'scheduled' or saved.line_lock_at <= imported_at))
    )
  );

  delete from public.game_lines as line using public.games as saved,
    jsonb_to_recordset(schedule_games) as incoming(
      schedule_source_event_id text, scoring_period_id uuid, away_team_id uuid,
      home_team_id uuid, kickoff_at timestamptz, line_lock_at timestamptz, is_international boolean
    )
  where line.game_id = saved.id and saved.schedule_source = 'nflverse'
    and saved.schedule_source_event_id = incoming.schedule_source_event_id
    and saved.scoring_period_id = incoming.scoring_period_id
    and saved.away_team_id = incoming.away_team_id and saved.home_team_id = incoming.home_team_id
    and saved.status = 'scheduled' and saved.line_lock_at > imported_at
    and (saved.kickoff_at is distinct from incoming.kickoff_at or saved.line_lock_at is distinct from incoming.line_lock_at);

  with changed as (
    update public.games as saved set kickoff_at = incoming.kickoff_at,
      line_lock_at = incoming.line_lock_at, is_international = coalesce(incoming.is_international, false)
    from jsonb_to_recordset(schedule_games) as incoming(
      schedule_source_event_id text, scoring_period_id uuid, away_team_id uuid,
      home_team_id uuid, kickoff_at timestamptz, line_lock_at timestamptz, is_international boolean
    )
    where saved.schedule_source = 'nflverse' and saved.schedule_source_event_id = incoming.schedule_source_event_id
      and saved.scoring_period_id = incoming.scoring_period_id
      and saved.away_team_id = incoming.away_team_id and saved.home_team_id = incoming.home_team_id
      and saved.status = 'scheduled' and saved.line_lock_at > imported_at
      and (saved.kickoff_at is distinct from incoming.kickoff_at or saved.line_lock_at is distinct from incoming.line_lock_at)
    returning saved.id, saved.external_game_id
  ), audited as (
    insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
    select null, 'game_rescheduled', 'game', changed.id,
      jsonb_build_object('source', 'nflverse_full_schedule_reconciliation', 'external_game_id', changed.external_game_id,
        'official_line_recheck_required', true, 'imported_at', imported_at)
    from changed returning entity_id
  ) select count(*) into changed_count from audited;

  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (null, 'schedule_reconciled', 'season', target_season_id,
    jsonb_build_object('provider', 'nflverse', 'rescheduled_games', changed_count,
      'review_games', review_count, 'provider_omissions_preserved', true, 'imported_at', imported_at));
  return query select changed_count, review_count;
end;
$$;


revoke all on function public.reconcile_full_schedule_atomically(uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.reconcile_full_schedule_atomically(uuid, jsonb, timestamptz) to service_role;

-- The Commissioner's Keep as is: only an open review; recorded on the review and in the audit log.
create or replace function public.keep_schedule_as_is(target_review_id uuid, reviewer_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  review_row public.schedule_change_reviews%rowtype;
begin
  select * into review_row from public.schedule_change_reviews where id = target_review_id for update;
  if not found or review_row.resolved_at is not null then
    raise exception 'This schedule change was already settled.';
  end if;
  update public.schedule_change_reviews set resolved_at = clock_timestamp(), resolution = 'kept', resolved_by = reviewer_id where id = target_review_id;
  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (reviewer_id, 'schedule_change_kept', 'game', review_row.game_id, jsonb_build_object(
    'review_type', review_row.review_type, 'saved', review_row.saved_snapshot, 'provider', review_row.provider_snapshot));
end; $$;
revoke all on function public.keep_schedule_as_is(uuid, uuid) from public, anon, authenticated;
grant execute on function public.keep_schedule_as_is(uuid, uuid) to service_role;
