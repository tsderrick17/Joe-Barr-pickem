-- Competition parity audit (2026-12-17), Bowl Pool part.
--
-- 1. Every Bowl line is recorded when it locks. The app wrote bowl_pool_spread_history itself, but only from one of the two steps that can lock a
--    line: the schedule pull runs first and, once the lock time has come, saves the line already locked, so the lock step found it locked and
--    wrote nothing (production had 0 history rows after the first bowls). The database now writes the row whenever a line becomes locked, in the
--    same transaction, whichever path locked it. Lines that locked before this are filled in, marked "(recorded late)".
-- 2. A locked line never changes, for the NFL (game_lines) and the Bowl Pool alike. Deleting an NFL line stays allowed: a rescheduled game's line
--    is removed and locks again later. A future audited correction may change one inside its own transaction (pickem.line_correction = on).
-- 3. The Bowl pick history is append-only, like audit_logs. Its pick_id foreign key (ON DELETE SET NULL) edited history rows whenever a pick was
--    cleared, so it is dropped first; the column keeps the id.
-- 4. The Commissioner plays on everyone's schedule (owner, 2026-12-16): no early Bowl entry and no opt-out after the first kickoff.

-- 1. The lock record.
create or replace function public.record_bowl_line_lock()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.locked_at is not null and (tg_op = 'INSERT' or old.locked_at is null) then
    insert into public.bowl_pool_spread_history (game_id, favorite_team_id, source_spread, pool_spread, source, captured_at)
    values (new.game_id, new.favorite_team_id, new.source_spread, new.locked_spread, new.source, new.source_captured_at);
  end if;
  return new;
end;
$$;

drop trigger if exists record_bowl_line_lock on public.bowl_pool_game_lines;
create trigger record_bowl_line_lock
after insert or update of locked_at on public.bowl_pool_game_lines
for each row execute function public.record_bowl_line_lock();

insert into public.bowl_pool_spread_history (game_id, favorite_team_id, source_spread, pool_spread, source, captured_at)
select line.game_id, line.favorite_team_id, line.source_spread, line.locked_spread, line.source || ' (recorded late)', line.source_captured_at
from public.bowl_pool_game_lines line
where line.locked_at is not null
  and not exists (select 1 from public.bowl_pool_spread_history history where history.game_id = line.game_id);

-- 2. Locked lines stay as they locked.
create or replace function public.protect_locked_line()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  -- Read through jsonb so one function serves both tables: NFL lines have no source_spread, which then reads as null on both sides.
  if old.locked_at is not null
    and coalesce(current_setting('pickem.line_correction', true), '') <> 'on'
    and exists (
      select 1 from unnest(array['favorite_team_id', 'source_spread', 'locked_spread', 'source', 'source_captured_at', 'locked_at']) as field(name)
      where to_jsonb(new) -> field.name is distinct from to_jsonb(old) -> field.name
    ) then
    raise exception 'A locked line cannot be changed.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_locked_bowl_line on public.bowl_pool_game_lines;
create trigger protect_locked_bowl_line
before update on public.bowl_pool_game_lines
for each row execute function public.protect_locked_line();

drop trigger if exists protect_locked_nfl_line on public.game_lines;
create trigger protect_locked_nfl_line
before update on public.game_lines
for each row execute function public.protect_locked_line();

-- 3. Append-only Bowl pick history.
do $$
declare constraint_name text;
begin
  for constraint_name in
    select con.conname from pg_constraint con
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.bowl_pool_pick_history'::regclass and con.contype = 'f' and att.attname = 'pick_id'
  loop
    execute format('alter table public.bowl_pool_pick_history drop constraint %I', constraint_name);
  end loop;
end;
$$;

create or replace function public.prevent_bowl_pick_history_changes()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'Bowl pick history is append-only and cannot be changed.';
end;
$$;

drop trigger if exists prevent_bowl_pick_history_changes on public.bowl_pool_pick_history;
create trigger prevent_bowl_pick_history_changes
before update or delete on public.bowl_pool_pick_history
for each row execute function public.prevent_bowl_pick_history_changes();

drop trigger if exists prevent_bowl_pick_history_truncate on public.bowl_pool_pick_history;
create trigger prevent_bowl_pick_history_truncate
before truncate on public.bowl_pool_pick_history
for each statement execute function public.prevent_bowl_pick_history_changes();

