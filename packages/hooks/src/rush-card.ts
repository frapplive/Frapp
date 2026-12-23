import { RUSH_BID_STATE_WORDS } from "./rush-pipeline";
import { RUSH_BID_STATES, can, type RushBidState } from "@repo/validation";

/**
 * The rules a chat rush card applies, shared by web's
 * (`apps/web/frapp/chat/rush-card.tsx`) and the phone's
 * (`apps/mobile/frapp/chat/rush-card.tsx`), as `./task-card` is for the task
 * card. Pure, so both renderers' specs can drive them.
 *
 * The card's message is a creation-time snapshot whose bid is `"none"`, so
 * the badge comes from the live candidate or not at all: drawing the snapshot
 * would call a candidate who joined "Open". The bid is marked on the
 * prospect's page, which the card opens.
 */

/** The candidate as `GET /v1/rush/candidates/{id}` returns it, as much as a card reads. */
export interface LiveRushCandidate {
  id: string;
  display_name: string;
  /**
   * The bid's full state (#5973), from `bid_state`; an API before it sent
   * only `bid_status`, read as `extended` or `none`.
   */
  bid_state: RushBidState;
}

/**
 * `useRushCandidate`'s data as a `LiveRushCandidate`, or `null` when there is
 * none (loading, a read the hook resolved to no candidate, or a shape without
 * an id or a name).
 */
export function readLiveRushCandidate(data: unknown): LiveRushCandidate | null {
  if (!data || typeof data !== "object") return null;
  const r = data as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.display_name !== "string") {
    return null;
  }
  return {
    id: r.id,
    display_name: r.display_name,
    bid_state: (RUSH_BID_STATES as readonly unknown[]).includes(r.bid_state)
      ? (r.bid_state as RushBidState)
      : r.bid_status === "extended"
        ? "extended"
        : "none",
  };
}

/**
 * Whether the card should read its candidate. The read needs `members:view`
 * and `rush:view` (#4070), so a viewer known not to hold both isn't asked
 * for: for them it is a guaranteed 403, and the card shows no badge. A 403
 * resolves to no candidate anyway (`useRushCandidate`). The read also answers
 * while Recruitment is off; only the writes are refused then.
 *
 * `permissions` is `useMyPermissions().data?.permissions`: `undefined` while
 * it loads or when that read failed. The card reads then, at the cost of one
 * 403 at most: waiting would leave a member's card without its badge for as
 * long as the permissions read kept failing.
 */
export function canReadCardRushCandidate(
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    !Array.isArray(permissions) ||
    (can("members:view", permissions) && can("rush:view", permissions))
  );
}

/** What a rush card's badge says: "Bid given", "Joined", "Said no" or "Open". */
export function rushCardBadgeLabel(live: LiveRushCandidate): string {
  return live.bid_state === "none"
    ? "Open"
    : RUSH_BID_STATE_WORDS[live.bid_state];
}
