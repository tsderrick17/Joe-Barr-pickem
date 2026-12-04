import type { ComponentProps } from "react";
import SlateGameRow from "@/components/slate-game-row";
import type { SlateGame as BoardGame } from "@/lib/api-contracts";

type RowProps = ComponentProps<typeof SlateGameRow>;

/** The Slate's games, a heading for each day and a row for each game (src/app/board/page.tsx). */
export default function SlateDayList({ days, allowSelection, currentTime, onChoose, selectedTeamByGame, selectionFeedback, survivor }: {
  days: ReadonlyArray<readonly [string, BoardGame[]]>;
  allowSelection: boolean;
  currentTime: number;
  onChoose: RowProps["onChoose"];
  selectedTeamByGame: Map<string, string>;
  selectionFeedback: { gameId: string } & NonNullable<RowProps["selectionFeedback"]> | null;
  survivor: RowProps["survivor"];
}) {
  return (
    <>
      {days.map(([day, dayGames]) => {
        return (
          <section key={day}>
            <div className="border-y-2 border-(color:--themed-border-10) px-2 py-1.5 text-center md:px-3 md:py-2">
              <h2 className="text-xs font-black tracking-[0.18em] text-(color:--themed-text-18) md:text-sm">
                {day.toUpperCase()}
              </h2>
            </div>

            <div>
              {dayGames.map((game, index) => (
                <SlateGameRow
                  allowSelection={allowSelection}
                  alternate={index % 2 === 0}
                  game={game}
                  hasStarted={new Date(game.kickoffAt).getTime() <= currentTime}
                  key={game.id}
                  onChoose={onChoose}
                  selectedTeamId={selectedTeamByGame.get(game.id)}
                  selectionFeedback={selectionFeedback?.gameId === game.id ? selectionFeedback : null}
                  survivor={survivor}
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
