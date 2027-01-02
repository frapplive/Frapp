"use client";

import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  rushBoardColumns,
  rushCandidatesByColumn,
  rushCardMoves,
  rushOpenColumns,
  rushPlacedByBid,
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import { rushBoardLine, rushColumnColour } from "@repo/hooks/rush-people";
import { RUSH_ACTION_WORDS } from "@repo/hooks/rush-prospect-actions";
import { rushMayBeDuplicate } from "@repo/hooks/rush-work";
import type { TicketColour } from "@repo/theme/paper";
import { ProspectCard, StageDot } from "@repo/ui/web/prospect";
import { faceInitials, STATUS_WORDS } from "@repo/validation";
import { Symbol } from "@repo/ui/web/symbol";
import { cn } from "../ui/cn";
import { ContextMenu, MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { CardPress } from "@repo/ui/web/card-press";
import { useRouter } from "@repo/ui/web/page-move";
import { prospectAddress } from "../shell/pages";
import { useKeptScroll } from "../ui/use-kept-scroll";
import { CircleButton } from "@repo/ui/web/choice-mark";

export type BoardProps = {
  stages: readonly RushStage[];
  /** Every prospect in the pipeline: the columns are drawn from all of them. */
  all: readonly RushPipelineCandidate[];
  /** The ones the search and filters leave: the cards drawn. */
  shown: readonly RushPipelineCandidate[];
  /** The viewer may move prospects now (`rush:add`, and a paid write is open). */
  canMove: boolean;
  staleDays: number;
  /** `YYYY-MM-DD` on this device. */
  today: string;
  /** The one open beside the board. */
  openId: string | null;
  /** Move into one of `stages` (`useRushMoveRequest().request`). */
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
  /** Whether this card carries the ring that marks its prospect joined. */
  canMarkJoined: (candidate: RushPipelineCandidate) => boolean;
  onMarkJoined: (candidate: RushPipelineCandidate) => void;
  /** Beside the first Bid ready column's name: the vote on bids' link. */
  bidReadyAction?: ReactNode;
  /** Drawn under the stages when the chapter has nobody yet. */
  empty?: ReactNode;
};

/**
 * Recruitment's board (R14Board, #7360): a column per working stage, in
 * order, each with its color and its count, then Bid given while anyone is in
 * it, and everyone in one as a card in its color. Joined and closed prospects
 * are behind the header's "N joined" and "N closed", which open them as a
 * list (3G2); a stage with nobody in it keeps its column with a zero
 * (R15Empty).
 *
 * A card drags to another column to move its stage, as a Pipedrive or Linear
 * card does, and the column it would land in lights while it is held over
 * it. Dragging is a pointer's way in only, so every card's menu (its "...",
 * or a right click) carries Move to, which is how a keyboard or a screen
 * reader moves a prospect, and how one is closed. A card in Bid given left
 * its stage by a mark, so it doesn't drag: its ring marks them joined.
 */
export function Board({
  stages,
  all,
  shown,
  canMove,
  staleDays,
  today,
  openId,
  onMove,
  canMarkJoined,
  onMarkJoined,
  bidReadyAction,
  empty,
}: BoardProps) {
  const router = useRouter();
  // Grouped with every column, so a joined or closed prospect is in one that
  // isn't drawn rather than in the first.
  const everyColumn = rushBoardColumns(stages, all);
  const byColumn = rushCandidatesByColumn(everyColumn, shown);
  const columns = rushOpenColumns(everyColumn);
  const bidReadyId = columns.find(({ stages: [stage] }) =>
    Boolean(stage && stage.category === "bid_ready" && !stage.hidden),
  )?.id;
  // Held in a ref as well as state: a drop reads it in the same tick.
  const held = useRef<RushPipelineCandidate | null>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  // Scrolled to the same columns, and as far down them, when it is gone back
  // to (#8644). The page's body keeps its own place as `recruitment:board`.
  const box = useRef<HTMLDivElement>(null);
  useKeptScroll(box, "recruitment:columns", "across");
  useKeptScroll(box, "recruitment:columns");
  // The one opened takes room beside the board, so each time the board gets
  // narrower it scrolls just far enough to keep their card in view.
  useEffect(() => {
    const board = box.current;
    if (!board || openId === null) return;
    let width = Infinity;
    const size = new ResizeObserver(() => {
      const narrower = board.clientWidth < width;
      width = board.clientWidth;
      const card = board.querySelector(`[data-card="${CSS.escape(openId)}"]`);
      // Their whole column, whose name stands over them and whose edges hold
      // the ring around an open card.
      const column = card?.closest("[data-column]");
      if (!narrower || !column) return;
      const room = board.getBoundingClientRect();
      const at = column.getBoundingClientRect();
      if (at.left < room.left) board.scrollLeft -= room.left - at.left;
      else if (at.right > room.right) {
        board.scrollLeft += at.right - room.right;
      }
    });
    size.observe(board);
    return () => size.disconnect();
  }, [openId]);

  const endDrag = () => {
    held.current = null;
    setHeldId(null);
    setOver(null);
  };
  /**
   * Marks a card's prospect joined, which takes the card away: a keyboard's
   * place goes on to the next card, or the one before it.
   */
  const markJoined = (candidate: RushPipelineCandidate) => {
    const from = document.activeElement;
    if (from?.matches(":focus-visible")) {
      const card = from.closest("[data-card]");
      (card?.nextElementSibling ?? card?.previousElementSibling)
        ?.querySelector<HTMLElement>("a")
        ?.focus();
    }
    onMarkJoined(candidate);
  };
  /** Where a drop on a column lands: its stage, unless it is hidden. */
  const landingsOf = (columnId: string) =>
    (columns.find((column) => column.id === columnId)?.stages ?? []).filter(
      (stage) => !stage.hidden,
    );
  const accepts = (columnId: string) => {
    const candidate = held.current;
    return (
      !!candidate &&
      candidate.stage !== columnId &&
      landingsOf(columnId).length > 0
    );
  };

  const board = (
    <div
      ref={box}
      className={cn(
        // A column's own edges are room for the ring around a card, which the
        // board would clip, so the board reaches as far past the page's.
        "fr:-mx-1 fr:flex fr:gap-0.5 fr:overflow-x-auto fr:pb-2",
        empty ? "fr:shrink-0" : "fr:min-h-0 fr:flex-1",
      )}
    >
      {columns.map((column) => {
        const cards = byColumn.get(column.id) ?? [];
        const labelId = `recruitment-column-${column.id}`;
        const colour = rushColumnColour(column);
        return (
          <section
            key={column.id}
            aria-labelledby={labelId}
            data-column={column.id}
            className={cn(
              // Never narrower than its name: the board scrolls instead.
              "fr:flex fr:flex-1 fr:basis-0 fr:flex-col fr:gap-2 fr:rounded-group fr:px-1 fr:transition-colors",
              over === column.id && "fr:bg-fill-hover",
            )}
            onDragOver={(event: DragEvent) => {
              if (!canMove || !accepts(column.id)) return;
              event.preventDefault();
              if (over !== column.id) setOver(column.id);
            }}
            onDragLeave={(event: DragEvent) => {
              const next = event.relatedTarget;
              if (next instanceof Node && event.currentTarget.contains(next)) {
                return;
              }
              setOver((current) => (current === column.id ? null : current));
            }}
            onDrop={(event: DragEvent) => {
              const candidate = held.current;
              const ok = canMove && accepts(column.id);
              endDrag();
              if (!ok || !candidate) return;
              event.preventDefault();
              onMove(candidate, landingsOf(column.id));
            }}
          >
            <div className="fr:flex fr:min-w-board-column fr:items-baseline fr:justify-between fr:gap-2 fr:px-1 fr:whitespace-nowrap">
              <h2
                id={labelId}
                className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-body"
              >
                <StageDot color={colour} />
                <span className="fr:font-semibold">{column.label}</span>
                <span className="fr:text-text-muted fr:tabular-nums">
                  {cards.length}
                </span>
              </h2>
              {column.id === bidReadyId ? bidReadyAction : null}
            </div>
            {/* As wide as the column its name made, and never what widens it:
                a card's words wrap. */}
            <ul className="fr:m-0 fr:flex fr:w-0 fr:min-w-full fr:list-none fr:flex-col fr:gap-2 fr:p-0">
              {cards.map((candidate) => {
                const entries: MenuEntry[] = [
                  {
                    label: RUSH_BOARD_WORDS.open,
                    icon: "opens",
                    onSelect: () => router.push(prospectAddress(candidate.id)),
                  },
                  ...(canMove
                    ? rushCardMoves(candidate, stages).map(
                        (stage): MenuEntry => ({
                          label: `${RUSH_MOVE_WORDS.moveTo} ${stage.label}`,
                          track: "board: move to",
                          icon: "goTo",
                          onSelect: () => onMove(candidate, [stage]),
                        }),
                      )
                    : []),
                ];
                const rings = canMarkJoined(candidate);
                const lit = menuOpenId === candidate.id;
                const rightShown = rings || lit;
                return (
                  // A right click opens the same menu.
                  <ContextMenu
                    key={candidate.id}
                    entries={entries}
                    label={candidate.display_name}
                  >
                    <li
                      draggable={canMove && !rushPlacedByBid(candidate)}
                      data-card={candidate.id}
                      onDragStart={(event) => {
                        held.current = candidate;
                        setHeldId(candidate.id);
                        event.dataTransfer?.setData("text/plain", candidate.id);
                        if (event.dataTransfer) {
                          event.dataTransfer.effectAllowed = "move";
                        }
                      }}
                      onDragEnd={endDrag}
                      className={cn(
                        "fr:group fr:relative fr:transition-opacity",
                        heldId === candidate.id && "fr:opacity-disabled",
                      )}
                    >
                      <Card
                        candidate={candidate}
                        colour={colour}
                        rings={rings}
                        staleDays={staleDays}
                        today={today}
                        current={candidate.id === openId}
                      />
                      <div
                        className={cn(
                          "fr:absolute fr:inset-y-0 fr:right-1.5 fr:items-center fr:gap-0.5",
                          // The ring always shows; without it, only the "...".
                          rightShown
                            ? "fr:flex"
                            : "fr:hidden fr:group-hover:flex fr:group-focus-visible-within:flex",
                        )}
                      >
                        <span
                          className={cn(
                            // Over the card's words, so it has a floor.
                            "fr:rounded-button fr:bg-float",
                            lit
                              ? "fr:flex"
                              : "fr:hidden fr:group-hover:flex fr:group-focus-visible-within:flex",
                          )}
                        >
                          <MoreMenu
                            size="small"
                            label={`${RUSH_BOARD_WORDS.more} ${candidate.display_name}`}
                            entries={entries}
                            onOpenChange={(open) =>
                              setMenuOpenId((id) =>
                                open
                                  ? candidate.id
                                  : id === candidate.id
                                    ? null
                                    : id,
                              )
                            }
                          />
                        </span>
                        {rings ? (
                          <CircleButton
                            word={RUSH_ACTION_WORDS.joined}
                            label={`${RUSH_ACTION_WORDS.joined}: ${candidate.display_name}`}
                            track="board: mark joined"
                            onPress={() => markJoined(candidate)}
                          />
                        ) : null}
                      </div>
                    </li>
                  </ContextMenu>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
  return empty ? (
    <>
      {board}
      {empty}
    </>
  ) : (
    board
  );
}

/**
 * One card: what to do about them or how they stand, and whether somebody else
 * may be them. Its "..." comes up over its end; the ring has a place there.
 */
function Card({
  candidate,
  colour,
  rings,
  staleDays,
  today,
  current,
}: {
  candidate: RushPipelineCandidate;
  colour: TicketColour;
  /** The ring that marks them joined is on it. */
  rings: boolean;
  staleDays: number;
  today: string;
  current: boolean;
}) {
  const name = candidate.display_name;
  const { line, late } = rushBoardLine(candidate, staleDays, today);
  const twin = rushMayBeDuplicate(candidate);
  return (
    <CardPress
      track="board: a prospect"
      label={[name, line, twin ? STATUS_WORDS.duplicate : null]
        .filter(Boolean)
        .join(", ")}
      corners="control"
      ring={current ? "current" : undefined}
      href={prospectAddress(candidate.id)}
      // The card drags, and not its address.
      draggable={false}
    >
      <ProspectCard
        small
        initials={faceInitials(name)}
        color={colour}
        name={
          twin ? (
            <>
              {name}{" "}
              <Symbol
                name="possibleDuplicate"
                size="small"
                className="fr:inline fr:align-text-bottom"
              />
            </>
          ) : (
            name
          )
        }
        line={line}
        late={late}
        end={rings ? <span className="fr:size-icon" /> : undefined}
      />
    </CardPress>
  );
}
