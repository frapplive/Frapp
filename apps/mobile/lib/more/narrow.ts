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

/** One copy, shared with the task rows (`@repo/hooks/narrow`). */
export { isRecord, records, str } from "@repo/hooks/narrow";
