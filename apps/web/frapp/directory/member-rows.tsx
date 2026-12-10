"use client";

import type { ReactNode } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  drawsRank,
  rankSpoken,
  tieWords,
  useMemberDisplayNames,
  type DirectoryRow,
} from "@repo/hooks";
import { lit } from "../chat/search-pane";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { SkeletonLine } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import type { GiveRoleMode } from "./give-role-mode";

/** A member's answer in the give-a-role mode: given in green, refused or broken in red. */
const OUTCOME_CLASSES = {
  given: "fr:text-ok",
  held: "fr:text-text-muted",
  refused: "fr:text-bad",
  failed: "fr:text-bad",
} as const;

/**
 * A group of member rows (R8Dir): a face, the name and one line. A member
 * still setting up wears the yellow waiting symbol, its word on hover. Under
 * a ranking the place leads, drawn once for a shared place, and the total
 * ends the row; the viewer's own row is marked. In the give-a-role mode each
 * row has its box, and the answer for that member once a role was given.
 */
export function MemberRows({
  rows,
  openId,
  onOpen,
  ranked = false,
  words = [],
  mode,
}: {
  rows: readonly DirectoryRow[];
  openId: string | null;
  onOpen: (userId: string) => void;
  ranked?: boolean;
  words?: readonly string[];
  mode?: GiveRoleMode;
}) {
  return (
    <Group aria-label={WORDS.title}>
      {rows.map((row, index) => (
        <MemberRow
          key={row.member.user_id}
          row={row}
          previousRank={rows[index - 1]?.rank ?? null}
          openId={openId}
          onOpen={onOpen}
          ranked={ranked}
          words={words}
          mode={mode}
        />
      ))}
    </Group>
  );
}

/**
 * One member's row, as `MemberRows` draws it. The order view (`order-view.tsx`)
 * draws its rows one at a time, each with its grip ahead of the number.
 */
export function MemberRow({
  row,
  previousRank,
  openId,
  onOpen,
  ranked = false,
  words = [],
  mode,
  grip,
}: {
  row: DirectoryRow;
  /** The row above's place, so a shared place is drawn once. */
  previousRank: number | null;
  openId: string | null;
  onOpen: (userId: string) => void;
  ranked?: boolean;
  words?: readonly string[];
  mode?: GiveRoleMode;
  /** The order view's six-dot grip, ahead of the number. */
  grip?: ReactNode;
}) {
  const faces = useMemberDisplayNames();
  const userId = row.member.user_id;
  const draws = ranked && drawsRank(row.rank, previousRank);
  const spoken = ranked ? rankSpoken(row.rank, row.tied) : null;
  const tie = ranked && draws ? tieWords(row.tied) : null;
  const result = mode?.resultOf(row.member.id) ?? null;
  const face = (
    <Face
      name={row.name}
      src={faces.avatarFor(userId)}
      tint={faces.avatarTintFor(userId)}
    />
  );
  return (
    <Row
      current={openId === userId || (ranked && row.own)}
      lead={
        mode ? (
          // R8Bulk keeps the face beside the box, so a name is still
          // found by its face while choosing.
          <span className="fr:flex fr:items-center fr:gap-3">
            {mode.checkbox(row)}
            {face}
          </span>
        ) : ranked || grip ? (
          <span className="fr:flex fr:items-center fr:gap-3">
            {grip}
            {ranked ? (
              <span
                aria-hidden="true"
                className="fr:min-w-control-small fr:text-right fr:text-meta fr:text-text-muted fr:tabular-nums"
              >
                {draws ? row.rank : ""}
              </span>
            ) : null}
            {face}
          </span>
        ) : (
          face
        )
      }
      title={
        <>
          {words.length > 0 ? lit(row.name, words, true) : row.name}
          {spoken ? <span className="fr:sr-only">, {spoken}</span> : null}
        </>
      }
      meta={
        result ? (
          <span className={OUTCOME_CLASSES[result.outcome]}>{result.line}</span>
        ) : row.lineReady ? (
          (row.line ?? undefined)
        ) : (
          <SkeletonLine size="meta" width="short" />
        )
      }
      trailing={
        row.pending ? (
          <StatusSymbol status="waiting" word={WORDS.pending} />
        ) : ranked && row.figure ? (
          <span className="fr:text-meta fr:text-text-muted fr:tabular-nums">
            {tie ? `${tie} · ` : ""}
            {row.figure}
          </span>
        ) : undefined
      }
      onOpen={mode ? () => mode.toggle(row) : () => onOpen(userId)}
    />
  );
}
