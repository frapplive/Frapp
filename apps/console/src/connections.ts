/**
 * Providers connected from the console (#7072, #7401): Sentry, PostHog and Vercel.
 *
 * The owner pastes a key on Health (http/connect-http.ts). The console makes
 * one real read call with it, and keeps it only when that call passes. A
 * wrong key is refused with the provider's answer, and nothing is stored.
 *
 * A kept key is sealed like a start token (seal.ts), with a key made from the
 * GitHub App's private key, which the database never holds, and bound to its
 * provider, so a sealed value moved to the other row does not open. Only the
 * console's own process reads it back (`read`): no page shows it, no agent
 * tool returns it, and the audit row holds its last four characters. The
 * test call sends it to its provider's host alone and follows no redirect;
 * Sentry's reader (sentry.ts) then uses it as it uses Infisical's token.
 *
 * Env vars and Secret Manager (secrets.ts `loadSentrySecrets`,
 * `loadVercelToken`) stay the fallback: a key connected here is read first
 * (main.ts `keepSentry`, `keepSpeed`).
 */

import type { Actor } from "./audit.js";
import type { Db } from "./db.js";
import { andList } from "./gaps.js";
import { deriveKey, seal, unseal } from "./seal.js";
import { SENTRY_API, SENTRY_ORG, SENTRY_PROJECTS, type SentrySecrets } from "./sentry.js";
import { VERCEL_QUERY, vercelAnswer, vercelQueryBody } from "./speed.js";