-- 4. No Commissioner exceptions to the Bowl Pool's dates.
create or replace function public.validate_bowl_pool_entry()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  season_row public.bowl_pool_seasons%rowtype;
  championship_kickoff_at timestamptz;
begin
  select * into season_row from public.bowl_pool_seasons where id = new.season_id;
  if not found then raise exception 'That bowl pool season does not exist.'; end if;
  if not exists (select 1 from public.players where id = new.player_id and active) then
    raise exception 'Only an active pool player may enter the bowl pool.';
  end if;
  if new.status = 'active' and clock_timestamp() < season_row.player_visible_at then
    raise exception 'Bowl-pool entry opens December 7 at 3:00 AM Eastern.';
  end if;
  if new.status = 'active' and season_row.first_kickoff_at is not null
    and clock_timestamp() >= season_row.first_kickoff_at
    and (tg_op = 'INSERT' or old.status = 'withdrawn') then
    raise exception 'Bowl-pool entry closes at the first kickoff.';
  end if;
  if new.status = 'withdrawn' and season_row.first_kickoff_at is not null and clock_timestamp() >= season_row.first_kickoff_at then
    raise exception 'Bowl-pool entries close at the first kickoff.';
  end if;
  if new.championship_total_guess is distinct from (
    case when tg_op = 'INSERT' then null else old.championship_total_guess end
  )
    and season_row.championship_game_id is not null then
    select kickoff_at into championship_kickoff_at from public.bowl_pool_games where id = season_row.championship_game_id;
    if championship_kickoff_at is not null and clock_timestamp() >= championship_kickoff_at then
      raise exception 'The championship total prediction locks at kickoff.';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.save_bowl_pool_submission(
  target_player_id uuid,
  target_season_id uuid,
  target_opted_in boolean,
  target_selections jsonb,
  target_tiebreaker integer,
  evaluated_at timestamptz default clock_timestamp()
) returns uuid language plpgsql security definer set search_path = public as $$
declare target_entry_id uuid; first_kickoff timestamptz; selection record;
begin
  select s.first_kickoff_at into first_kickoff from public.bowl_pool_seasons s where s.id = target_season_id;
  select e.id into target_entry_id from public.bowl_pool_entries e where e.season_id = target_season_id and e.player_id = target_player_id for update;
  if not target_opted_in then
    if first_kickoff is not null and evaluated_at >= first_kickoff then raise exception 'Bowl Pool opt-out closed at the first kickoff.'; end if;
    if target_entry_id is not null then update bowl_pool_entries set status='withdrawn', opted_out_at=evaluated_at where id=target_entry_id; end if;
    return target_entry_id;
  end if;
  if first_kickoff is not null and evaluated_at >= first_kickoff and (target_entry_id is null or not exists (select 1 from bowl_pool_entries where id=target_entry_id and status in ('active','complete'))) then raise exception 'Bowl Pool entry closed at the first kickoff.'; end if;
  if target_entry_id is null then
    insert into bowl_pool_entries(season_id, player_id, status, opted_in_at, championship_total_guess) values(target_season_id, target_player_id, 'active', evaluated_at, target_tiebreaker) returning id into target_entry_id;
  else
    update bowl_pool_entries set status='active', opted_out_at=null, championship_total_guess=target_tiebreaker where id=target_entry_id;
  end if;
  delete from bowl_pool_picks p using bowl_pool_games g
    where p.id is not null and p.entry_id=target_entry_id and p.game_id=g.id and g.kickoff_at > evaluated_at and g.status = 'scheduled'
      and not exists (select 1 from jsonb_to_recordset(coalesce(target_selections,'[]'::jsonb)) as s(game_id uuid, team_id uuid) where s.game_id=p.game_id);
  for selection in select * from jsonb_to_recordset(coalesce(target_selections,'[]'::jsonb)) as s(game_id uuid, team_id uuid) loop
    insert into bowl_pool_picks(entry_id, game_id, selected_team_id, submitted_at, result)
      values(target_entry_id, selection.game_id, selection.team_id, evaluated_at, 'pending')
      on conflict(entry_id, game_id) do update set selected_team_id=excluded.selected_team_id, submitted_at=excluded.submitted_at;
  end loop;
  return target_entry_id;
end; $$;
