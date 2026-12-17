-- Competition parity audit (2026-12-17), part 3: Pick'em and Survivor keep a permanent record of every pick change, as the Bowl Pool's
-- bowl_pool_pick_history does. Each save already logs the whole slate after it ('ats_picks_saved', 'survivor_pick_saved'), but the annual
-- turnover keeps only the last of those per week, so how a pick changed was lost. Now a save that changes anything also writes one row
-- ('ats_pick_changes' / 'survivor_pick_changes') listing each game's team before and after. Those actions are not in the turnover's prune
-- list, and audit_logs is append-only, so the record is kept for good. A save that changes nothing writes no extra row.
-- Owner, 2026-12-17: records only; no list of changes in the Commissioner's view.

alter function public.replace_unlocked_picks(uuid, uuid, jsonb) rename to replace_unlocked_picks_before_history_20261217;
alter function public.replace_unlocked_survivor_pick(uuid, uuid, jsonb) rename to replace_unlocked_survivor_pick_before_history_20261217;
revoke all on function public.replace_unlocked_picks_before_history_20261217(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.replace_unlocked_survivor_pick_before_history_20261217(uuid, uuid, jsonb) from public, anon, authenticated;

-- Each game's team before and after, for the games where it differs (null = no pick). Void picks are settled, never changed by a save.
create or replace function public.pick_changes_between(before_picks jsonb, after_picks jsonb)
returns jsonb
language sql
immutable
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('game_id', game_id, 'from_team_id', before_picks ->> game_id, 'to_team_id', after_picks ->> game_id) order by game_id), '[]'::jsonb)
  from (select jsonb_object_keys(before_picks) as game_id union select jsonb_object_keys(after_picks)) games
  where before_picks ->> game_id is distinct from after_picks ->> game_id;
$$;
revoke all on function public.pick_changes_between(jsonb, jsonb) from public, anon, authenticated;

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
  before_picks jsonb;
  after_picks jsonb;
  changes jsonb;
begin
  select coalesce(jsonb_object_agg(game_id::text, selected_team_id::text), '{}'::jsonb) into before_picks
  from public.picks where player_id = target_player_id and scoring_period_id = target_scoring_period_id and result <> 'void';

  perform public.replace_unlocked_picks_before_history_20261217(target_player_id, target_scoring_period_id, replacement_picks);

  select coalesce(jsonb_object_agg(game_id::text, selected_team_id::text), '{}'::jsonb) into after_picks
  from public.picks where player_id = target_player_id and scoring_period_id = target_scoring_period_id and result <> 'void';
  changes := public.pick_changes_between(before_picks, after_picks);
  if jsonb_array_length(changes) > 0 then
    insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
    values (target_player_id, 'ats_pick_changes', 'scoring_period', target_scoring_period_id,
      jsonb_build_object('scoring_mode', 'against_spread', 'changes', changes));
  end if;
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
  before_picks jsonb;
  after_picks jsonb;
  changes jsonb;
begin
  select coalesce(jsonb_object_agg(game_id::text, selected_team_id::text), '{}'::jsonb) into before_picks
  from public.survivor_picks where survivor_entry_id = target_survivor_entry_id and scoring_period_id = target_scoring_period_id and result <> 'void';

  perform public.replace_unlocked_survivor_pick_before_history_20261217(target_survivor_entry_id, target_scoring_period_id, replacement_pick);

  select coalesce(jsonb_object_agg(game_id::text, selected_team_id::text), '{}'::jsonb) into after_picks
  from public.survivor_picks where survivor_entry_id = target_survivor_entry_id and scoring_period_id = target_scoring_period_id and result <> 'void';
  changes := public.pick_changes_between(before_picks, after_picks);
  if jsonb_array_length(changes) > 0 then
    insert into public.audit_logs (actor_player_id, action, entity_type, entity_id, details)
    select entry.player_id, 'survivor_pick_changes', 'scoring_period', target_scoring_period_id,
      jsonb_build_object('scoring_mode', 'straight_up', 'survivor_entry_id', target_survivor_entry_id, 'changes', changes)
    from public.survivor_entries entry where entry.id = target_survivor_entry_id;
  end if;
end;
$$;

revoke all on function public.replace_unlocked_picks(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.replace_unlocked_survivor_pick(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.replace_unlocked_picks(uuid, uuid, jsonb) to service_role;
grant execute on function public.replace_unlocked_survivor_pick(uuid, uuid, jsonb) to service_role;

-- pick_history (supabase/006) was never written by anything and has no rows; the record above replaces what it was meant for.
drop table if exists public.pick_history;
