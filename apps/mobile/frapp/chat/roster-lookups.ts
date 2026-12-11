import { useCallback, useMemo, useState } from "react";
import {
  rosterMembership,
  type MemberLookup,
} from "@repo/chat-core/message-actions";
import { useMemberDisplayNames } from "@repo/hooks";

/**
 * What a conversation's message sheet asks of the roster (#7590): a
 * member's name, and whether the roster lists them (Block's question). A
 * Block the API refused as "not a member" is the one sure sign they left,
 * so `markDeparted` stops Block being offered for them, as today's does.
 * The channel and its thread each read it.
 */
export function useRosterLookups(): {
  nameFor: (userId: string) => string | null;
  isMember: MemberLookup;
  markDeparted: (userId: string) => void;
} {
  const names = useMemberDisplayNames();
  const [departed, setDeparted] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const markDeparted = useCallback(
    (userId: string) => setDeparted((held) => new Set(held).add(userId)),
    [],
  );
  const isMember = useMemo(
    () =>
      rosterMembership(
        {
          byId: names.byId,
          isPending: names.isPending,
          isError: names.isError,
        },
        departed,
      ),
    [names.byId, names.isPending, names.isError, departed],
  );
  return { nameFor: names.nameFor, isMember, markDeparted };
}
