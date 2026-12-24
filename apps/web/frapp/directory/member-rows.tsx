"use client";

import type { ReactNode } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryRow,
} from "@repo/hooks";
import {
  directoryRowFacts,
  directoryRowMarks,
  type DirectoryColumn,
} from "@repo/hooks/directory-views";
import { emailReach } from "@repo/validation";
import { lit } from "../chat/search-pane";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { FOCUS_CLASS, REACH_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { IconButton } from "../ui/icon-button";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SkeletonLine, SkeletonWords } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import type { GiveRoleMode } from "./give-role-mode";

/** A member's answer in the give-a-role mode: given in green, refused or broken in red. */
const OUTCOME_CLASSES = {
  given: "fr:text-ok",
  held: "fr:text-text-muted",
  refused: "fr:text-bad",
  failed: "fr:text-bad",
} as const;

/**
 * How a plain list lays its rows out (Paul picked columns, 2026-12-17): on
 * a wide list, one line with the office, class and year in columns under
 * their headings; on a narrow one, two lines with the office at the end.
 */
export type MemberColumns = {
  wide: boolean;
  /** What follows the name: `directoryColumns`. */
  cells: readonly DirectoryColumn[];
  /** A row's Message, shown when it is pointed at: `null` where it can't be sent. */
  messageOf?: (row: DirectoryRow) => (() => void) | null;
};

const COLUMN_CLASSES: Readonly<Record<DirectoryColumn["key"], string>> = {
  office: "fr:w-office-column",
  class: "fr:w-class-column",
  graduates: "fr:w-year-column",
  graduated: "fr:w-year-column",
  city: "fr:w-city-column",
  company: "fr:w-company-column",
  email: "fr:w-email-column",
};

/**
 * A group of member rows (R8Dir): a face, the name and one line. A member
 * still setting up wears the yellow waiting symbol, its word on hover. Under
 * a ranking the place leads, drawn once for a shared place, and the total
 * ends the row; the viewer's own row is marked. In the give-a-role mode each
 * row has its box, and the answer for that member once a role was given.
 *
 * `menuOf` is a row's right-click menu (#7898 row 7, `useDirectoryRowMenu`):
 * a shortcut to what the member's page offers, so it has no "..." of its
 * own.
 */
export function MemberRows({
  rows,
  openId,
  onOpen,
  ranked = false,
  words = [],
  mode,
  menuOf,
  columns,
}: {
  rows: readonly DirectoryRow[];
  openId: string | null;
  onOpen: (userId: string) => void;
  ranked?: boolean;
  words?: readonly string[];
  mode?: GiveRoleMode;
  menuOf?: (row: DirectoryRow) => MenuEntry[];
  /** The list's layout; left out, each row's one line (a ranking, the give-a-role mode). */
  columns?: MemberColumns;
}) {
  const laid = columns && !ranked && !mode ? columns : undefined;
  const group = (
    <Group aria-label={WORDS.title}>
      {rows.map((row, index) => {
        const line = (
          <MemberRow
            key={row.member.user_id}
            row={row}
            previousRank={rows[index - 1]?.rank ?? null}
            openId={openId}
            onOpen={onOpen}
            ranked={ranked}
            words={words}
            mode={mode}
            columns={laid}
          />
        );
        const entries = menuOf && !mode ? menuOf(row) : [];
        if (entries.length === 0) return line;
        // The rule between rows moves to the wrapper the menu needs, so each
        // row still draws one line above it.
        return (
          <ContextMenu
            key={row.member.user_id}
            entries={entries}
            label={WORDS.memberActions(row.name)}
          >
            <div className="fr:border-t fr:border-line fr:first:border-t-0">
              {line}
            </div>
          </ContextMenu>
        );
      })}
    </Group>
  );
  // One shape with or without the headings: they arrive once the list has
  // been measured, and rows drawn anew under them would leave a member's card
  // hanging from a row that is gone.
  return (
    <div className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
      {laid?.wide ? <ColumnHeadings cells={laid.cells} /> : null}
      {group}
    </div>
  );
}

/**
 * The wide list's headings, on the rows' own grid: the same inset, the
 * face's width and gap, and each column's width, with a border's width of
 * room on each side for the group's edge, so each heading sits over its
 * column from the first row to the last. Hidden from a screen reader,
 * which hears each row's cells in order.
 */
function ColumnHeadings({ cells }: { cells: MemberColumns["cells"] }) {
  return (
    <div
      aria-hidden="true"
      data-testid="directory-columns"
      className="fr:flex fr:items-center fr:gap-3.5 fr:border-x fr:border-transparent fr:px-control-inset fr:text-meta fr:text-text-muted"
    >
      <span className="fr:w-face fr:shrink-0" />
      <span className="fr:min-w-0 fr:flex-1 fr:truncate">
        {WORDS.columnName}
      </span>
      <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-2">
        {cells.map(({ key, label }) => (
          <span key={key} className={cn(COLUMN_CLASSES[key], "fr:truncate")}>
            {label}
          </span>
        ))}
        <span className="fr:w-control-small" />
      </span>
    </div>
  );
}

/**
 * The row's last place, always kept so nothing moves (12-17): an officer's
 * yellow mark on a member still missing a base role, else the waiting
 * symbol of a member still setting up; and the row's Message, which shows
 * in its place while the row is pointed at or the button has the focus.
 */
