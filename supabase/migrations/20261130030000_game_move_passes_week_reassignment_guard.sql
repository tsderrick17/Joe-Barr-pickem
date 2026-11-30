-- The move of a postponed game into a later week (move_postponed_game_to_week, undo_game_move) also has to pass the older guard against
-- reassigning a game's week (supabase/014): it gets the same single exception, the game the move function names for its own transaction.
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

revoke all on function public.prevent_game_week_reassignment() from public, anon, authenticated;
