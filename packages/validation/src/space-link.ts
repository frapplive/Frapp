/**
 * An address in the web app that opens in one chapter or council, for a
 * person who is in several (#8757): an email about a council has to open that
 * council, not whichever space was open last, and a card in a member's Claude
 * the chapter it reads (#9371). Web's gate and the phone's `/in-space` read the
 * parameter, switch, and take it off the address.
 */
export const SPACE_LINK_PARAM = "space";

/** `path` on the web app at `origin`, opened in `spaceId`. */
export function spaceLink(
  origin: string,
  path: string,
  spaceId: string,
): string {
  const url = new URL(path, origin);
  url.searchParams.set(SPACE_LINK_PARAM, spaceId);
  return url.toString();
}