export const PROVIDERS = ["sentry", "posthog", "vercel"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const isProvider = (value: string): value is Provider => (PROVIDERS as readonly string[]).includes(value);

/** PostHog's two cloud regions: a key is only ever sent to one of these. */
export const POSTHOG_HOSTS = ["us.posthog.com", "eu.posthog.com"] as const;
export type PosthogHost = (typeof POSTHOG_HOSTS)[number];
export const isPosthogHost = (value: string): value is PosthogHost => (POSTHOG_HOSTS as readonly string[]).includes(value);
/** What a PostHog personal API key needs to pass the test call, as the owner found by trying (#7166): two of them alone got a 403. Step 1 shows them, and a 403 names them. */
export const POSTHOG_SCOPES = ["organization:read", "user:read", "project:read", "query:read"] as const;

/** A Sentry token: an organization token, a user token, or an internal integration's 64 hex characters. */
const SENTRY_TOKEN = /^(?:sntry[su]_[A-Za-z0-9+/=_-]{20,400}|[0-9a-f]{64})$/;
/** A Sentry internal integration's client secret. */
const SENTRY_SECRET = /^[0-9a-f]{64}$/;
/** A PostHog personal API key. */
const POSTHOG_KEY = /^phx_[A-Za-z0-9]{20,200}$/;
/** A Vercel access token. Loose on purpose: its format is not published, so a real token is never refused on shape, and the test call is the real check. */
const VERCEL_TOKEN = /^[A-Za-z0-9_-]{20,200}$/;
/**
 * What a Vercel token is scoped to. Vercel's docs show a token scoped to one project (`vercel tokens create --project`),
 * but not that such a token may call the observability query, so step 1 asks for the team, as the by-hand guide did.
 * A 403 at the test names it too.
 */
export const VERCEL_SCOPE = "Team: Frapp";

/** The key made from the App's private key that provider keys are sealed with: its own, apart from start tokens'. */
export const connectionKey = (secret: string) => deriveKey(secret, "connection-key/v1");

const boundTo = (provider: Provider) => `connection\n${provider}`;
const extraBound = (provider: Provider) => `connection\n${provider}\nextra`;

/** What a person pastes: the key, Sentry's optional client secret, and PostHog's region. */
export interface ConnectionInput {
  key: string;
  extra: string | null;
  host: PosthogHost | null;
}

/** How a test call went: what it found (and, once kept, the key's last four characters), or the provider's answer in a few words. Never the key. */
export type Tested = { ok: true; found: string; hint?: string } | { ok: false; reason: string };

/** What a page shows of a stored connection. Never the key. */
export interface ConnectionStatus {
  provider: Provider;
  /** The key's last four characters. */
  hint: string;
  host: string | null;
  setBy: string;
  setAt: Date;
  testedAt: Date;
  /** Whether Sentry's client secret was given. */
  extra: boolean;
  /** False when the key can no longer be opened (the App's private key changed); null while the console holds no key to open it with yet. */
  readable: boolean | null;
}

/** A refusal said to the person: a key of the wrong shape, or no key to seal with. */
export class NotConnected extends Error {}

export const NO_SEAL_KEY = "A key can't be kept until the console is connected to GitHub.";
export const PROVIDER_NAME: Record<Provider, string> = { sentry: "Sentry", posthog: "PostHog", vercel: "Vercel" };

/** The shape checks, said in words a person can act on. */
export function checkInput(provider: Provider, input: ConnectionInput): ConnectionInput {
  const key = input.key.trim();
  const extra = input.extra?.trim() || null;
  if (provider === "sentry") {
    if (!SENTRY_TOKEN.test(key)) throw new NotConnected("That is not a Sentry token. An internal integration's token is 64 letters and digits; an auth token begins sntrys_ or sntryu_.");
    if (extra !== null && !SENTRY_SECRET.test(extra)) throw new NotConnected("That is not a Sentry client secret. It is 64 letters and digits, under the integration's Credentials.");
    return { key, extra, host: null };
  }
  if (provider === "vercel") {
    if (!VERCEL_TOKEN.test(key)) throw new NotConnected("That is not a Vercel token. Copy the whole token Vercel showed once it was made: letters, digits, _ and -, with no spaces.");
    return { key, extra: null, host: null };
  }
  if (!POSTHOG_KEY.test(key)) throw new NotConnected("That is not a PostHog personal API key. It begins phx_.");
  if (!input.host || !isPosthogHost(input.host)) throw new NotConnected("Pick the region your PostHog project is in.");
  return { key, extra: null, host: input.host };
}

/** A provider's status code in words. */
function refusedWords(provider: Provider, status: number): string {
  const name = PROVIDER_NAME[provider];
  if (status === 401) return `${name} did not take the key (HTTP 401). Check it was copied whole.`;
  if (status === 403 && provider === "posthog") return `PostHog refused the key. Give it ${andList(POSTHOG_SCOPES)}.`;
  if (status === 403 && provider === "vercel") return "Vercel refused the token (HTTP 403). Make it again with its scope set to the Frapp team.";
  if (status === 403) return `${name} refused the key (HTTP 403). It is missing a permission listed in step 1.`;
  if (status === 429) return `${name} is limiting calls right now (HTTP 429). Try again in a minute.`;
  return `${name} answered HTTP ${status}.`;
}

/** Where each provider's test call goes, and how: a list for Sentry and PostHog, one observability query for Vercel. */
function testRequest(provider: Provider, input: ConnectionInput, now: Date): { url: string; init: RequestInit } {
  const headers = { Authorization: `Bearer ${input.key}`, Accept: "application/json" };
  if (provider === "sentry") return { url: `${SENTRY_API}/organizations/${SENTRY_ORG}/projects/`, init: { headers } };
  if (provider === "posthog") return { url: `https://${input.host}/api/projects/`, init: { headers } };
  // The speed pass's first query (speed.ts `readVercel`), on production over the last hour: the same body, so a
  // token that passes it reads speed, and an answer it can't read is said here, not after the token is kept.
  const body = vercelQueryBody("vercel.function_invocation.count", "sum", ["route", "http_status"], "production", "1h", now);
  return { url: VERCEL_QUERY, init: { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body } };
}

/**
 * The status of one more read the agents' read tools make with a key (tools-reads.ts, #7762), or 0 for no answer.
 * Only the provider's own host is called, and a redirect is refused; what came back is dropped unread.
 */
async function probe(fetchImpl: typeof fetch, url: string, init: RequestInit, signal: AbortSignal): Promise<{ status: number; body: unknown }> {
  try {
    const response = await fetchImpl(url, { ...init, redirect: "error", signal });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return { status: response.status, body: null };
    }
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  } catch {
    return { status: 0, body: null };
  }
}

