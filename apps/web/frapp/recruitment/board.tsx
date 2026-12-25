"use client";

import { useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  rushBoardColumns,
  rushCandidatesByColumn,
  rushCardLine,
  rushCardMark,
  rushCardMoves,
  rushOpenColumns,
  rushPlacedByBid,
  useMemberDisplayNames,
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import { RUSH_ACTION_WORDS } from "@repo/hooks/rush-prospect-actions";
import { formatRushRatingAverage } from "@repo/validation";
import { S } from "../ui/symbol";
import { cn } from "../ui/cn";
import { CircleButton } from "../ui/day-list";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { ContextMenu, MoreMenu, type MenuEntry } from "../ui/menu";
import { StarFigure } from "../ui/stars";
import { StatusSymbol } from "../ui/status-symbol";
import { useKeptScroll } from "../ui/use-kept-scroll";

export type BoardProps = {
  stages: readonly RushStage[];
  /** Every prospect in the pipeline: the columns are drawn from all of them. */
  all: readonly RushPipelineCandidate[];
  /** The ones the search and filters leave: the cards drawn. */
  shown: readonly RushPipelineCandidate[];
  /** The viewer may move prospects now (`rush:add`, and a paid write is open). */
  canMove: boolean;
  /** The viewer sees star averages (`rush:view_results`). */
  viewResults: boolean;
  staleDays: number;
  /** `YYYY-MM-DD` on this device. */
  today: string;
  /** Opens a prospect beside the board. Left out, a card is not a button. */
  onOpen?: (candidate: RushPipelineCandidate) => void;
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
 * order, each with its count, then Bid given while anyone is in it. Joined
 * and closed prospects are behind the header's "N joined" and "N closed", not
 * columns (R14's picked board), which open them as a list (3G2); a stage with
 * nobody in it keeps its column with a zero (R15Empty).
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
  viewResults,
  staleDays,
  today,
  onOpen,
  onMove,
  canMarkJoined,
  onMarkJoined,
  bidReadyAction,
  empty,
}: BoardProps) {
  // Grouped with every column, so a joined or closed prospect is in one that
  // isn't drawn rather than in the first.
  const everyColumn = rushBoardColumns(stages, all);
  const byColumn = rushCandidatesByColumn(everyColumn, shown);
  const columns = rushOpenColumns(everyColumn);
  const bidReadyId = columns.find(({ stages: [stage] }) =>
    Boolean(stage && stage.category === "bid_ready" && !stage.hidden),
  )?.id;
  const faces = useMemberDisplayNames();
  // Held in a ref as well as state: a drop reads it in the same tick.
  const held = useRef<RushPipelineCandidate | null>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Scrolled across to the same columns when it is gone back to (#8644).
  const box = useRef<HTMLDivElement>(null);
  useKeptScroll(box, "recruitment:board", "across");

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
        ?.querySelector<HTMLElement>("button")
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
        "fr:flex fr:gap-2.5 fr:overflow-x-auto fr:pb-2",
        empty ? "fr:shrink-0" : "fr:min-h-0 fr:flex-1",
      )}
    >
      {columns.map((column) => {
        const cards = byColumn.get(column.id) ?? [];
        const labelId = `recruitment-column-${column.id}`;
        return (
          <section
            key={column.id}
            aria-labelledby={labelId}
            data-column={column.id}
            className={cn(
              "fr:flex fr:min-w-board-column fr:flex-1 fr:basis-0 fr:flex-col fr:gap-2 fr:rounded-group fr:transition-colors",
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
            <div className="fr:flex fr:items-baseline fr:justify-between fr:gap-2 fr:px-1">
              <h2
                id={labelId}
                className="fr:m-0 fr:flex fr:min-w-0 fr:items-baseline fr:gap-2 fr:text-label"
              >
                <span className="fr:truncate fr:font-semibold">
                  {column.label}
                </span>
                <span className="fr:text-text-muted fr:tabular-nums">
                  {cards.length}
                </span>
              </h2>
              {column.id === bidReadyId ? bidReadyAction : null}
            </div>
            <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0">
              {cards.map((candidate) => {
                const entries: MenuEntry[] = [
                  ...(onOpen
                    ? [
                        {
                          label: RUSH_BOARD_WORDS.open,
                          icon: <S.opens />,
                          onSelect: () => onOpen(candidate),
                        },
                      ]
                    : []),
                  ...(canMove
                    ? rushCardMoves(candidate, stages).map(
                        (stage): MenuEntry => ({
                          label: `${RUSH_MOVE_WORDS.moveTo} ${stage.label}`,
                          track: "board: move to",
                          icon: <S.goTo />,
                          onSelect: () => onMove(candidate, [stage]),
                        }),
                      )
                    : []),
                ];
                const draggable = canMove && !rushPlacedByBid(candidate);
                const hasMenu = entries.length > 0;
                const card = (
                  <li
                    key={candidate.id}
                    // With no name button (no `onOpen`), the card itself
                    // takes the focus, so a keyboard reaches its "..." and
                    // Move to.
                    tabIndex={hasMenu && !onOpen ? 0 : undefined}
                    aria-label={
                      hasMenu && !onOpen ? candidate.display_name : undefined
                    }
                    draggable={draggable}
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
                      "fr:group fr:relative fr:rounded-tile fr:border fr:border-line fr:bg-raised fr:transition-opacity",
                      draggable && "fr:cursor-grab fr:active:cursor-grabbing",
                      heldId === candidate.id && "fr:opacity-disabled",
                      FOCUS_CLASS,
                    )}
                  >
                    <Card
                      candidate={candidate}
                      ownerFace={
                        candidate.owner_id ? (
                          <Face
                            size="small"
                            name={candidate.owner_name}
                            src={faces.avatarFor(candidate.owner_id)}
                            tint={faces.avatarTintFor(candidate.owner_id)}
                          />
                        ) : (
                          <span
                            role="img"
                            aria-label={RUSH_BOARD_WORDS.noOwner}
                            className="fr:size-face-small fr:shrink-0 fr:rounded-full fr:border fr:border-dashed fr:border-line-strong"
                          />
                        )
                      }
                      // Once a bid is given, the average has done its work.
                      viewResults={viewResults && column.kind === "stage"}
                      ring={
                        canMarkJoined(candidate) ? (
                          <CircleButton
                            word={RUSH_ACTION_WORDS.joined}
                            label={`${RUSH_ACTION_WORDS.joined}: ${candidate.display_name}`}
                            track="board: mark joined"
                            onPress={() => markJoined(candidate)}
                          />
                        ) : null
                      }
                      staleDays={staleDays}
                      today={today}
                      onOpen={onOpen ? () => onOpen(candidate) : undefined}
                    />
                    {/* Shown on hover, and once the card has the focus, so a
                          keyboard tabs from the card to Move to. */}
                    {hasMenu ? (
                      <div className="fr:absolute fr:top-1 fr:right-1 fr:hidden fr:rounded-control fr:bg-raised fr:group-hover:flex fr:group-focus-visible-within:flex">
                        <MoreMenu
                          size="small"
                          label={`${RUSH_BOARD_WORDS.more} ${candidate.display_name}`}
                          entries={entries}
                        />
                      </div>
                    ) : null}
                  </li>
                );
                // A right click opens the same menu, when there is one.
                return hasMenu ? (
                  <ContextMenu
                    key={candidate.id}
                    entries={entries}
                    label={candidate.display_name}
                  >
                    {card}
                  </ContextMenu>
                ) : (
                  card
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
 * One card (R14Board): the name with the owner's face (an empty circle for
 * nobody), then a quiet line and, at its end, the star average for whoever
 * sees results, the one status symbol (`rushCardMark`), and the ring that
 * marks someone given a bid joined.
 */
function Card({
  candidate,
  ownerFace,
  viewResults,
  ring,
  staleDays,
  today,
  onOpen,
}: {
  candidate: RushPipelineCandidate;
  ownerFace: ReactNode;
  viewResults: boolean;
  ring: ReactNode;
  staleDays: number;
  today: string;
  onOpen?: () => void;
}) {
  const mark = rushCardMark(candidate, staleDays, today);
  const rating =
    viewResults && candidate.rating_average != null
      ? formatRushRatingAverage(candidate.rating_average)
      : null;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1 fr:px-3 fr:py-2.5">
      <div className="fr:flex fr:items-center fr:gap-2">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className={cn(
              "fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:truncate fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-label fr:font-semibold fr:text-text fr:after:absolute fr:after:inset-0 fr:after:rounded-tile",
              FOCUS_CLASS,
            )}
          >
            {candidate.display_name}
          </button>
        ) : (
          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:font-semibold">
            {candidate.display_name}
          </span>
        )}
        {ownerFace}
      </div>
      <div className="fr:flex fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted">
        <span className="fr:min-w-0 fr:flex-1 fr:truncate">
          {rushCardLine(candidate, today)}
        </span>
        {rating ? (
          <StarFigure
            average={rating}
            label={RUSH_BOARD_WORDS.rating(rating)}
          />
        ) : null}
        {mark ? (
          <StatusSymbol
            status={mark.status}
            word={mark.word}
            // Its 28 press box overhangs the line, so every card is one height.
            className="fr:relative fr:-my-1.5 fr:-mr-1"
          />
        ) : null}
        {ring ? (
          // Centred under the face, and no taller than the line.
          <span className="fr:-my-0.5 fr:mr-0.5 fr:flex fr:shrink-0">
            {ring}
          </span>
        ) : null}
      </div>
    </div>
  );
}
