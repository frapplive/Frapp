import { useCallback } from "react";
import { personPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";

/**
 * Opens a person from their name, wherever it is: a chat's names, faces and
 * `@` chips, a channel's members, who reacted, a Directory row. A member's
 * page is pushed over it, so Back comes back; yours is your Profile tab.
 */
export function useOpenMember(
  viewerId: string | null | undefined,
): (userId: string) => void {
  const nav = useShellNav();
  return useCallback(
    (userId) => nav(personPath(userId, viewerId)),
    [nav, viewerId],
  );
}