/** The most the read tools' extra reads add to a key's test: with the test's own 10 s, inside the page's 20 s press. */
const PROBES_MS = 8_000;

/** A read that failed, in a few words: what to give the key, or that the provider did not answer. */
const probeWords = (what: string, status: number, give: string) => (status === 0 ? `${what}: no answer` : status === 401 || status === 403 ? `can't ${what} (HTTP ${status}): give it ${give}` : `can't ${what} (HTTP ${status})`);

/**
 * What the agents' read tools need beyond the test's own call (#7762): Sentry's volume (`stats_v2`) and an issue's
 * latest event, and PostHog's query endpoint. Said after what the test found, and never a reason to refuse a key
 * that passed: a key that reads the new errors still does, and the owner reads here what to add for the rest.
 */
async function readsFound(provider: Provider, input: ConnectionInput, fetchImpl: typeof fetch, projectId: number | null): Promise<string> {
  const headers = { Authorization: `Bearer ${input.key}`, Accept: "application/json" };
  // One deadline for all of them, so the test (10 s, then these) answers inside the page's 20 s.
  const signal = AbortSignal.timeout(PROBES_MS);
  if (provider === "sentry") {
    const said: string[] = [];
    const [stats, issues] = await Promise.all([
      probe(fetchImpl, `${SENTRY_API}/organizations/${SENTRY_ORG}/stats_v2/?field=sum(quantity)&category=error&category=span&interval=1d&statsPeriod=2d`, { headers }, signal),
      probe(fetchImpl, `${SENTRY_API}/organizations/${SENTRY_ORG}/issues/?limit=1&statsPeriod=14d`, { headers }, signal),
    ]);
    if (stats.status !== 200) said.push(probeWords("read volume", stats.status, "Organization: Read"));
    const first = Array.isArray(issues.body) ? (issues.body[0] as { id?: unknown } | undefined)?.id : undefined;
    if (typeof first === "string" && /^[0-9]{1,20}$/.test(first)) {
      const event = await probe(fetchImpl, `${SENTRY_API}/organizations/${SENTRY_ORG}/issues/${first}/events/latest/`, { headers }, signal);
      if (event.status !== 200) said.push(probeWords("read events", event.status, "Issue & Event: Read"));
    } else if (issues.status !== 200) said.push(probeWords("read issues", issues.status, "Issue & Event: Read"));
    return said.length ? `; ${said.join("; ")}` : "; reads errors, events and volume";
  }
  if (provider === "posthog" && projectId !== null) {
    const query = await probe(fetchImpl, `https://${input.host}/api/projects/${projectId}/query/`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query: { kind: "HogQLQuery", query: "select count() from events where timestamp > now() - interval 1 day" } }),
    }, signal);
    return query.status === 200 ? "; runs queries" : `; ${probeWords("run queries", query.status, "query:read")}`;
  }
  return "";
}

/**
 * The key's test: one real read call with it, and once that passed, the reads the agents' read tools make (`readsFound`),
 * which only add to what it found. Only the provider's own host is called, and a redirect is refused.
 */
