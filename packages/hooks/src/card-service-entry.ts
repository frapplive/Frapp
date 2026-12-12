import { can } from "@repo/validation";
import {
  canReadCardServiceEntry,
  readLiveServiceEntry,
  type LiveServiceEntry,
} from "./service-entry-card";
import { useServiceEntry } from "./use-service-entries";
import { useMyPermissions } from "./use-user";

/**
 * An hours card's entry as it is now, for its live review status, or `null`
 * while unread and for a viewer who may not read it
 * (`canReadCardServiceEntry`, today's cards' rule). The posted snapshot's
 * status is Pending forever, so a card never reads it from there. One read
 * for the new look's hours card on web and the phone (#7590).
 */
export function useCardServiceEntry(
  entryId: string,
  ownerId: string,
  viewerId: string | null,
): LiveServiceEntry | null {
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const read = useServiceEntry(
    canReadCardServiceEntry({
      isOwner: !!viewerId && viewerId === ownerId,
      canApprove: can("service:approve", permissions),
      canViewMembers: can("members:view", permissions),
      permissionsKnown: Array.isArray(permissions),
    })
      ? entryId
      : "",
  );
  return readLiveServiceEntry(read.data);
}
