/**
 * Field readers shared by the More-hub selectors.
 *
 * These readers were written when every endpoint this cluster reads —
 * `/v1/users/me`, `/v1/points/*`, `/v1/service-entries/*`, `/v1/documents/*`,
 * `/v1/notifications`, `/v1/alumni` — was declared in `openapi.json` without a
 * response schema, so `openapi-typescript` inferred its body as `never` and the
 * generated client handed back something no property access compiled against.
 * Some have schemas now (`/v1/service-entries` list, get and review since #3868;
 * the service leaderboard and points rate before it), so check
 * `packages/api-sdk/src/types.ts` before assuming a body is untyped (`/v1/events`
 * since #4867). `lib/events/select.ts` narrowed `/v1/events` at the boundary
 * before then; these are the
 * same readers, factored out rather than copied a sixth time.
 *
 * Narrowing rather than casting is not type hygiene. A row missing `id` routes
 * to a detail view that can never load, and a missing timestamp renders
 * "Invalid Date" to a member — so a row that cannot be drawn honestly is
 * dropped here instead of downstream.
 */

import { initialsFor as chatInitialsFor } from "../chat/display-name";

/** One copy, shared with the task rows (`@repo/hooks/narrow`). */
export { isRecord, num, records, str } from "@repo/hooks/narrow";

/**
 * Avatar initials, delegating to the chat helper rather than defining a second
 * rule.
 *
 * Both draw the same person's avatar in the same app, so a divergence is
 * visible: an earlier version of this module took the first and *last* words
 * and one letter for a single-word name, which rendered "Ada B. Lovelace" as
 * `AL` in the directory and `AB` in chat, and "Prince" as `P` against `PR`.
 * `lib/chat/display-name.ts` documents why its rule differs from web's; there is
 * no third rule to justify.
 *
 * The only thing added here is the `null` tolerance these selectors need:
 * `users.display_name` is `NOT NULL DEFAULT ''`, so absent and empty are the
 * same "no name set" case and both fall back rather than rendering a blank
 * circle.
 */
export function initialsFor(name: string | null): string {
  return chatInitialsFor(name ?? "");
}

/** `"· "`-joined, skipping absent parts so no separator ever dangles. */
export function metaLine(parts: (string | null | undefined)[]): string | null {
  const kept = parts.filter(
    (part): part is string => typeof part === "string" && part.length > 0,
  );
  return kept.length > 0 ? kept.join(" · ") : null;
}