export async function testCall(provider: Provider, input: ConnectionInput, fetchImpl: typeof fetch, now = new Date()): Promise<Tested> {
  const { url, init } = testRequest(provider, input, now);
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    // The cause's code says which (a timeout, a refused redirect, a name or proxy failure), never anything of the key.
    const cause = error instanceof Error ? ((error.cause as { code?: unknown } | undefined)?.code ?? error.name) : null;
    const code = typeof cause === "string" && /^[A-Za-z_]{1,40}$/.test(cause) ? ` (${cause})` : "";
    return { ok: false, reason: `${PROVIDER_NAME[provider]} could not be reached${code}: no answer within 10 seconds, a redirect the console refused to follow, or a network failure.` };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return { ok: false, reason: refusedWords(provider, response.status) };
  }
  const body = (await response.json().catch(() => null)) as unknown;
  if (provider === "sentry") {
    const slugs = Array.isArray(body) ? body.map((project) => (project as { slug?: unknown }).slug).filter((slug): slug is string => typeof slug === "string") : [];
    const missing = Object.keys(SENTRY_PROJECTS).filter((slug) => !slugs.includes(slug));
    if (missing.length) return { ok: false, reason: `Sentry took the key, but it can't see ${missing.join(", ")}. Give it Project Read on the ${SENTRY_ORG} organization.` };
    return { ok: true, found: `Sees ${Object.keys(SENTRY_PROJECTS).join(", ")}${await readsFound(provider, input, fetchImpl, null)}`.slice(0, 300) };
  }
  if (provider === "vercel") {
    try {
      vercelAnswer(body);
    } catch {
      return { ok: false, reason: "Vercel took the token, but its answer had no rows. The console can't read web speed with it." };
    }
    return { ok: true, found: "Reads frapp-web" };
  }
  const results = (body as { results?: unknown } | null)?.results;
  const names = Array.isArray(results) ? results.map((project) => (project as { name?: unknown }).name).filter((name): name is string => typeof name === "string") : [];
  if (!names.length) return { ok: false, reason: "PostHog took the key, but it can't see any project. Give it project:read." };
  const firstId = Array.isArray(results) ? (results[0] as { id?: unknown } | undefined)?.id : undefined;
  const reads = await readsFound(provider, input, fetchImpl, typeof firstId === "number" ? firstId : null);
  return { ok: true, found: `Sees ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`.slice(0, 200) + reads };
}

export interface Connections {
  /** False while the console holds no key to seal with. */
  canStore(): boolean;
  /** What each connected provider shows, by provider. Never a key. */
  status(): Promise<Map<Provider, ConnectionStatus>>;
  /** The stored key, for the console's own process alone; null when none is stored or it can't be opened. */
  read(provider: Provider): Promise<ConnectionInput | null>;
  /** Tests the pasted key, and stores it only when the test passed. */
  connect(who: Actor, provider: Provider, input: ConnectionInput): Promise<Tested>;
  /** Tests the stored key again; a pass moves its tested time. */
  retest(provider: Provider): Promise<Tested>;
  remove(provider: Provider): Promise<boolean>;
}

interface Row {
  provider: Provider;
  key_sealed: Buffer | Uint8Array;
  extra_sealed: Buffer | Uint8Array | null;
  host: string | null;
  hint: string;
  set_by_login: string;
  set_at: Date | string;
  tested_at: Date | string;
}

export function createConnections({ db, key, fetchImpl = fetch, now = () => new Date() }: { db: Db; key: () => Buffer | null; fetchImpl?: typeof fetch; now?: () => Date }): Connections {
  const rows = async (provider?: Provider) =>
    (await db.query<Row>(`select provider, key_sealed, extra_sealed, host, hint, set_by_login, set_at, tested_at from console.provider_keys${provider ? " where provider = $1" : ""}`, provider ? [provider] : [])).rows;

  const opened = (row: Row): ConnectionInput | null => {
    const sealing = key();
    if (!sealing) return null;
    const provider = row.provider;
    const value = unseal(sealing, boundTo(provider), Buffer.from(row.key_sealed));
    if (value === null) return null;
    const extra = row.extra_sealed ? unseal(sealing, extraBound(provider), Buffer.from(row.extra_sealed)) : null;
    if (row.extra_sealed && extra === null) return null;
    return { key: value, extra, host: row.host !== null && isPosthogHost(row.host) ? row.host : null };
  };

  const read = async (provider: Provider) => {
    const [row] = await rows(provider);
    return row ? opened(row) : null;
  };

  return {
    canStore: () => key() !== null,
    async status() {
      const found = new Map<Provider, ConnectionStatus>();
      for (const row of await rows()) {
        const sealing = key();
        found.set(row.provider, {
          provider: row.provider,
          hint: row.hint,
          host: row.host,
          setBy: row.set_by_login,
          setAt: new Date(row.set_at),
          testedAt: new Date(row.tested_at),
          extra: row.extra_sealed !== null,
          readable: sealing ? opened(row) !== null : null,
        });
      }
      return found;
    },
    read,
    async connect(who, provider, pasted) {
      const sealing = key();
      if (!sealing) throw new NotConnected(NO_SEAL_KEY);
      const input = checkInput(provider, pasted);
      const tested = await testCall(provider, input, fetchImpl, now());
      if (!tested.ok) return tested;
      const at = now();
      await db.query(
        "insert into console.provider_keys (provider, key_sealed, extra_sealed, host, hint, set_by_login, set_at, tested_at) values ($1, $2, $3, $4, $5, $6, $7, $7) " +
          "on conflict (provider) do update set key_sealed = excluded.key_sealed, extra_sealed = excluded.extra_sealed, host = excluded.host, hint = excluded.hint, set_by_login = excluded.set_by_login, set_at = excluded.set_at, tested_at = excluded.tested_at",
        [provider, seal(sealing, boundTo(provider), input.key), input.extra ? seal(sealing, extraBound(provider), input.extra) : null, input.host, input.key.slice(-4), who.login, at],
      );
      return { ...tested, hint: input.key.slice(-4) };
    },
    async retest(provider) {
      const stored = await read(provider);
      if (!stored) return { ok: false, reason: `The stored ${PROVIDER_NAME[provider]} key can no longer be read. Store it again.` };
      const tested = await testCall(provider, stored, fetchImpl, now());
      if (tested.ok) await db.query("update console.provider_keys set tested_at = $2 where provider = $1", [provider, now()]);
      return tested;
    },
    async remove(provider) {
      return (await db.query("delete from console.provider_keys where provider = $1 returning 1", [provider])).rows.length > 0;
    },
  };
}

