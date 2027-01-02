-- A bowl's new kickoff from ESPN is applied by itself (owner, 2027-01-01, when the Rose Bowl moved a day for weather).
--
-- The matchup freeze refused any kickoff change on a game with picks or a locked line, so ESPN's new time was turned away on every run and the
-- old kickoff would have started the game and charged missing picks. A game still to start may now move to another future kickoff. Its picks
-- and its locked line stay as they are, and audit_bowl_schedule_change still leaves the Commissioner a card to review.
-- Still frozen: the teams, a game whose kickoff has passed, a move into the past, and a postponed game (only Reschedule puts it back).
create or replace function public.protect_bowl_game_identity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (old.away_team_id is distinct from new.away_team_id or old.home_team_id is distinct from new.home_team_id
      or (old.kickoff_at is distinct from new.kickoff_at and old.time_confirmed
          and not (old.status = 'postponed' and new.status = 'scheduled')
          and not (old.status = 'scheduled' and new.status = 'scheduled'
                   and old.kickoff_at > clock_timestamp() and new.kickoff_at > clock_timestamp())))
     and (exists (select 1 from bowl_pool_picks where game_id=old.id)
          or exists (select 1 from bowl_pool_game_lines where game_id=old.id and locked_at is not null)) then
    raise exception 'A Bowl Pool matchup with picks or a locked line cannot be replaced.';
  end if;
  return new;
end; $$;
