"use client";

import { useEffect, useMemo, useState } from "react";
import { FloatsOverDialog } from "@repo/ui/web/layer";
import { PageMovesContext, type PageMoves } from "@repo/ui/web/page-move";
import { closeBox, followPresses, useBox, type OpenBox } from "./box";
import { BOXES } from "./box-views";
import { paneKeyOf } from "./screen";
import { followScreen, onBack, readScreen } from "./screen-history";
import { PaneKeyContext } from "./use-address";

const { Draw: PersonCard } = BOXES.person;
const { Draw: InviteBox } = BOXES.invite;
const { Draw: LogHoursBox } = BOXES["log-hours"];

/**
 * The one place a box over the page is drawn (`box.ts`). What is opened from
 * it goes where a press in the page it came from would put it, so it is given
 * that pane's moves.
 */
export function BoxHost({
  movesFrom,
  overWindow,
}: {
  movesFrom: (pane: string | null) => PageMoves;
  /** Settings is open, which a card pressed in it has to stand over. */
  overWindow: boolean;
}) {
  const box = useBox();
  const from = box?.from ?? null;
  const moves = useMemo(() => movesFrom(from), [movesFrom, from]);
  useEffect(followPresses, []);
  useClosesOnMove(box);
  return (
    <>
      {box?.kind === "person" ? (
        <PaneKeyContext value={from}>
          <PageMovesContext value={moves}>
            {overWindow ? (
              <FloatsOverDialog>
                <PersonCard box={box} />
              </FloatsOverDialog>
            ) : (
              <PersonCard box={box} />
            )}
          </PageMovesContext>
        </PaneKeyContext>
      ) : null}
      <KeptForm kind="invite" box={box} />
      <KeptForm kind="log-hours" box={box} />
    </>
  );
}

/**
 * A form stays once it has been opened, so what was typed and closed with
 * Escape is there the next time.
 */
function KeptForm({
  kind,
  box,
}: {
  kind: "invite" | "log-hours";
  box: OpenBox | null;
}) {
  const asked = box?.kind === kind;
  const [kept, setKept] = useState(asked);
  if (asked && !kept) setKept(true);
  if (!kept && !asked) return null;
  return kind === "invite" ? (
    <InviteBox box={box?.kind === "invite" ? box : null} />
  ) : (
    <LogHoursBox box={box?.kind === "log-hours" ? box : null} />
  );
}

/**
 * A box goes with the page it stood over: when the member opens another
 * there, and on Back. What a page does itself meanwhile leaves it: its address
 * moves, or a form beside it is saved and closes.
 */
function useClosesOnMove(box: OpenBox | null): void {
  const open = box !== null;
  useEffect(() => {
    if (!open) return;
    let over = paneKeyOf(readScreen());
    const unfollow = followScreen((opened) => {
      const now = paneKeyOf(readScreen());
      if (opened && now !== over) closeBox();
      over = now;
    });
    const stop = onBack(closeBox);
    return () => {
      unfollow();
      stop();
    };
  }, [open]);
}
