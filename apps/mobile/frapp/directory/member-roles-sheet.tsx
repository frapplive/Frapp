import type { Directory } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { MEMBER_ROLES_WORDS, useMemberRoles } from "@repo/hooks/member-roles";
import { Sheet } from "../ui/sheet";
import { toast, toastLine } from "../ui/toast";
import { RoleTicks, roleTicksFind } from "./role-ticks";

/**
 * A member's roles as one list that gives and takes (#7898 row 1), web's
 * Roles dialog (`apps/web/frapp/directory/member-roles.tsx`) as a sheet:
 * every role the viewer may set, ticked when the member holds it, each tick
 * saved at once (`useMemberRoles`), and a role they hold that the viewer
 * can't change drawn with a lock whose word says so (`RoleTicks`, which
 * also narrows past eight). Opened from a member's "...",
 * their "No base role yet" Add role, and a Directory row's long press.
 */
/** The phone's toasts: the title, then why. */
const SAY = {
  toast: (line: string) => toast({ line, track: "member-roles-sheet: line" }),
  failedLine: (title: string, error: unknown) =>
    toastLine(title, errorCopy(error)),
};

export function MemberRolesSheet({
  open,
  onClose,
  memberId,
  userId,
  name,
  dir,
  held,
}: {
  open: boolean;
  onClose: () => void;
  /** `members.id`, which the writes take. */
  memberId: string | null;
  /** `users.id`: the rank rules place them by it, and a take reads them again by it. */
  userId: string;
  /** Theirs, under the title. */
  name: string;
  dir: Pick<Directory, "roles" | "givableRolesFor" | "takeableRolesFor">;
  /** The role ids they hold, from the newest read the caller has. */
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
    <Sheet
      open={open}
      onClose={onClose}
      title={MEMBER_ROLES_WORDS.title}
      meta={name || undefined}
      height={roleTicksFind(list.rows.length) ? "tall" : "fit"}
    >
      <RoleTicks
        rows={list.rows.map((row) => ({
          id: row.id,
          name: row.name,
          held: row.held,
          locked: row.locked,
          disabled: list.pending.has(row.id),
        }))}
        onToggle={(row) => list.toggle(row.id)}
      />
    </Sheet>
  );
}