/** Where a reader got its key: kept on Health, Infisical's fallback, or nowhere. */
export type KeySource = "console" | "infisical" | null;
/** Where Sentry's reader got its token. */
export type SentrySource = KeySource;

/** What a reader does after a lookup: run on these values, keep what it has, or stop reading. */
export type KeyLookup<T> = { use: T; source: "console" | "infisical" } | { keep: true; blocked: string } | { stop: true; blocked: string | null };
export type SentryLookup = KeyLookup<SentrySecrets>;

/**
 * Infisical's value, when nothing is kept on Health. When reading Infisical fails, the reader keeps running only if
 * it was already running on Infisical's value; one running on a key that is no longer kept stops, so a Disconnect
 * is never undone by Secret Manager being down.
 */
async function fallbackLookup<T>(fallback: () => Promise<T | null>, previous: KeySource): Promise<KeyLookup<T>> {
  let found: T | null;
  try {
    found = await fallback();
  } catch (error) {
    // The reasons name a secret and what was wrong with it, never a value.
    const blocked = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    return previous === "infisical" ? { keep: true, blocked } : { stop: true, blocked };
  }
  return found ? { use: found, source: "infisical" } : { stop: true, blocked: null };
}

/**
 * What the Sentry reader runs on (main.ts `keepSentry`): the key kept on
 * Health first, then Infisical's (env or Secret Manager).
 *
 * - A kept key without a client secret takes Infisical's, when it can be
 *   read, so a webhook already set up keeps being accepted.
 * - With no kept key, Infisical's values (`fallbackLookup`).
 */
export async function sentryLookup(
  connections: Pick<Connections, "read">,
  fallback: () => Promise<SentrySecrets | null>,
  previous: SentrySource,
): Promise<SentryLookup> {
  const kept = await connections.read("sentry");
  if (kept) {
    const clientSecret = kept.extra ?? (await fallback().catch(() => null))?.clientSecret ?? null;
    return { use: { apiToken: kept.key, clientSecret }, source: "console" };
  }
  return fallbackLookup(fallback, previous);
}

/**
 * The token web speed is read with (main.ts `keepSpeed`): the one kept on Health first, then Infisical's
 * `VERCEL_READ_TOKEN` (`fallbackLookup`), so a token stored by hand keeps working.
 */
export async function vercelLookup(connections: Pick<Connections, "read">, fallback: () => Promise<string | null>, previous: KeySource): Promise<KeyLookup<string>> {
  const kept = await connections.read("vercel");
  if (kept) return { use: kept.key, source: "console" };
  return fallbackLookup(fallback, previous);
}
