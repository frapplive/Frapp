"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  rushMemberOptions,
  rushMovableStages,
  rushMoveTargets,
  rushMayBeDuplicate,
  rushOwnerProblem,
  rushRowMark,
  rushStageLabel,
  useChapterRoster,
  useMemberDisplayNames,
  useSetRushOwner,
  useViewerUserId,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { RUSH_FILTER_WORDS } from "@repo/hooks/rush-filter-rows";
import {
  RUSH_LIST_DEFAULT_SORT,
  RUSH_LIST_WORDS,
  rushGiveToChoices,
  rushListNextSort,
  rushListSorted,
  type RushListSort,
  type RushListSortKey,
} from "@repo/hooks/rush-list";
import { size } from "@repo/theme/tokens";
import {
  RUSH_CLOSED_REASON_LABELS,
  formatRushDay,
  formatRushRatingAverage,
  toastLine,
} from "@repo/validation";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { ContextMenu, MoreMenu, type MenuEntry } from "../ui/menu";
import { useElementWidth } from "../ui/element-width";
import { errorToast } from "../ui/toast";

export type ProspectListProps = {
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  /** Already narrowed by search and filters by the page. */
  candidates: readonly RushPipelineCandidate[];
  access: RushPipelineAccess;
  /** The paid-write hold's reason, or null when writes are open (usePaidWriteHold().hold). */
  hold: string | null;
  /** The list is showing closed prospects (Stage filter = Closed): add a Closed-reason column. */
  closed: boolean;
  /** The prospect open beside the list, drawn as current. */
  openId: string | null;
  staleDays: number;
  /** YYYY-MM-DD on this device. */
  today: string;
  onOpen: (candidate: RushPipelineCandidate) => void;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
  /**
   * The sort, when the page holds it (so it outlives the list, which a
   * narrow window unmounts to open a prospect). Left out, the list keeps
   * its own, newest first.
   */
  sort?: RushListSort;
  onSortChange?: (sort: RushListSort) => void;
};

/** A column a narrow list can leave out. */
type Foldable = "lastContact" | "rating" | "owner" | "followUp";

/**
 * Below what width each column folds, least read first, on the list's own
 * width: beside chat the list is often under 600, and a table that scrolls
 * sideways hides the row's "..." off the edge (rulebook, 11-24). Name, Stage
 * and the "..." always show; the prospect's pane holds every fact a folded
 * column drops. Follow-up's width holds the closed list's reason too.
 */
const FOLDS: Readonly<Record<Foldable, number>> = {
  lastContact: size.paneNarrow + size.row * 4,
  rating: size.paneNarrow + size.row * 2,
  owner: size.paneNarrow,
  followUp: size.paneNarrow - size.row,
};

/**
 * Recruitment's List (R14List, step 3G2 of #6457): the board's prospects as
 * one table, the way Linear's List shows the same issues as its Board and a
 * Pipedrive deal list leads with owner and next activity. Each column header
 * sorts, newest first until one is picked (legacy's keys, `rushListSorted`).
 * A row's name opens the prospect beside the list, and its menu ("...", or a
 * right click) has Open, Move to and Give to.
 *
 * It is a real table, so a screen reader reads each cell with its column's
 * name and hears which way a column is sorted. Its body is drawn as a group:
 * rows on one raised, edged surface, ruled apart, the open one held.
 *
 * Not built: R14List's checkboxes and "N selected · Give to" bar (there is
 * no endpoint that gives many at once) and its source line.
 */