function RowEnd({
  row,
  onMessage,
}: {
  row: DirectoryRow;
  onMessage: (() => void) | null;
}) {
  const mark = row.missingBase ? (
    <StatusSymbol status="waiting" word={WORDS.needsBaseRole} />
  ) : row.pending ? (
    <StatusSymbol status="waiting" word={WORDS.pending} />
  ) : null;
  return (
    <span
      className={cn(
        "fr:relative fr:grid fr:w-control-small fr:shrink-0 fr:place-items-center",
        // A phone's window gives the name the room: the member's card, one
        // press away, has Message too (#9000).
        !mark && "fr:max-rail:hidden",
      )}
    >
      {mark ? (
        <span
          className={
            onMessage
              ? "fr:transition-opacity fr:group-hover/member:opacity-hidden fr:group-has-[button[data-message]:focus-visible]/member:opacity-hidden"
              : undefined
          }
        >
          {mark}
        </span>
      ) : null}
      {onMessage ? (
        <IconButton
          label={WORDS.messageMember(row.name)}
          word={WORDS.message}
          size="small"
          data-message=""
          onClick={onMessage}
          className="fr:absolute fr:opacity-hidden fr:transition-opacity fr:group-hover/member:opacity-shown fr:focus-visible:opacity-shown"
        >
          <S.message aria-hidden="true" />
        </IconButton>
      ) : null}
    </span>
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
  columns,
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
  /** The plain list's layout (`MemberRows`' `columns`). */
  columns?: MemberColumns;
}) {
  const faces = useMemberDisplayNames();
  const { userId, draws, spoken, tie, result } = directoryRowMarks(
    row,
    previousRank,
    ranked,
    mode,
  );
  const face = (
    <Face
      name={row.name}
      src={faces.avatarFor(userId)}
      tint={faces.avatarTintFor(userId)}
    />
  );
  return (
    <Row
      member={userId}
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
      className={columns ? "fr:group/member" : undefined}
      meta={
        result ? (
          <span className={OUTCOME_CLASSES[result.outcome]}>{result.line}</span>
        ) : columns?.wide ? undefined : !row.lineReady ? (
          <SkeletonWords size="meta" width="short" />
        ) : columns ? (
          (directoryRowFacts(row) ?? undefined)
        ) : (
          (row.line ?? undefined)
        )
      }
      trailing={
        columns ? (
          <ColumnCells row={row} columns={columns} />
        ) : row.pending ? (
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

/** One column's words for a row; nothing where it isn't known. */
function ColumnCell({
  row,
  column,
}: {
  row: DirectoryRow;
  column: DirectoryColumn["key"];
}): ReactNode {
  const { office, className, year } = row.columns;
  const { member } = row;
  switch (column) {
    case "office":
      return row.lineReady ? (
        office
      ) : (
        <SkeletonLine size="meta" width="short" />
      );
    case "class":
      return className;
    case "graduates":
    case "graduated":
      return year;
    case "city":
      return member.current_city;
    case "company":
      return member.current_company;
    case "email": {
      const reach = emailReach(member.email);
      return reach === "hidden" ? (
        <span className="fr:flex fr:items-center fr:gap-1.5">
          <S.lock aria-hidden="true" className="fr:size-icon-small" />
          {WORDS.hiddenByApple}
        </span>
      ) : reach === "ok" ? (
        member.email
      ) : null;
    }
  }
}

/** The lock on a row with no Email column whose address Apple hides. */
function EmailLock() {
  return (
    <HoverWord word={WORDS.hiddenByApple}>
      <button
        type="button"
        aria-label={WORDS.hiddenByApple}
        className={cn(
          "fr:grid fr:size-status-button fr:shrink-0 fr:cursor-default fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-faint",
          FOCUS_CLASS,
          REACH_CLASS,
        )}
      >
        <S.lock aria-hidden="true" className="fr:size-icon-small" />
      </button>
    </HoverWord>
  );
}

/**
 * A row's end in a laid-out list: on a wide list its columns
 * under their headings; on a narrow one the office alone, at the end of the
 * name's line. Then the row's last place (`RowEnd`).
 */
function ColumnCells({
  row,
  columns,
}: {
  row: DirectoryRow;
  columns: MemberColumns;
}) {
  const onMessage = columns.messageOf?.(row) ?? null;
  const office = row.lineReady ? row.columns.office : null;
  if (!columns.wide) {
    return (
      <>
        {office ? (
          <span className="fr:max-w-office-column fr:truncate fr:text-meta fr:text-text-muted">
            {office}
          </span>
        ) : null}
        {row.emailLocked ? <EmailLock /> : null}
        <RowEnd row={row} onMessage={onMessage} />
      </>
    );
  }
  return (
    <>
      {columns.cells.map(({ key }) => (
        <span
          key={key}
          className={cn(
            COLUMN_CLASSES[key],
            "fr:truncate fr:text-meta fr:tabular-nums",
            key === "office" ? "fr:text-text" : "fr:text-text-muted",
          )}
        >
          <ColumnCell row={row} column={key} />
        </span>
      ))}
      <RowEnd row={row} onMessage={onMessage} />
    </>
  );
}
