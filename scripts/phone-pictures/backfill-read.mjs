/**
 * Chat's backfill read, the one read the phone picture check's replay server
 * answers without a recording (replay-server.mjs, #8446).
 *
 * The read asks for the messages after the newest one the app holds
 * (`GET /v1/channels/{id}/messages?since=`). Chat makes it when a channel's
 * Realtime join lands late or drops, and every few seconds while a channel
 * stays not live (packages/chat-core/src/realtime-manager.ts). Some runs of
 * the check make it and most don't, on the same app and recording, and the
 * recording walk doesn't, so re-recording can't add it.
 *
 * The replay server's Realtime never pushes a message, so none is newer than
 * the app's own: the true answer is an empty page. Why a run's Realtime
 * falters is not known; the server logs each socket and join to show it.
 */
export function isBackfillRead({ backend, method, url, signedIn }) {
  if (backend !== "api" || method !== "GET" || !signedIn) return false;
  const u = new URL(url, "http://replay");
  return /^\/v1\/channels\/[^/]+\/messages$/.test(u.pathname) && u.searchParams.has("since");
}
