-- A postponed NFL game rescheduled into a later pool week moves there (owner, 2026-11-29: "schedule changes should be incorporated
-- automatically"). This is the one deliberate exception to the gameweek pin: only these two audited functions may move a game, and only a
-- postponed one, into an open week of the same season.
--   * moving: the picks left on it in its old week are voided (not losses, reason moved_to_later_week); it is scheduled again at its new
--     kickoff in the new week, its old line released to lock afresh, and anyone may pick it there under the usual locks;
--   * undo (the Commissioner's, while nobody has picked it in the new week): it goes back to its old week, postponed, and the picks the move
--     voided are pending again.

-- The pin, with its one exception: the game the move function names for the length of its own transaction.
create or replace function public.enforce_gameweek_pin()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  period_row public.scoring_periods%rowtype;
  expected_key date;
  moving boolean := tg_op = 'UPDATE' and old.id::text = coalesce(current_setting('pickem.moving_game_id', true), '');
begin
  if tg_op = 'UPDATE' and not moving then
    if new.scoring_period_id is distinct from old.scoring_period_id then
      raise exception 'A game is permanently pinned to its original scoring period.';
    end if;
    if new.gameweek_key is distinct from old.gameweek_key then
      raise exception 'A game is permanently pinned to its original gameweek.';
    end if;
  elsif tg_op = 'INSERT' and new.gameweek_key is null then
    new.gameweek_key := public.nfl_gameweek_key(new.kickoff_at);
  end if;

  select * into period_row
  from public.scoring_periods
  where id = new.scoring_period_id;

  if not found then
    raise exception 'The game scoring period does not exist.';
  end if;

  if period_row.starts_at is not null then
    expected_key := public.nfl_gameweek_key(period_row.starts_at);
    if new.gameweek_key <> expected_key then
      raise exception 'The gameweek pin does not match its scoring period.';
    end if;
  end if;

  return new;
end;
$$;

-- The older guard against reassigning a game's week, with the same one exception.
create or replace function public.prevent_game_week_reassignment()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.scoring_period_id is distinct from old.scoring_period_id
    and old.id::text is distinct from coalesce(current_setting('pickem.moving_game_id', true), '') then
    raise exception
      'A saved game cannot be moved to a different scoring period.';
  end if;

  return new;
end;
$$;

create or replace function public.move_postponed_game_to_week(
  target_game_id uuid,
  new_kickoff_at timestamptz,
  new_line_lock_at timestamptz,
  actor_player_id uuid default null
)
returns table(from_period_id uuid, to_period_id uuid, ats_voided integer, survivor_voided integer)
language plpgsql security definer set search_path = public as $$
declare
  game_row public.games%rowtype;
  from_period public.scoring_periods%rowtype;
  to_period public.scoring_periods%rowtype;
  new_key date := public.nfl_gameweek_key(new_kickoff_at);
  ats_count integer := 0;
  survivor_count integer := 0;
begin
  if new_kickoff_at <= clock_timestamp() then raise exception 'The new kickoff must be in the future.'; end if;
  if new_line_lock_at is null or new_line_lock_at >= new_kickoff_at then raise exception 'The official line lock must be earlier than kickoff.'; end if;
  select * into game_row from public.games where id = target_game_id for update;
  if not found then raise exception 'The requested game no longer exists.'; end if;
  if game_row.status <> 'postponed' then raise exception 'Only a postponed game can move to another week.'; end if;
  if new_key = game_row.gameweek_key then raise exception 'The new kickoff is in the same pool week: reschedule it instead.'; end if;
  if new_key < game_row.gameweek_key then raise exception 'A game can only move to a later pool week.'; end if;
  select * into from_period from public.scoring_periods where id = game_row.scoring_period_id;

  select period.* into to_period
  from public.scoring_periods period
  where period.season_id = from_period.season_id
    and period.status <> 'complete'
    and period.period_type = from_period.period_type
    and (
      (period.starts_at is not null and public.nfl_gameweek_key(period.starts_at) = new_key)
      or exists (select 1 from public.games other where other.scoring_period_id = period.id and other.id <> target_game_id and other.gameweek_key = new_key)
    )
  order by period.display_order
  limit 1
  for update;
  if not found then raise exception 'No open pool week of this season holds the new date.'; end if;

  -- The picks left on it in its old week: void, never losses.
  with voided as (
    update public.picks p set result = 'void'
    where p.game_id = target_game_id and p.result = 'pending'
    returning p.id, p.player_id
  ), audited as (
    insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
    select player_id, 'ats_pick_voided', 'pick', id,
      jsonb_build_object('scoring_mode', 'against_spread', 'game_id', target_game_id, 'reason', 'moved_to_later_week')
    from voided returning 1
  ) select count(*) into ats_count from audited;
  with voided as (
    update public.survivor_picks p set result = 'void'
    from public.survivor_entries se
    where p.game_id = target_game_id and p.result = 'pending' and se.id = p.survivor_entry_id
    returning p.id, se.player_id, p.selected_team_id
  ), audited as (
    insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
    select player_id, 'survivor_pick_voided', 'survivor_pick', id,
      jsonb_build_object('scoring_mode', 'straight_up', 'spread_applied', false, 'game_id', target_game_id,
        'selected_team_id', selected_team_id, 'reason', 'moved_to_later_week')
    from voided returning 1
  ) select count(*) into survivor_count from audited;

  perform set_config('pickem.moving_game_id', target_game_id::text, true);
  update public.games
  set scoring_period_id = to_period.id, gameweek_key = new_key, kickoff_at = new_kickoff_at, line_lock_at = new_line_lock_at, status = 'scheduled'
  where id = target_game_id;
  perform set_config('pickem.moving_game_id', '', true);
  delete from public.game_lines where game_id = target_game_id;

  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (actor_player_id, 'game_moved_to_week', 'game', target_game_id, jsonb_build_object(
    'from_period_id', from_period.id, 'to_period_id', to_period.id,
    'from_gameweek_key', game_row.gameweek_key, 'to_gameweek_key', new_key,
    'from_kickoff_at', game_row.kickoff_at, 'from_line_lock_at', game_row.line_lock_at,
    'to_kickoff_at', new_kickoff_at, 'ats_voided', ats_count, 'survivor_voided', survivor_count));
  return query select from_period.id, to_period.id, ats_count, survivor_count;
end;
$$;

create or replace function public.undo_game_move(
  target_game_id uuid,
  actor_player_id uuid default null
)
returns table(ats_restored integer, survivor_restored integer)
language plpgsql security definer set search_path = public as $$
declare
  game_row public.games%rowtype;
  move_row public.audit_logs%rowtype;
  from_period public.scoring_periods%rowtype;
  ats_count integer := 0;
  survivor_count integer := 0;
begin
  select * into game_row from public.games where id = target_game_id for update;
  if not found then raise exception 'The requested game no longer exists.'; end if;
  select * into move_row from public.audit_logs
  where entity_type = 'game' and entity_id = target_game_id and action = 'game_moved_to_week'
  order by created_at desc limit 1;
  if not found or (move_row.details ->> 'to_period_id')::uuid is distinct from game_row.scoring_period_id then
    raise exception 'This game has no move to undo.';
  end if;
  if game_row.status <> 'scheduled' or game_row.kickoff_at <= clock_timestamp() then
    raise exception 'The game has already started in its new week, so the move stands.';
  end if;
  if exists (select 1 from public.picks where game_id = target_game_id and scoring_period_id = game_row.scoring_period_id and result <> 'void')
    or exists (select 1 from public.survivor_picks where game_id = target_game_id and scoring_period_id = game_row.scoring_period_id and result <> 'void') then
    raise exception 'Players have already picked it in its new week, so the move stands.';
  end if;
  select * into from_period from public.scoring_periods where id = (move_row.details ->> 'from_period_id')::uuid;
  if not found or from_period.status = 'complete' then raise exception 'Its old week is already complete, so the move stands.'; end if;

  perform set_config('pickem.moving_game_id', target_game_id::text, true);
  update public.games
  set scoring_period_id = from_period.id, gameweek_key = (move_row.details ->> 'from_gameweek_key')::date,
      kickoff_at = (move_row.details ->> 'from_kickoff_at')::timestamptz, line_lock_at = (move_row.details ->> 'from_line_lock_at')::timestamptz,
      status = 'postponed'
  where id = target_game_id;
  perform set_config('pickem.moving_game_id', '', true);

  with restored as (
    update public.picks p set result = 'pending'
    where p.game_id = target_game_id and p.result = 'void' and p.scoring_period_id = from_period.id
      and exists (select 1 from public.audit_logs log where log.entity_type = 'pick' and log.entity_id = p.id and log.action = 'ats_pick_voided'
        and log.details ->> 'reason' = 'moved_to_later_week' and log.created_at >= move_row.created_at)
    returning p.id
  ) select count(*) into ats_count from restored;
  with restored as (
    update public.survivor_picks p set result = 'pending'
    where p.game_id = target_game_id and p.result = 'void' and p.scoring_period_id = from_period.id
      and exists (select 1 from public.audit_logs log where log.entity_type = 'survivor_pick' and log.entity_id = p.id and log.action = 'survivor_pick_voided'
        and log.details ->> 'reason' = 'moved_to_later_week' and log.created_at >= move_row.created_at)
    returning p.id
  ) select count(*) into survivor_count from restored;

  insert into public.audit_logs(actor_player_id, action, entity_type, entity_id, details)
  values (actor_player_id, 'game_move_undone', 'game', target_game_id,
    jsonb_build_object('back_to_period_id', from_period.id, 'ats_restored', ats_count, 'survivor_restored', survivor_count));
  return query select ats_count, survivor_count;
end;
$$;

revoke all on function public.enforce_gameweek_pin() from public, anon, authenticated;
revoke all on function public.prevent_game_week_reassignment() from public, anon, authenticated;
revoke all on function public.move_postponed_game_to_week(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.undo_game_move(uuid, uuid) from public, anon, authenticated;
grant execute on function public.move_postponed_game_to_week(uuid, timestamptz, timestamptz, uuid) to service_role;
grant execute on function public.undo_game_move(uuid, uuid) to service_role;
