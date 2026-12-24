/**
 * The invite card's visit id (#5663): one random UUID per invite per browser,
 * kept so a sign-in that leaves for Apple or Google comes back as the same
 * visit and the join lands in the same funnel as the card view. A day old, or
 * another invite, starts a new visit. Analytics only: it names no one, and
 * losing it (storage off) just splits one visit in two.
 *
 * It keeps a short digest of the token, not the token: the token is a
 * credential, and this entry outlives the join and a sign-out.
 */
export const INVITE_VISIT_STORAGE_KEY = "frapp.invite-visit";
export const INVITE_VISIT_MS = 24 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Which invite a kept visit is for, without keeping the token: a 32-bit
 * FNV-1a digest, enough to tell this browser's last invite from the next and
 * nowhere near enough to rebuild a token from.
 */
function tokenDigest(token: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

/** A stored `at` that is a time no later than `now` and under `ms` old. */
function isFresh(at: unknown, now: number, ms: number): boolean {
  return typeof at === "number" && now - at >= 0 && now - at < ms;
}

export function inviteVisitId(
  token: string,
  now: number = Date.now(),
  mint: () => string = () => crypto.randomUUID(),
): string | null {
  try {
    const raw = window.localStorage.getItem(INVITE_VISIT_STORAGE_KEY);
    if (raw) {
      const kept = JSON.parse(raw) as {
        invite?: unknown;
        id?: unknown;
        at?: unknown;
      };
      if (
        kept.invite === tokenDigest(token) &&
        typeof kept.id === "string" &&
        UUID.test(kept.id) &&
        isFresh(kept.at, now, INVITE_VISIT_MS)
      ) {
        return kept.id;
      }
    }
  } catch {
    // Unreadable or storage off: a new visit.
  }
  let id: string;
  try {
    id = mint();
  } catch {
    // No secure context to mint in (plain http): nothing to record under.
    return null;
  }
  try {
    window.localStorage.setItem(
      INVITE_VISIT_STORAGE_KEY,
      JSON.stringify({ invite: tokenDigest(token), id, at: now }),
    );
  } catch {
    // Storage off: this page's steps still share the id.
  }
  return id;
}
