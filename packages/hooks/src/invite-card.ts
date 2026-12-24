import { codeOf, serverMessageOf, type components } from "@repo/api-sdk";
import { POSSIBLE_EXISTING_MEMBER_CODE } from "@repo/validation";

/**
 * What an invite's card says, the same on web and the phone (#5625). The flow
 * it opens is `./use-invite-flow`.
 */

/** `POST /v1/invites/details`: the card's facts and whether the link works. */
export type InviteDetails = components["schemas"]["InviteDetailsResponseDto"];

/** Who saved the visitor a seat: never a full name before sign-in. */
export type InviteSharer = components["schemas"]["InviteSharerDto"];

/** "Marcus H.": the most of a name the card shows before sign-in. */
export function inviteSharerName(sharer: InviteSharer | null): string | null {
  const first = sharer?.first_name?.trim();
  if (!first) return null;
  const initial = sharer?.last_initial?.trim();
  return initial ? `${first} ${initial}.` : first;
}

/**
 * A written-out date with its weekday, "Friday, November 14": a chapter
 * link's "Works until" (`chapterLinkExpiryLabel`).
 */
export function inviteLongDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/**
 * The line under "Already a member?", naming who is already in ("Kamryn
 * Gavin is already a member of Sigma Chi."), when a join was refused for that
 * reason; otherwise null, and the refusal is an ordinary one.
 */
export function possibleExistingMemberLine(error: unknown): string | null {
  if (codeOf(error) !== POSSIBLE_EXISTING_MEMBER_CODE) return null;
  return (
    serverMessageOf(error) ??
    "Someone with your name is already a member of this chapter."
  );
}
