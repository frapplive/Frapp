"use client";

import { useState } from "react";
import type { Directory } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import { MEMBER_ROLES_WORDS, useMemberRoles } from "@repo/hooks/member-roles";
import { nothingMatchesLine } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "../ui/checkbox";
import { Dialog } from "../ui/dialog";
import { SearchField } from "../ui/field";
import { AboutMark } from "@repo/ui/web/word-mark";
import { PICKER_SEARCH_PAST } from "../ui/picker";
import { tellAs } from "../ui/toast";

/** Web's toasts: the title, then why. */
const SAY = {
  toast: tellAs("member-roles: line"),
  failedLine: (title: string, error: unknown) =>
    `${title}. ${errorCopy(error)}`,
};

/** One row of a list of roles that are each held or not. */
export type RoleToggleRow = {
  id: string;
  name: string;
  held: boolean;
  /** Can't be changed here: a lock with `lockedWord` stands in for the box. */
  locked?: boolean;
};

/**
 * A list of roles, each ticked while it is held, that gives and takes with
 * one press per row (#7898 rows 1 and 2), as Discord's member roles and
 * Slack's user groups are set: a member's Roles, and your own Pick your
 * roles. A row being saved dims in place; a locked row shows a lock whose
 * word says why. Past eight roles a find field narrows the rows.
 */
export function RoleToggleList({
  rows,
  pending,
  onToggle,
  label,
  lockedWord,
}: {
  rows: readonly RoleToggleRow[];
  pending: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** What the list is, for a screen reader: "Roles". */
  label: string;
  lockedWord?: string;
}) {
  const [query, setQuery] = useState("");
  const searchable = rows.length > PICKER_SEARCH_PAST;
  const shown = searchable
    ? rows.filter((row) => optionMatchesSearch({ label: row.name }, query))
    : rows;
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {searchable ? (
        <SearchField
          size="base"
          value={query}
          onChange={setQuery}
          placeholder={MEMBER_ROLES_WORDS.find}
          label={MEMBER_ROLES_WORDS.find}
        />
      ) : null}
      {shown.length === 0 ? (
        <p className="fr:m-0 fr:py-2 fr:text-label fr:text-text-muted">
          {nothingMatchesLine(query)}
        </p>
      ) : (
        // Eight rows are exactly the list's height, which would end a longer
        // list on a whole row with nothing to say there is more. The gap
        // leaves the last one cut.
        <ul
          aria-label={label}
          className="fr:m-0 fr:flex fr:max-h-picker-list fr:list-none fr:flex-col fr:gap-0.5 fr:overflow-y-auto fr:p-0"
        >
          {shown.map((row) => (
            <li
              key={row.id}
              className="fr:flex fr:min-h-menu-row fr:items-center fr:py-1"
            >
              {row.locked ? (
                <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
                  <span className="fr:-mx-1 fr:flex">
                    <AboutMark
                      mark="lock"
                      word={lockedWord ?? MEMBER_ROLES_WORDS.lockedWord}
                    />
                  </span>
                  <span className="fr:truncate fr:text-body fr:text-text">
                    {row.name}
                  </span>
                </span>
              ) : (
                <Checkbox
                  track="member-roles: row name"
                  checked={row.held}
                  disabled={pending.has(row.id)}
                  onCheckedChange={() => onToggle(row.id)}
                  className="fr:min-w-0"
                >
                  {row.name}
                </Checkbox>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * A member's Roles (#7898 row 1): every role the viewer may give them,
 * ticked when held, and the ones they hold that the viewer can't change,
 * locked. Each press saves at once (`useMemberRoles`), so there is no Save:
 * Done closes. Opened from the member's "...", the "Add role" beside "No
 * base role yet", a Directory row's right-click, and your own Profile.
 */
export function MemberRolesDialog({
  open,
  onOpenChange,
  memberId,
  userId,
  name,
  dir,
  held,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `members.id`, which the writes take. */
  memberId: string;
  /** `users.id`: the rank rules place them by it, and a take reads them again by it. */
  userId: string;
  name: string;
  dir: Pick<Directory, "roles" | "givableRolesFor" | "takeableRolesFor">;
  /** The role ids they hold, from the newest read the caller has. */
  held: readonly string[];
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={MEMBER_ROLES_WORDS.title}
      line={name}
      actions={
        <Button
          label={MEMBER_ROLES_WORDS.done}
          size="small"
          onClick={() => onOpenChange(false)}
        />
      }
    >
      {open ? (
        <MemberRolesList
          memberId={memberId}
          userId={userId}
          dir={dir}
          held={held}
        />
      ) : null}
    </Dialog>
  );
}

function MemberRolesList({
  memberId,
  userId,
  dir,
  held,
}: {
  memberId: string;
  userId: string;
  dir: Pick<Directory, "roles" | "givableRolesFor" | "takeableRolesFor">;
  held: readonly string[];
}) {
  const standing = { userId, roleIds: held };
  const list = useMemberRoles({
    memberId,
    userId,
    roles: dir.roles,
    givable: dir.givableRolesFor(standing),
    takeable: dir.takeableRolesFor(standing),
    held,
    say: SAY,
  });
  return (
    <RoleToggleList
      rows={list.rows}
      pending={list.pending}
      onToggle={list.toggle}
      label={MEMBER_ROLES_WORDS.title}
    />
  );
}
