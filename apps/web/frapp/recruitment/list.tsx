"use client";

import { useMemo, useState } from "react";
import {
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  rushCardMoves,
  rushClosedReasonLabel,
  rushMemberOptions,
  rushMayBeDuplicate,
  rushRowMark,
  rushStandingLabel,
  useChapterRoster,
  useMemberDisplayNames,
  useSetRushOwner,
  useViewerUserId,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
} from "@repo/hooks";
import { RUSH_FILTER_WORDS } from "@repo/hooks/rush-filter-rows";
import {
  RUSH_LIST_DEFAULT_SORT,
  RUSH_LIST_WORDS,
  rushGiveFailedLine,
  rushGiveToChoices,
  rushListNextSort,
  rushListSorted,
  type RushListSort,
  type RushListSortKey,
} from "@repo/hooks/rush-list";
import { rushProspectColour } from "@repo/hooks/rush-people";
import { size } from "@repo/theme/tokens";
import { ProspectFace } from "@repo/ui/web/prospect";
import {
  faceInitials,
  formatRushDay,
  formatRushRatingAverage,
} from "@repo/validation";
import { Rating } from "@repo/ui/web/rating";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { Symbol } from "@repo/ui/web/symbol";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { ContextMenu, MoreMenu, type MenuEntry } from "../ui/menu";
import { useElementWidth } from "../ui/element-width";
import {
  TABLE_BODY_CLASS,
  TABLE_CLASS,
  TableCell,
  TableHeader,
  TableName,
  TableNothing,
  tableRowClass,
} from "../ui/table";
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
type Foldable = "lastContact" | "rating" | "owner" | "followUp" | "stage";

/**
 * Below what width each column folds, least read first, on the list's own
 * width: beside chat the list is often under 600, and a table that scrolls
 * sideways hides the row's "..." off the edge. Name and the "..." always
 * show, and Stage down to a phone's window, where it left a name one
 * letter; the prospect's pane holds every fact a folded column drops.
 * Follow-up's width holds the closed list's reason too.
 */
const FOLDS: Readonly<Record<Foldable, number>> = {
  lastContact: size.paneNarrow + size.row * 4,
  rating: size.paneNarrow + size.row * 2,
  owner: size.paneNarrow,
  followUp: size.paneNarrow - size.row,
  stage: size.paneNarrow / 2,
};

/**
 * Recruitment's List (R14List, step 3G2 of #6457): the board's prospects as
 * one table, the way Linear's List shows the same issues as its Board and a
 * Pipedrive deal list leads with owner and next activity. Each column header
 * sorts, newest first until one is picked (legacy's keys, `rushListSorted`).
 * A row's name opens the prospect beside the list, and its menu ("...", or a
 * right click) has Open, Move to and Give to.
 *
 * Drawn with `ui/table.tsx`, as a council's Recruitment is.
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
      {
        candidateId: candidate.id,
        ownerId,
        ownerName,
        onlyIfUnowned: candidate.owner_id === null,
      },
      {
        onError: (error) =>
          errorToast({
            line: rushGiveFailedLine(candidate.display_name, error),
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
        icon: <Symbol name="opens" />,
        onSelect: () => onOpen(candidate),
      },
      ...(canMove
        ? rushCardMoves(candidate, stages).map((stage): MenuEntry => ({
            label: `${RUSH_MOVE_WORDS.moveTo} ${stage.label}`,
            track: "list: move to",
            icon: <Symbol name="goTo" />,
            onSelect: () => onMove(candidate, [stage]),
          }))
        : []),
      ...(choices.length > 0
        ? [
            {
              label: RUSH_LIST_WORDS.giveTo,
              icon: <Symbol name="person" />,
              onSelect: () => undefined,
              submenu: choices.map((choice): MenuEntry => ({
                label: choice.label,
                track: "list: choice label",
                icon: <Symbol name="person" />,
                onSelect: () =>
                  give(candidate, choice.ownerId, choice.ownerName),
              })),
            },
          ]
        : []),
    ];
  };

  const header = (key: RushListSortKey, label: string) => (
    <TableHeader
      label={label}
      sort={sort.key === key ? sort.dir : null}
      onSort={() => pickSort(key)}
    />
  );

  return (
    <div ref={ref} className="fr:min-w-0">
      <table aria-label={RUSH_LIST_WORDS.label} className={TABLE_CLASS}>
        <thead>
          <tr>
            {header("name", RUSH_LIST_WORDS.name)}
            {shows("stage") ? header("stage", RUSH_LIST_WORDS.stage) : null}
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
        <tbody className={TABLE_BODY_CLASS}>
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
            const reason = rushClosedReasonLabel(candidate);
            const rating =
              candidate.rating_average != null
                ? formatRushRatingAverage(candidate.rating_average)
                : null;
            const row = (
              <tr
                key={candidate.id}
                data-row={candidate.id}
                aria-current={current ? "true" : undefined}
                className={tableRowClass(current)}
              >
                <TableCell wide>
                  <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
                    <ProspectFace
                      small
                      initials={faceInitials(candidate.display_name)}
                      color={rushProspectColour(candidate, stages)}
                    />
                    <TableName onOpen={() => onOpen(candidate)}>
                      {candidate.display_name}
                    </TableName>
                    {rushMayBeDuplicate(candidate) ? (
                      <span className="fr:-ml-2 fr:flex">
                        <StatusSymbol status="duplicate" />
                      </span>
                    ) : null}
                  </span>
                </TableCell>
                {shows("stage") ? (
                  <TableCell muted>
                    {closed
                      ? (stages.find((s) => s.key === candidate.stage)?.label ??
                        rushStandingLabel(stages, candidate))
                      : rushStandingLabel(stages, candidate)}
                  </TableCell>
                ) : null}
                {closed && shows("followUp") ? (
                  <TableCell muted>
                    {reason ?? <TableNothing label={RUSH_LIST_WORDS.none} />}
                  </TableCell>
                ) : null}
                {shows("owner") ? (
                  <TableCell>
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
                  </TableCell>
                ) : null}
                {!closed && shows("followUp") ? (
                  <TableCell>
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
                      <TableNothing label={RUSH_LIST_WORDS.none} />
                    )}
                  </TableCell>
                ) : null}
                {shows("lastContact") ? (
                  <TableCell muted>
                    {candidate.last_contact_on ? (
                      formatRushDay(candidate.last_contact_on, today)
                    ) : (
                      <TableNothing label={RUSH_LIST_WORDS.none} />
                    )}
                  </TableCell>
                ) : null}
                {showRating ? (
                  <TableCell muted>
                    {rating ? (
                      <Rating
                        on="row"
                        average={rating}
                        label={RUSH_BOARD_WORDS.rating(rating)}
                      />
                    ) : (
                      <TableNothing label={RUSH_LIST_WORDS.none} />
                    )}
                  </TableCell>
                ) : null}
                <TableCell>
                  {/* Shown on hover, once the row has the focus, while its
                      menu is open, and always to a finger, so a keyboard tabs
                      from the name to it. */}
                  <span
                    className={cn(
                      "fr:flex fr:justify-end",
                      !lit &&
                        "fr:invisible fr:group-hover:visible fr:group-focus-visible-within:visible fr:pointer-coarse:visible",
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
                </TableCell>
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
