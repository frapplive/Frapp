"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  rushMovableStages,
  rushRatingSummary,
  rushStageLabel,
  type RushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
  type RushTag,
  rushRowMark,
} from "@repo/hooks";
import { formatDay } from "@repo/formatting";
import {
  RUSH_LIST_DEFAULT_SORT,
  rushListNextSort,
  rushListSorted,
  type RushListSort,
  type RushListSortKey,
} from "@repo/hooks/rush-list";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RowMenu, type RowMenuEntry } from "@/components/shared/row-menu";
import { FOCUS_RING } from "@/components/ui/focus";
import { cn } from "@/lib/utils";
import { rushMoveEntries } from "./rush-board";
import { RushBidBadge, RushFollowUpFact, RushTagChips } from "./rush-facts";

type SortKey = RushListSortKey;

/**
 * The list (#5924): the board's prospects as one table, the way Linear's
 * List shows the same issues as its Board. Each column header sorts; the
 * newest first until one is picked. A row opens the prospect's panel, and
 * its menu (⋯, right-click) has the same Move to as a card. The rating
 * column shows only to a role that sees results.
 *
 * Owner and Follow-up (#5934) take the place Added by had: who is working a
 * prospect and what is due on them is what a recruiter sorts by, as a
 * Pipedrive deal list leads with owner and next activity. Sorting Follow-up
 * puts the prospects that need one first, then follow-ups by day, then
 * prospects with nothing due. Who added a prospect is on their panel.
 */
export function RushList({
  stages,
  tags,
  candidates,
  access,
  writable,
  selectedId,
  staleDays,
  today,
  onOpen,
  onMove,
}: {
  stages: readonly RushStage[];
  tags: readonly RushTag[];
  candidates: readonly RushPipelineCandidate[];
  access: RushPipelineAccess;
  writable: boolean;
  selectedId: string | null;
  staleDays: number;
  today: string;
  onOpen: (candidate: RushPipelineCandidate) => void;
  onMove: (
    candidate: RushPipelineCandidate,
    stages: readonly RushStage[],
  ) => void;
}) {
  const [sort, setSort] = useState<RushListSort>(RUSH_LIST_DEFAULT_SORT);
  const movable = rushMovableStages(stages);
  const canMove = access.move && writable;
  const showRating = access.viewResults;

  const closedKeys = useMemo(
    () =>
      new Set(stages.filter((s) => s.category === "closed").map((s) => s.key)),
    [stages],
  );
  const workOf = (candidate: RushPipelineCandidate) =>
    rushRowMark(candidate, staleDays, today, closedKeys.has(candidate.stage));

  const rows = useMemo(
    () => rushListSorted(candidates, stages, sort, staleDays, today),
    [candidates, stages, sort, staleDays, today],
  );

  const header = (key: SortKey, label: string, className?: string) => (
    <SortHeader
      label={label}
      className={className}
      sort={sort.key === key ? sort.dir : null}
      onSort={() => setSort((current) => rushListNextSort(current, key))}
    />
  );

  return (
    <Table>
      <TableHeader>
        <TableRow>
          {header("name", "Name")}
          {header("stage", "Stage")}
          {header("owner", "Owner", RUSH_LIST_FOLD.owner)}
          {header("follow_up", "Follow-up", RUSH_LIST_FOLD.followUp)}
          <TableHead className={RUSH_LIST_FOLD.tags}>Tags</TableHead>
          {showRating
            ? header("rating", "Rating", RUSH_LIST_FOLD.rating)
            : null}
          {header("added", "Added")}
          <TableHead className="w-10">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((candidate) => {
          const entries: RowMenuEntry[] = [
            {
              type: "item",
              key: "open",
              label: "Open",
              onSelect: () => onOpen(candidate),
            },
            ...(canMove
              ? rushMoveEntries(candidate, movable, (to) =>
                  onMove(candidate, to),
                )
              : []),
          ];
          const selected = candidate.id === selectedId;
          return (
            <RowMenu
              key={candidate.id}
              entries={entries}
              label={`More for ${candidate.display_name}`}
            >
              {(menuButton) => (
                <TableRow
                  className="group"
                  data-state={selected ? "selected" : undefined}
                >
                  <TableCell className="max-w-56">
                    <button
                      type="button"
                      onClick={() => onOpen(candidate)}
                      aria-current={selected ? "true" : undefined}
                      className={cn(
                        "block max-w-full truncate rounded-sm text-left text-sm font-semibold text-foreground hover:underline",
                        FOCUS_RING,
                      )}
                    >
                      {candidate.display_name}
                    </button>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {rushStageLabel(stages, candidate)}
                      <RushBidBadge candidate={candidate} />
                    </span>
                  </TableCell>
                  <TableCell
                    className={cn(
                      "max-w-40 truncate text-sm",
                      RUSH_LIST_FOLD.owner,
                      candidate.owner_id
                        ? "text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {candidate.owner_id
                      ? (candidate.owner_name ?? "")
                      : "No owner"}
                  </TableCell>
                  <TableCell
                    className={cn("max-w-44", RUSH_LIST_FOLD.followUp)}
                  >
                    <span className="flex min-w-0 text-sm">
                      <RushFollowUpFact state={workOf(candidate)} />
                    </span>
                  </TableCell>
                  <TableCell className={RUSH_LIST_FOLD.tags}>
                    <RushTagChips
                      tagIds={candidate.tag_ids}
                      tags={tags}
                      max={2}
                    />
                  </TableCell>
                  {showRating ? (
                    <TableCell
                      className={cn(
                        "whitespace-nowrap text-sm text-muted-foreground",
                        RUSH_LIST_FOLD.rating,
                      )}
                    >
                      {rushRatingSummary(candidate)}
                    </TableCell>
                  ) : null}
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {formatDay(candidate.created_at)}
                  </TableCell>
                  <TableCell className="w-10">{menuButton}</TableCell>
                </TableRow>
              )}
            </RowMenu>
          );
        })}
      </TableBody>
    </Table>
  );
}

/**
 * The columns a narrow page leaves out, last-read first, on the page's own
 * width (`rush-page.tsx`'s `@container`): beside chat the list is often
 * under 600px, and a table that scrolls sideways hides the row's ⋯ off the
 * edge (Paul, 2026-11-24). Name, Stage, Added (the order the list opens in,
 * so its arrow never goes) and the ⋯ always show; the panel a row opens holds
 * every fact a folded column drops.
 */
const RUSH_LIST_FOLD = {
  tags: "@max-[48rem]:hidden",
  rating: "@max-[42rem]:hidden",
  owner: "@max-[36rem]:hidden",
  followUp: "@max-[32rem]:hidden",
} as const;

function SortHeader({
  label,
  sort,
  onSort,
  className,
}: {
  label: string;
  sort: "asc" | "desc" | null;
  onSort: () => void;
  className?: string;
}) {
  const Arrow = sort === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead
      className={className}
      aria-sort={
        sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"
      }
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "inline-flex items-center gap-1 whitespace-nowrap rounded-sm hover:text-foreground",
          FOCUS_RING,
        )}
      >
        {label}
        {sort ? <Arrow className="h-3 w-3" aria-hidden="true" /> : null}
      </button>
    </TableHead>
  );
}