export function ProspectList({
  stages,
  candidates,
  access,
  hold,
  closed,
  openId,
  staleDays,
  today,
  onOpen,
  onMove,
  sort: heldSort,
  onSortChange,
}: ProspectListProps) {
  const [ownSort, setOwnSort] = useState<RushListSort>(RUSH_LIST_DEFAULT_SORT);
  const sort = heldSort ?? ownSort;
  const pickSort = (key: RushListSortKey) => {
    const next = rushListNextSort(sort, key);
    if (onSortChange) onSortChange(next);
    if (heldSort === undefined) setOwnSort(next);
  };
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const faces = useMemberDisplayNames();
  const viewerId = useViewerUserId();
  const canMove = access.move && hold === null;
  // The owner write takes either: `rush:add` claims or lets go, and
  // `rush:manage` gives to anyone (`rushGiveToChoices`).
  const canGive = (access.add || access.manage) && hold === null;
  const roster = useChapterRoster({ enabled: canGive });
  const members = rushMemberOptions(roster.data, viewerId);
  const setOwner = useSetRushOwner();
  const movable = rushMovableStages(stages);

  const rows = useMemo(
    () => rushListSorted(candidates, stages, sort, staleDays, today),
    [candidates, stages, sort, staleDays, today],
  );

  const shows = (column: Foldable) => width === null || width >= FOLDS[column];
  const showRating = access.viewResults && shows("rating");

  const give = (
    candidate: RushPipelineCandidate,
    ownerId: string | null,
    ownerName: string | null,
  ) =>
    setOwner.mutate(
      { candidateId: candidate.id, ownerId, ownerName },
      {
        onError: (error) =>
          errorToast({
            line: toastLine(
              RUSH_LIST_WORDS.giveFailed(candidate.display_name),
              rushOwnerProblem(error) ??
                errorCopy(
                  error,
                  RUSH_LIST_WORDS.giveFailed(candidate.display_name),
                ),
            ),
            track: "list: give failed",
          }),
      },
    );

  const entriesFor = (candidate: RushPipelineCandidate): MenuEntry[] => {
    const choices = canGive
      ? rushGiveToChoices(candidate, members, access, viewerId)
      : [];
    return [
      {
        label: RUSH_BOARD_WORDS.open,
        icon: <S.opens />,
        onSelect: () => onOpen(candidate),
      },
      ...(canMove
        ? rushMoveTargets(candidate, movable).map((stage): MenuEntry => ({
            label: `${RUSH_MOVE_WORDS.moveTo} ${stage.label}`,
            track: "list: move to",
            icon: <S.goTo />,
            onSelect: () => onMove(candidate, [stage]),
          }))
        : []),
      ...(choices.length > 0
        ? [
            {
              label: RUSH_LIST_WORDS.giveTo,
              icon: <S.person />,
              onSelect: () => undefined,
              submenu: choices.map((choice): MenuEntry => ({
                label: choice.label,
                track: "list: choice label",
                icon: <S.person />,
                onSelect: () =>
                  give(candidate, choice.ownerId, choice.ownerName),
              })),
            },
          ]
        : []),
    ];
  };

  const header = (key: RushListSortKey, label: string) => (
    <SortHeader
      label={label}
      sort={sort.key === key ? sort.dir : null}
      onSort={() => pickSort(key)}
    />
  );

  return (
    <div ref={ref} className="fr:min-w-0">
      <table
        aria-label={RUSH_LIST_WORDS.label}
        className="fr:w-full fr:border-separate fr:border-spacing-0 fr:text-label"
      >
        <thead>
          <tr>
            {header("name", RUSH_LIST_WORDS.name)}
            {header("stage", RUSH_LIST_WORDS.stage)}
            {closed && shows("followUp")
              ? header("closed_reason", RUSH_LIST_WORDS.closedReason)
              : null}
            {shows("owner") ? header("owner", RUSH_LIST_WORDS.owner) : null}
            {!closed && shows("followUp")
              ? header("follow_up", RUSH_LIST_WORDS.followUp)
              : null}
            {shows("lastContact")
              ? header("last_contact", RUSH_LIST_WORDS.lastContact)
              : null}
            {showRating ? header("rating", RUSH_LIST_WORDS.rating) : null}
            <th scope="col" className="fr:w-control">
              <span className="fr:sr-only">{RUSH_LIST_WORDS.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody
          className={cn(
            // The body is a group: one raised, edged surface, ruled apart.
            "fr:[&>tr>td]:border-t fr:[&>tr>td]:border-line",
            "fr:[&>tr>td:first-child]:border-l fr:[&>tr>td:last-child]:border-r fr:[&>tr:last-child>td]:border-b",
            "fr:[&>tr:first-child>td:first-child]:rounded-tl-group fr:[&>tr:first-child>td:last-child]:rounded-tr-group",
            "fr:[&>tr:last-child>td:first-child]:rounded-bl-group fr:[&>tr:last-child>td:last-child]:rounded-br-group",
          )}
        >
          {rows.map((candidate) => {
            const entries = entriesFor(candidate);
            const current = candidate.id === openId;
            const lit = current || menuOpenId === candidate.id;
            const mark = rushRowMark(
              candidate,
              staleDays,
              today,
              stages.find((s) => s.key === candidate.stage)?.category ===
                "closed",
            );
            const rating =
              candidate.rating_average != null
                ? formatRushRatingAverage(candidate.rating_average)
                : null;
            const row = (
              <tr
                key={candidate.id}
                data-row={candidate.id}
                aria-current={current ? "true" : undefined}
                className={cn(
                  "fr:group",
                  current ? "fr:[&>td]:bg-held" : "fr:[&>td]:bg-raised",
                )}
              >
                <Cell wide>
                  <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
                    <Face size="medium" name={candidate.display_name} />
                    <button
                      type="button"
                      onClick={() => onOpen(candidate)}
                      className={cn(
                        "fr:min-w-0 fr:cursor-pointer fr:truncate fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-body fr:font-semibold fr:text-text fr:hover:underline",
                        FOCUS_CLASS,
                      )}
                    >
                      {candidate.display_name}
                    </button>
                    {rushMayBeDuplicate(candidate) ? (
                      <StatusSymbol status="duplicate" className="fr:-ml-2" />
                    ) : null}
                  </span>
                </Cell>
                <Cell muted>
                  {closed
                    ? (stages.find((s) => s.key === candidate.stage)?.label ??
                      rushStageLabel(stages, candidate))
                    : rushStageLabel(stages, candidate)}
                </Cell>
                {closed && shows("followUp") ? (
                  <Cell muted>
                    {candidate.closed_reason ? (
                      RUSH_CLOSED_REASON_LABELS[candidate.closed_reason]
                    ) : (
                      <Nothing />
                    )}
                  </Cell>
                ) : null}
                {shows("owner") ? (
                  <Cell>
                    <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
                      {candidate.owner_id ? (
                        <>
                          <Face
                            size="small"
                            name={
                              candidate.owner_name ??
                              RUSH_FILTER_WORDS.formerMember
                            }
                            src={faces.avatarFor(candidate.owner_id)}
                            tint={faces.avatarTintFor(candidate.owner_id)}
                          />
                          <span className="fr:truncate fr:text-text">
                            {candidate.owner_name ??
                              RUSH_FILTER_WORDS.formerMember}
                          </span>
                        </>
                      ) : (
                        <>
                          <span
                            aria-hidden="true"
                            className="fr:size-face-small fr:shrink-0 fr:rounded-full fr:border fr:border-dashed fr:border-line-strong"
                          />
                          <span className="fr:truncate fr:text-text-faint">
                            {RUSH_LIST_WORDS.noOwner}
                          </span>
                        </>
                      )}
                    </span>
                  </Cell>
                ) : null}
                {!closed && shows("followUp") ? (
                  <Cell>
                    {mark ? (
                      <span
                        className={
                          mark.tone === "planned"
                            ? "fr:text-text-muted"
                            : "fr:text-warn"
                        }
                      >
                        {mark.label}
                      </span>
                    ) : (
                      <Nothing />
                    )}
                  </Cell>
                ) : null}
                {shows("lastContact") ? (
                  <Cell muted>
                    {candidate.last_contact_on ? (
                      formatRushDay(candidate.last_contact_on, today)
                    ) : (
                      <Nothing />
                    )}
                  </Cell>
                ) : null}
                {showRating ? (
                  <Cell muted>
                    {rating ? (
                      <span
                        aria-label={RUSH_BOARD_WORDS.rating(rating)}
                        className="fr:flex fr:items-center fr:gap-0.5 fr:tabular-nums"
                      >
                        <S.star
                          aria-hidden="true"
                          fill="currentColor"
                          className="fr:size-icon-small"
                        />
                        {rating}
                      </span>
                    ) : (
                      <Nothing />
                    )}
                  </Cell>
                ) : null}
                <Cell>
                  {/* Shown on hover, once the row has the focus, while its
                      menu is open, and always to a finger, so a keyboard tabs
                      from the name to it. */}
                  <span
                    className={cn(
                      "fr:flex fr:justify-end",
                      !lit &&
                        "fr:invisible fr:group-hover:visible fr:group-focus-within:visible fr:pointer-coarse:visible",
                    )}
                  >
                    <MoreMenu
                      size="small"
                      label={`${RUSH_BOARD_WORDS.more} ${candidate.display_name}`}
                      entries={entries}
                      onOpenChange={(open) =>
                        setMenuOpenId((id) =>
                          open ? candidate.id : id === candidate.id ? null : id,
                        )
                      }
                    />
                  </span>
                </Cell>
              </tr>
            );
            return (
              <ContextMenu
                key={candidate.id}
                entries={entries}
                label={candidate.display_name}
              >
                {row}
              </ContextMenu>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One cell. Its body carries the row's hover, so the wash lies over the
 * raised surface rather than under it.
 */
function Cell({
  wide = false,
  muted = false,
  children,
}: {
  /** The name's column: takes the room the others leave, and truncates. */
  wide?: boolean;
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <td
      className={cn("fr:p-0 fr:align-middle", wide && "fr:w-full fr:max-w-0")}
    >
      <div
        className={cn(
          "fr:flex fr:min-h-row fr:items-center fr:px-3 fr:whitespace-nowrap fr:transition-colors fr:group-hover:bg-fill-hover",
          muted ? "fr:text-text-muted" : "fr:text-text",
        )}
      >
        {children}
      </div>
    </td>
  );
}

/** An empty fact: a quiet dash, read out as "None". */
function Nothing() {
  return (
    <>
      <span aria-hidden="true" className="fr:text-text-off">
        –
      </span>
      <span className="fr:sr-only">{RUSH_LIST_WORDS.none}</span>
    </>
  );
}

function SortHeader({
  label,
  sort,
  onSort,
}: {
  label: string;
  sort: "asc" | "desc" | null;
  onSort: () => void;
}) {
  const Arrow = sort === "asc" ? S.arrowUp : S.arrowDown;
  return (
    <th
      scope="col"
      aria-sort={
        sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"
      }
      className="fr:px-3 fr:pb-2 fr:text-left fr:font-regular"
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "fr:inline-flex fr:cursor-pointer fr:items-center fr:gap-1 fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:whitespace-nowrap fr:text-text-muted fr:hover:text-text",
          sort && "fr:text-text",
          FOCUS_CLASS,
        )}
      >
        {label}
        {sort ? (
          <Arrow aria-hidden="true" className="fr:size-icon-small" />
        ) : null}
      </button>
    </th>
  );
}
