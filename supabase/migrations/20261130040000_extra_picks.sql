-- Extra picks: the Commissioner's way to make something right (owner, 2026-11-29: Bills-Bengals was abandoned on a Monday night, and the
-- player who had picked it was let pick three games the following week).
--
-- A week's pick limit is still scoring_periods.max_picks for everyone. A row in pick_allowances raises it for ONE player in ONE
-- regular-season week by 1 to 3 picks. The extras are optional: nothing is owed for them (reminders, "picks to make" and the ticket's
-- due count all keep reading max_picks), they are picks like any other (picked, locked at kickoff, graded, counted in the player's wins),
-- and the only place that ever refused a pick for being over the limit, validate_pick, now asks pick_limit_for.
--
-- Giving and taking back are atomic and audited. An allowance cannot be taken back, or cut below what the player has already picked, once
-- the picks are in: the Commissioner gives a bigger one instead. Only the service role touches the table.

create table if not exists public.pick_allowances (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  scoring_period_id uuid not null references public.scoring_periods(id) on delete cascade,
  extra_picks smallint not null check (extra_picks between 1 and 3),
  reason text not null check (char_length(btrim(reason)) between 1 and 200),
  granted_by_player_id uuid references public.players(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (player_id, scoring_period_id)
);

create index if not exists pick_allowances_period_idx on public.pick_allowances (scoring_period_id);

alter table public.pick_allowances enable row level security;
revoke all on public.pick_allowances from public, anon, authenticated;
grant select, insert, update, delete on public.pick_allowances to service_role;

-- The most picks a player may have in a week: the week's limit plus any extras given to that player.
create or replace function public.pick_limit_for(target_player_id uuid, target_scoring_period_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select period.max_picks + coalesce((
    select allowance.extra_picks
    from public.pick_allowances allowance
    where allowance.player_id = target_player_id and allowance.scoring_period_id = period.id
  ), 0)
  from public.scoring_periods period
  where period.id = target_scoring_period_id;
$$;

revoke all on function public.pick_limit_for(uuid, uuid) from public, anon, authenticated;
grant execute on function public.pick_limit_for(uuid, uuid) to service_role;

-- The one place a pick is refused for being over the limit.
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

  allowed_pick_count := public.pick_limit_for(new.player_id, new.scoring_period_id);
  select count(*) into existing_pick_count
  from public.picks
  where player_id = new.player_id and scoring_period_id = new.scoring_period_id
    and result <> 'void' and id is distinct from new.id;
  if existing_pick_count >= allowed_pick_count then raise exception 'This player already has the maximum number of picks for the week.'; end if;
  return new;
end;
$$;

-- Give a player extra picks for a week (or change how many): 1 to 3, a regular-season week that is not complete, an active player.
create or replace function public.grant_extra_picks(
  target_player_id uuid,
  target_scoring_period_id uuid,
  extra_pick_count integer,
  grant_reason text,
  actor_player_id uuid default null
)
returns table(allowance_id uuid, granted_extra integer, new_limit integer, previous_extra integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  period_row public.scoring_periods%rowtype;
  previous integer := 0;
  made integer;
  row_id uuid;
  clean_reason text := btrim(coalesce(grant_reason, ''));
begin
  if extra_pick_count is null or extra_pick_count < 1 or extra_pick_count > 3 then raise exception 'Extra picks must be 1, 2 or 3.'; end if;
  if char_length(clean_reason) < 1 or char_length(clean_reason) > 200 then raise exception 'Say why, in a few words.'; end if;
  perform 1 from public.players where id = target_player_id and active for update;
  if not found then raise exception 'Only an active player can be given extra picks.'; end if;
  select * into period_row from public.scoring_periods where id = target_scoring_period_id for update;
  if not found then raise exception 'That week does not exist.'; end if;
  if period_row.period_type <> 'regular' then raise exception 'Extra picks are for regular-season weeks.'; end if;
  if period_row.status = 'complete' then raise exception 'That week is already complete.'; end if;

  select a.extra_picks into previous from public.pick_allowances a
  where a.player_id = target_player_id and a.scoring_period_id = target_scoring_period_id;
  previous := coalesce(previous, 0);
  select count(*) into made from public.picks
  where player_id = target_player_id and scoring_period_id = target_scoring_period_id and result <> 'void';
  if made > period_row.max_picks + extra_pick_count then
    raise exception 'That player already has % picks that week, more than this would allow.', made;
  end if;

  insert into public.pick_allowances as allowance (player_id, scoring_period_id, extra_picks, reason, granted_by_player_id)
  values (target_player_id, target_scoring_period_id, extra_pick_count, clean_reason, actor_player_id)
  on conflict (player_id, scoring_period_id)
  do update set extra_picks = excluded.extra_picks, reason = excluded.reason, granted_by_player_id = excluded.granted_by_player_id
  returning allowance.id into row_id;

  insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
  values (actor_player_id, 'extra_picks_granted', 'player', target_player_id, jsonb_build_object(
    'scoring_period_id', target_scoring_period_id, 'week', period_row.display_name, 'extra_picks', extra_pick_count,
    'previous_extra_picks', previous, 'reason', clean_reason));
  return query select row_id, extra_pick_count, period_row.max_picks + extra_pick_count, previous;
end;
$$;

-- Take the extra picks back, while the player has not used them.
create or replace function public.remove_extra_picks(
  target_player_id uuid,
  target_scoring_period_id uuid,
  actor_player_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  period_row public.scoring_periods%rowtype;
  allowance public.pick_allowances%rowtype;
  made integer;
begin
  select * into allowance from public.pick_allowances a
  where a.player_id = target_player_id and a.scoring_period_id = target_scoring_period_id for update;
  if not found then return false; end if;
  select * into period_row from public.scoring_periods where id = target_scoring_period_id for update;
  select count(*) into made from public.picks
  where player_id = target_player_id and scoring_period_id = target_scoring_period_id and result <> 'void';
  if made > period_row.max_picks then
    raise exception 'That player has already used the extra picks (% picks that week), so they stand.', made;
  end if;
  delete from public.pick_allowances where id = allowance.id;
  insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
  values (actor_player_id, 'extra_picks_removed', 'player', target_player_id, jsonb_build_object(
    'scoring_period_id', target_scoring_period_id, 'week', period_row.display_name, 'extra_picks', allowance.extra_picks, 'reason', allowance.reason));
  return true;
end;
$$;

revoke all on function public.grant_extra_picks(uuid, uuid, integer, text, uuid) from public, anon, authenticated;
revoke all on function public.remove_extra_picks(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.grant_extra_picks(uuid, uuid, integer, text, uuid) to service_role;
grant execute on function public.remove_extra_picks(uuid, uuid, uuid) to service_role;
