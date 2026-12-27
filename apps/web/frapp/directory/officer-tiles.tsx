"use client";

import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryRow,
} from "@repo/hooks";
import { directoryRowNote } from "@repo/hooks/directory-views";
import { Person } from "@repo/ui/web/person";
import { firstNameOf } from "@repo/validation";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { ContextMenu, type MenuEntry } from "@repo/ui/web/menu";
import { pressAttributes } from "@repo/ui/web/press-name";
import { StatusGlyph } from "@repo/ui/web/status";

/**
 * Who leads the chapter, over the Directory's list, the phone's
 * `officer-strip.tsx`: a face, a first name and the office. A press opens
 * their card, and a right click their row's own menu. They take a second line
 * where the phone's are swiped along. The row stands out by what a tile holds
 * around its face, so the faces line up with the heading.
 */
export function OfficerTiles({
  rows,
  openId,
  onOpen,
  menuOf,
}: {
  rows: readonly DirectoryRow[];
  openId: string | null;
  onOpen: (userId: string) => void;
  menuOf: (row: DirectoryRow) => MenuEntry[];
}) {
  return (
    <div
      role="list"
      aria-label={WORDS.officers}
      className="fr:-ml-4 fr:flex fr:flex-wrap fr:gap-1"
    >
      {rows.map((row) => (
        <Officer
          key={row.member.user_id}
          row={row}
          current={openId === row.member.user_id}
          entries={menuOf(row)}
          onOpen={() => onOpen(row.member.user_id)}
        />
      ))}
    </div>
  );
}

function Officer({
  row,
  current,
  entries,
  onOpen,
}: {
  row: DirectoryRow;
  current: boolean;
  entries: MenuEntry[];
  onOpen: () => void;
}) {
  const { name, member, columns } = row;
  const note = directoryRowNote(row);
  const faces = useMemberDisplayNames();
  const tile = (
    <div
      role="listitem"
      data-member={member.user_id}
      aria-current={current || undefined}
    >
      <button
        type="button"
        {...pressAttributes("Officer in the Directory")}
        aria-label={[name, columns.office, note].filter(Boolean).join(", ")}
        onClick={onOpen}
        className={cn(
          "fr:cursor-pointer fr:rounded-tile fr:border-0 fr:p-2 fr:font-sans fr:transition-colors",
          current
            ? "fr:bg-held"
            : "fr:bg-transparent fr:hover:bg-fill-hover fr:active:bg-fill-active",
          FOCUS_CLASS,
        )}
      >
        <Person
          face={
            <Face
              size="strip"
              name={name}
              src={faces.avatarFor(member.user_id)}
              tint={faces.avatarTintFor(member.user_id)}
              badge={
                note ? <StatusGlyph status="waiting" size="badge" /> : undefined
              }
            />
          }
          name={firstNameOf(name) ?? name}
          line={columns.office ?? undefined}
        />
      </button>
    </div>
  );
  return entries.length > 0 ? (
    <ContextMenu entries={entries} label={WORDS.memberActions(name)}>
      {tile}
    </ContextMenu>
  ) : (
    tile
  );
}
