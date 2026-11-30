-- Postponed NFL games (owner, 2026-11-29). A postponed game no longer voids its picks. Instead:
--   * every pick on it opens again at once, even though its kickoff has passed: the player's pick stays chosen, and they may swap it for any
--     game that has not kicked off (Pick'em and Survivor alike; the usual locks apply to the game they swap to);
--   * a game rescheduled inside its own pool week is a normal game again (reschedule_game_atomically; its picks stand; anyone may pick it until its new kickoff);
--   * a game still postponed when the week hands off no longer holds the week: its pending picks are voided (not losses) at the handoff;
--   * a cancelled or no-contest game voids its picks as before.
-- Recording and undoing a disruption are audited; undo puts the game and every pick it voided back exactly as they were.

-- 1. Only a cancelled or no-contest game voids picks while its week is open. A postponed game's picks stay pending (they are open again).
create or replace function public.void_disrupted_picks()
returns table(ats_voided integer, survivor_voided integer)
language plpgsql security definer set search_path = public as $$
declare
  ats_count integer := 0;
  survivor_count integer := 0;
begin
  with voided as (
    update public.picks p set result = 'void'
    from public.games g, public.scoring_periods sp
    where p.game_id = g.id and g.scoring_period_id = sp.id
      and p.result = 'pending' and g.status in ('cancelled', 'no_contest')
      and sp.status <> 'complete'
    returning p.id, p.player_id, p.scoring_period_id, p.game_id, g.status as game_status
  ), audited as (
    insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
    select player_id, 'ats_pick_voided', 'pick', id,
      jsonb_build_object('scoring_mode', 'against_spread', 'game_id', game_id, 'reason', game_status)
    from voided returning 1
  ) select count(*) into ats_count from audited;

  with voided as (
    update public.survivor_picks p set result = 'void'
    from public.games g, public.scoring_periods sp, public.survivor_entries se
    where p.game_id = g.id and g.scoring_period_id = sp.id and se.id = p.survivor_entry_id
      and p.result = 'pending' and g.status in ('cancelled', 'no_contest')
      and sp.status <> 'complete'
    returning p.id, se.player_id, p.scoring_period_id, p.game_id, p.selected_team_id, g.status as game_status
  ), audited as (
    insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
    select player_id, 'survivor_pick_voided', 'survivor_pick', id,
      jsonb_build_object('scoring_mode', 'straight_up', 'spread_applied', false, 'game_id', game_id,
        'selected_team_id', selected_team_id, 'reason', game_status)
    from voided returning 1
  ) select count(*) into survivor_count from audited;

  return query select ats_count, survivor_count;
end;
$$;

-- 2. A pick already on a postponed game may be put back by the save that is replacing the ticket (that is how it "stays chosen"); nobody may
--    newly pick a postponed game. The save names those games in a transaction-local setting, read only by the triggers below.
create or replace function public.pick_kept_on_postponed_game(target_game_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select target_game_id::text = any(string_to_array(coalesce(current_setting('pickem.kept_postponed_games', true), ''), ','));
$$;

create or replace function public.validate_pick()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  game_period_id uuid;
  game_away_team_id uuid;
  game_home_team_id uuid;
  game_kickoff_at timestamptz;
  game_status text;
  allowed_pick_count integer;
  existing_pick_count integer;
begin
  perform public.assert_scoring_period_accepts_picks(new.scoring_period_id);
  select scoring_period_id, away_team_id, home_team_id, kickoff_at, status
  into game_period_id, game_away_team_id, game_home_team_id, game_kickoff_at, game_status
  from public.games where id = new.game_id;

  if game_period_id is null then raise exception 'The selected game does not exist.'; end if;
  if new.scoring_period_id is distinct from game_period_id then raise exception 'A pick must belong to the game''s assigned week.'; end if;
  if new.selected_team_id not in (game_away_team_id, game_home_team_id) then raise exception 'A pick must select one of the two teams in that game.'; end if;
  if game_status = 'postponed' and public.pick_kept_on_postponed_game(new.game_id) then
    null;   -- the player's own pick on a postponed game, kept as it was
  else
    if game_status <> 'scheduled' then raise exception 'That game is no longer open for selections.'; end if;
    if clock_timestamp() >= game_kickoff_at then raise exception 'That game has already started.'; end if;
  end if;

  select max_picks into allowed_pick_count from public.scoring_periods where id = new.scoring_period_id;
  select count(*) into existing_pick_count
  from public.picks
  where player_id = new.player_id and scoring_period_id = new.scoring_period_id
    and result <> 'void' and id is distinct from new.id;
  if existing_pick_count >= allowed_pick_count then raise exception 'This player already has the maximum number of picks for the week.'; end if;
  return new;
end;
$$;

create or replace function public.validate_survivor_pick()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  game_period_id uuid;
  game_away_team_id uuid;
  game_home_team_id uuid;
  game_kickoff_at timestamptz;
  game_status text;
  entry_season_id uuid;
  entry_status text;
  period_season_id uuid;
begin
  select scoring_period_id, away_team_id, home_team_id, kickoff_at, status
  into game_period_id, game_away_team_id, game_home_team_id, game_kickoff_at, game_status
  from public.games
  where id = new.game_id;

  if game_period_id is null or new.scoring_period_id is distinct from game_period_id then
    raise exception 'A Survivor pick must belong to the selected game''s week.';
  end if;
  if new.selected_team_id not in (game_away_team_id, game_home_team_id) then
    raise exception 'A Survivor pick must select one of the two teams in that game.';
  end if;
  if not (game_status = 'postponed' and public.pick_kept_on_postponed_game(new.game_id)) then
    if game_status = 'postponed' then
      raise exception 'That Survivor game is postponed.';
    end if;
    if clock_timestamp() >= game_kickoff_at then
      raise exception 'That Survivor game has already started.';
    end if;
  end if;

  select season_id, status into entry_season_id, entry_status
  from public.survivor_entries where id = new.survivor_entry_id;
  select season_id into period_season_id from public.scoring_periods where id = new.scoring_period_id;

  if entry_season_id is null or entry_season_id is distinct from period_season_id then
    raise exception 'The Survivor entry does not belong to this season.';
  end if;
  if entry_status is distinct from 'active' then
    raise exception 'This Survivor entry is no longer active.';
  end if;
  return new;
end;
$$;

-- 3. The saves. A postponed game's pick is lifted off the ticket first (it is open again) and may come back with it; only a cancelled or
--    no-contest game's pick is voided here.
create or replace function public.replace_unlocked_picks(
  target_player_id uuid,
  target_scoring_period_id uuid,
  replacement_picks jsonb
)
returns void
language plpgsql
set search_path = public
as $$
declare
  kept text;
begin
  if exists (
    select 1
    from public.pickem_forfeits forfeit
    join public.scoring_periods period on period.season_id = forfeit.season_id
    where period.id = target_scoring_period_id
      and forfeit.player_id = target_player_id
      and forfeit.reversed_at is null
  ) then
    raise exception 'You forfeited this season''s Pick''em, so your picks are final.';
  end if;

  perform public.assert_scoring_period_accepts_picks(target_scoring_period_id);

  with voided as (
    update public.picks p
    set result = 'void'
    from public.games g
    where p.player_id = target_player_id
      and p.scoring_period_id = target_scoring_period_id
      and p.game_id = g.id
      and p.result = 'pending'
      and g.status in ('cancelled', 'no_contest')
    returning p.id, p.player_id, p.game_id, g.status as game_status
  )
  insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
  select player_id, 'ats_pick_voided', 'pick', id,
    jsonb_build_object('scoring_mode', 'against_spread', 'game_id', game_id, 'reason', game_status)
  from voided;

  select string_agg(p.game_id::text, ',') into kept
  from public.picks p join public.games g on g.id = p.game_id
  where p.player_id = target_player_id and p.scoring_period_id = target_scoring_period_id
    and p.result = 'pending' and g.status = 'postponed';
  perform set_config('pickem.kept_postponed_games', coalesce(kept, ''), true);
  delete from public.picks p using public.games g
  where p.player_id = target_player_id and p.scoring_period_id = target_scoring_period_id
    and p.game_id = g.id and p.result = 'pending' and g.status = 'postponed';

  perform public.replace_unlocked_picks_unchecked_20260826(
    target_player_id,
    target_scoring_period_id,
    replacement_picks
  );
  perform set_config('pickem.kept_postponed_games', '', true);
end;
$$;

create or replace function public.replace_unlocked_survivor_pick(
  target_survivor_entry_id uuid,
  target_scoring_period_id uuid,
  replacement_pick jsonb
)
returns void
language plpgsql
set search_path = public
as $$
declare
  kept text;
begin
  perform public.assert_scoring_period_accepts_picks(target_scoring_period_id);

  with voided as (
    update public.survivor_picks p
    set result = 'void'
    from public.games g
    where p.survivor_entry_id = target_survivor_entry_id
      and p.scoring_period_id = target_scoring_period_id
      and p.game_id = g.id
      and p.result = 'pending'
      and g.status in ('cancelled', 'no_contest')
    returning p.id, p.game_id, p.selected_team_id, g.status as game_status
  )
  insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
  select se.player_id, 'survivor_pick_voided', 'survivor_pick', voided.id,
    jsonb_build_object('scoring_mode', 'straight_up', 'spread_applied', false,
      'game_id', voided.game_id, 'selected_team_id', voided.selected_team_id,
      'reason', voided.game_status)
  from voided
  join public.survivor_entries se on se.id = target_survivor_entry_id;

  -- Only a save that names a Survivor team lifts the postponed game's pick (to put it back, or swap it); a save without one leaves it alone.
  if replacement_pick is not null then
    select string_agg(p.game_id::text, ',') into kept
    from public.survivor_picks p join public.games g on g.id = p.game_id
    where p.survivor_entry_id = target_survivor_entry_id and p.scoring_period_id = target_scoring_period_id
      and p.result = 'pending' and g.status = 'postponed';
    perform set_config('pickem.kept_postponed_games', coalesce(kept, ''), true);
    delete from public.survivor_picks p using public.games g
    where p.survivor_entry_id = target_survivor_entry_id and p.scoring_period_id = target_scoring_period_id
      and p.game_id = g.id and p.result = 'pending' and g.status = 'postponed';
  end if;

  perform public.replace_unlocked_survivor_pick_unchecked_20260826(
    target_survivor_entry_id,
    target_scoring_period_id,
    replacement_pick
  );
  perform set_config('pickem.kept_postponed_games', '', true);
end;
$$;

-- 4. A postponed game rescheduled inside its own pool week uses reschedule_game_atomically (unchanged): the game is scheduled again at its new
--    kickoff, its old line is released to lock afresh, and its picks, still pending, stand. The autopilot checks the new kickoff is in the
--    same pool week before calling it.

-- The minute line-lock gate wakes the line worker for picks still to void: only a cancelled or no-contest game's now (a postponed game's
-- picks are open, and would otherwise wake it every minute for nothing).
create or replace function public.line_lock_work_is_due()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $fn$
  select
    exists (
      select 1
      from public.games game
      where game.status = 'scheduled'
        and game.line_lock_at <= statement_timestamp()
        and game.kickoff_at > statement_timestamp()
        and not exists (
          select 1 from public.game_lines line where line.game_id = game.id
        )
    )
    or exists (
      select 1
      from public.picks pick
      join public.games game on game.id = pick.game_id
      join public.scoring_periods period on period.id = pick.scoring_period_id
      where pick.result = 'pending'
        and game.status in ('cancelled', 'no_contest')
        and period.status <> 'complete'
    )
    or exists (
      select 1
      from public.survivor_picks pick
      join public.games game on game.id = pick.game_id
      join public.scoring_periods period on period.id = pick.scoring_period_id
      where pick.result = 'pending'
        and game.status in ('cancelled', 'no_contest')
        and period.status <> 'complete'
    );
$fn$;

-- 5. Undo a recorded postponement, cancellation or no contest while its week is still open: the game goes back to `scheduled` (or `live`, if
--    it had kicked off when it was recorded) and every pick the disruption voided is pending again. Picks players moved meanwhile stay moved.
create or replace function public.undo_game_disruption(
  target_game_id uuid,
  actor_player_id uuid default null
)
returns table(ats_restored integer, survivor_restored integer)
language plpgsql security definer set search_path = public as $$
declare
  game_row public.games%rowtype;
  recorded_at timestamptz;
  ats_count integer := 0;
  survivor_count integer := 0;
begin
  select * into game_row from public.games where id = target_game_id for update;
  if not found then raise exception 'The requested game no longer exists.'; end if;
  if game_row.status not in ('postponed', 'cancelled', 'no_contest') then raise exception 'This game has no disruption to undo.'; end if;
  if exists (select 1 from public.scoring_periods where id = game_row.scoring_period_id and status = 'complete') then
    raise exception 'The game''s week is already complete, so its disruption stands.';
  end if;
  select max(created_at) into recorded_at from public.audit_logs
  where entity_type = 'game' and entity_id = target_game_id and action = 'game_disruption_recorded';

  update public.games
  set status = case when kickoff_at <= clock_timestamp() then 'live' else 'scheduled' end
  where id = target_game_id;

  with restored as (
    update public.picks p set result = 'pending'
    where p.game_id = target_game_id and p.result = 'void'
      and exists (
        select 1 from public.audit_logs log
        where log.entity_type = 'pick' and log.entity_id = p.id and log.action = 'ats_pick_voided'
          and log.details ->> 'reason' in ('postponed', 'cancelled', 'no_contest')
          and (recorded_at is null or log.created_at >= recorded_at)
      )
    returning p.id
  ) select count(*) into ats_count from restored;

  with restored as (
    update public.survivor_picks p set result = 'pending'
    where p.game_id = target_game_id and p.result = 'void'
      and exists (
        select 1 from public.audit_logs log
        where log.entity_type = 'survivor_pick' and log.entity_id = p.id and log.action = 'survivor_pick_voided'
          and log.details ->> 'reason' in ('postponed', 'cancelled', 'no_contest')
          and (recorded_at is null or log.created_at >= recorded_at)
      )
    returning p.id
  ) select count(*) into survivor_count from restored;

  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (actor_player_id, 'game_disruption_undone', 'game', target_game_id,
    jsonb_build_object('from_status', game_row.status, 'ats_restored', ats_count, 'survivor_restored', survivor_count));
  return query select ats_count, survivor_count;
end;
$$;

-- 6. The handoff no longer waits for a postponed game: its pending picks are voided (not losses) as the week closes, in the same transaction.
create or replace function public.complete_scoring_period_atomically(
  target_scoring_period_id uuid,
  next_scoring_period_id uuid,
  rollover_at timestamptz
)
returns table(completed_period_id uuid, activated_period_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  target_period public.scoring_periods%rowtype;
  next_period public.scoring_periods%rowtype;
  terminal_disruption_count integer;
  postponed_count integer;
begin
  if rollover_at is null or rollover_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'The weekly handoff time is invalid.';
  end if;

  select * into target_period
  from public.scoring_periods
  where id = target_scoring_period_id
  for update;

  if not found or target_period.status <> 'active' then
    raise exception 'Only the active scoring period can be completed.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_period.season_id::text || ':weekly-handoff', 0));

  if exists (
    select 1 from public.games
    where scoring_period_id = target_period.id
      and status not in ('final', 'cancelled', 'no_contest', 'postponed')
  ) then
    raise exception 'Every game must be settled before the weekly handoff.';
  end if;

  if not exists (select 1 from public.games where scoring_period_id = target_period.id) then
    raise exception 'A scoring period without games cannot be completed automatically.';
  end if;

  if exists (
    select 1 from public.games
    where scoring_period_id = target_period.id
      and status = 'final'
      and finalized_at is null
  ) then
    raise exception 'Every final game requires an accepted final-score timestamp.';
  end if;

  -- A game still postponed when its week closes: its picks are void, never losses.
  with voided as (
    update public.picks p set result = 'void'
    from public.games g
    where p.game_id = g.id and g.scoring_period_id = target_period.id and g.status = 'postponed' and p.result = 'pending'
    returning p.id, p.player_id, p.game_id
  ) insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
  select player_id, 'ats_pick_voided', 'pick', id,
    jsonb_build_object('scoring_mode', 'against_spread', 'game_id', game_id, 'reason', 'postponed_at_handoff')
  from voided;
  with voided as (
    update public.survivor_picks p set result = 'void'
    from public.games g, public.survivor_entries se
    where p.game_id = g.id and g.scoring_period_id = target_period.id and g.status = 'postponed' and p.result = 'pending'
      and se.id = p.survivor_entry_id
    returning p.id, se.player_id, p.game_id, p.selected_team_id
  ) insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
  select player_id, 'survivor_pick_voided', 'survivor_pick', id,
    jsonb_build_object('scoring_mode', 'straight_up', 'spread_applied', false, 'game_id', game_id,
      'selected_team_id', selected_team_id, 'reason', 'postponed_at_handoff')
  from voided;

  if exists (
    select 1 from public.picks
    where scoring_period_id = target_period.id
      and result = 'pending'
  ) then
    raise exception 'Final ATS picks still need an official line or grade.';
  end if;

  if exists (
    select 1 from public.survivor_picks
    where scoring_period_id = target_period.id
      and result = 'pending'
  ) then
    raise exception 'Survivor picks still need a final grade or audited void.';
  end if;

  if next_scoring_period_id is not null then
    select * into next_period
    from public.scoring_periods
    where id = next_scoring_period_id
    for update;

    if not found
      or next_period.season_id <> target_period.season_id
      or next_period.display_order <> target_period.display_order + 1
      or next_period.status <> 'upcoming' then
      raise exception 'The next scoring period is not eligible for activation.';
    end if;

    if not exists (select 1 from public.games where scoring_period_id = next_period.id) then
      raise exception 'The next scoring period cannot activate without an imported schedule.';
    end if;
  end if;

  select count(*)::integer into terminal_disruption_count
  from public.games
  where scoring_period_id = target_period.id
    and status in ('cancelled', 'no_contest');
  select count(*)::integer into postponed_count
  from public.games
  where scoring_period_id = target_period.id
    and status = 'postponed';

  update public.scoring_periods
  set status = 'complete'
  where id = target_period.id;

  if next_scoring_period_id is not null then
    update public.scoring_periods
    set status = 'active'
    where id = next_scoring_period_id;
  end if;

  insert into public.audit_logs (
    actor_player_id, action, entity_type, entity_id, details
  ) values (
    null, 'scoring_period_completed', 'scoring_period', target_period.id,
    jsonb_build_object(
      'rollover_at', rollover_at,
      'next_scoring_period_id', next_scoring_period_id,
      'terminal_disruptions', terminal_disruption_count,
      'postponed_at_handoff', postponed_count
    )
  );

  return query select target_period.id, next_scoring_period_id;
end;
$$;

revoke all on function public.pick_kept_on_postponed_game(uuid) from public, anon, authenticated;
revoke all on function public.line_lock_work_is_due() from public, anon, authenticated;
revoke all on function public.undo_game_disruption(uuid, uuid) from public, anon, authenticated;
revoke all on function public.void_disrupted_picks() from public, anon, authenticated;
revoke all on function public.replace_unlocked_picks(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.replace_unlocked_survivor_pick(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.complete_scoring_period_atomically(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.pick_kept_on_postponed_game(uuid) to service_role;
grant execute on function public.line_lock_work_is_due() to service_role;
grant execute on function public.undo_game_disruption(uuid, uuid) to service_role;
grant execute on function public.void_disrupted_picks() to service_role;
grant execute on function public.replace_unlocked_picks(uuid, uuid, jsonb) to service_role;
grant execute on function public.replace_unlocked_survivor_pick(uuid, uuid, jsonb) to service_role;
grant execute on function public.complete_scoring_period_atomically(uuid, uuid, timestamptz) to service_role;
