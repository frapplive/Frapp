/**
 * Providers connected from the console (#7072): Sentry and PostHog.
 *
 * The owner pastes a key on Health (http/connect-http.ts). The console makes
 * one real read call with it, and keeps it only when that call passes. A
 * wrong key is refused with the provider's answer, and nothing is stored.
 *
 * A kept key is sealed like a start token (seal.ts), with a key made from the
 * GitHub App's private key, which the database never holds, and bound to its
 * provider, so a sealed value moved to the other row does not open. Only the
 * console's own process reads it back (`read`): no page shows it, no agent
 * tool returns it, the audit row holds its last four characters, and it is
 * sent to its provider's host alone, never following a redirect.
 *
 * Env vars and Secret Manager (secrets.ts `loadSentrySecrets`) stay the
 * fallback: a key connected here is read first (main.ts `keepSentry`).
 */

import type { Actor } from "./audit.js";
import type { Db } from "./db.js";
import { deriveKey, seal, unseal } from "./seal.js";
import { SENTRY_ORG, SENTRY_PROJECTS, type SentrySecrets } from "./sentry.js";

export const PROVIDERS = ["sentry", "posthog"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const isProvider = (value: string): value is Provider => (PROVIDERS as readonly string[]).includes(value);

/** PostHog's two cloud regions: a key is only ever sent to one of these. */
export const POSTHOG_HOSTS = ["us.posthog.com", "eu.posthog.com"] as const;
export type PosthogHost = (typeof POSTHOG_HOSTS)[number];
export const isPosthogHost = (value: string): value is PosthogHost => (POSTHOG_HOSTS as readonly string[]).includes(value);

/** A Sentry token: an organization token, a user token, or an internal integration's 64 hex characters. */
const SENTRY_TOKEN = /^(?:sntry[su]_[A-Za-z0-9+/=_-]{20,400}|[0-9a-f]{64})$/;
/** A Sentry internal integration's client secret. */
const SENTRY_SECRET = /^[0-9a-f]{64}$/;
/** A PostHog personal API key. */
const POSTHOG_KEY = /^phx_[A-Za-z0-9]{20,200}$/;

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

/** How a test call went: what it found, or the provider's answer in a few words. Never the key. */
export type Tested = { ok: true; found: string } | { ok: false; reason: string };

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
  /** False when the key can no longer be opened (the App's key changed, or the console holds none now). */
  readable: boolean;
}

/** A refusal said to the person: a key of the wrong shape, or no key to seal with. */
export class NotConnected extends Error {}

export const NO_SEAL_KEY = "A key can't be kept until the console is connected to GitHub.";
export const PROVIDER_NAME: Record<Provider, string> = { sentry: "Sentry", posthog: "PostHog" };

/** The shape checks, said in words a person can act on. */
export function checkInput(provider: Provider, input: ConnectionInput): ConnectionInput {
  const key = input.key.trim();
  const extra = input.extra?.trim() || null;
  if (provider === "sentry") {
    if (!SENTRY_TOKEN.test(key)) throw new NotConnected("That is not a Sentry token. An internal integration's token is 64 letters and digits; an auth token begins sntrys_ or sntryu_.");
    if (extra !== null && !SENTRY_SECRET.test(extra)) throw new NotConnected("That is not a Sentry client secret. It is 64 letters and digits, under the integration's Credentials.");
    return { key, extra, host: null };
  }
  if (!POSTHOG_KEY.test(key)) throw new NotConnected("That is not a PostHog personal API key. It begins phx_.");
  if (!input.host || !isPosthogHost(input.host)) throw new NotConnected("Pick the region your PostHog project is in.");
  return { key, extra: null, host: input.host };
}

/** A provider's status code in words. */
function refusedWords(provider: Provider, status: number): string {
  const name = PROVIDER_NAME[provider];
  if (status === 401) return `${name} did not take the key (HTTP 401). Check it was copied whole.`;
  if (status === 403) return `${name} refused the key (HTTP 403). It is missing a permission listed in step 1.`;
  if (status === 429) return `${name} is limiting calls right now (HTTP 429). Try again in a minute.`;
  return `${name} answered HTTP ${status}.`;
}

/** One real read call with the key. Only the provider's own host is called, and a redirect is refused. */
export async function testCall(provider: Provider, input: ConnectionInput, fetchImpl: typeof fetch): Promise<Tested> {
  const url = provider === "sentry" ? `https://sentry.io/api/0/organizations/${SENTRY_ORG}/projects/` : `https://${input.host}/api/projects/`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      redirect: "error",
      headers: { Authorization: `Bearer ${input.key}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, reason: `${PROVIDER_NAME[provider]} did not answer within 10 seconds, or tried to send the key elsewhere.` };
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
    return { ok: true, found: `Sees ${Object.keys(SENTRY_PROJECTS).join(", ")}` };
  }
  const results = (body as { results?: unknown } | null)?.results;
  const names = Array.isArray(results) ? results.map((project) => (project as { name?: unknown }).name).filter((name): name is string => typeof name === "string") : [];
  if (!names.length) return { ok: false, reason: "PostHog took the key, but it can't see any project. Give it project:read." };
  return { ok: true, found: `Sees ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`.slice(0, 200) };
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
    (await db.query<Row>(`select provider, key_sealed, extra_sealed, host, hint, set_by_login, set_at, tested_at from console.connections${provider ? " where provider = $1" : ""}`, provider ? [provider] : [])).rows;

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
        found.set(row.provider, {
          provider: row.provider,
          hint: row.hint,
          host: row.host,
          setBy: row.set_by_login,
          setAt: new Date(row.set_at),
          testedAt: new Date(row.tested_at),
          extra: row.extra_sealed !== null,
          readable: opened(row) !== null,
        });
      }
      return found;
    },
    read,
    async connect(who, provider, pasted) {
      const sealing = key();
      if (!sealing) throw new NotConnected(NO_SEAL_KEY);
      const input = checkInput(provider, pasted);
      const tested = await testCall(provider, input, fetchImpl);
      if (!tested.ok) return tested;
      const at = now();
      await db.query(
        "insert into console.connections (provider, key_sealed, extra_sealed, host, hint, set_by_login, set_at, tested_at) values ($1, $2, $3, $4, $5, $6, $7, $7) " +
          "on conflict (provider) do update set key_sealed = excluded.key_sealed, extra_sealed = excluded.extra_sealed, host = excluded.host, hint = excluded.hint, set_by_login = excluded.set_by_login, set_at = excluded.set_at, tested_at = excluded.tested_at",
        [provider, seal(sealing, boundTo(provider), input.key), input.extra ? seal(sealing, extraBound(provider), input.extra) : null, input.host, input.key.slice(-4), who.login, at],
      );
      return tested;
    },
    async retest(provider) {
      const stored = await read(provider);
      if (!stored) return { ok: false, reason: `The stored ${PROVIDER_NAME[provider]} key can no longer be read. Store it again.` };
      const tested = await testCall(provider, stored, fetchImpl);
      if (tested.ok) await db.query("update console.connections set tested_at = $2 where provider = $1", [provider, now()]);
      return tested;
    },
    async remove(provider) {
      return (await db.query("delete from console.connections where provider = $1 returning 1", [provider])).rows.length > 0;
    },
  };
}

/**
 * What the Sentry reader runs on (main.ts `keepSentry`): the key connected on
 * Health first, then Infisical's (env or Secret Manager), and which it was.
 * Infisical is not asked while a key is kept here.
 */
export async function sentrySecretsFrom(
  connections: Pick<Connections, "read">,
  fallback: () => Promise<SentrySecrets | null>,
): Promise<{ found: SentrySecrets | null; source: "console" | "infisical" | null }> {
  const kept = await connections.read("sentry");
  if (kept) return { found: { apiToken: kept.key, clientSecret: kept.extra }, source: "console" };
  const found = await fallback();
  return { found, source: found ? "infisical" : null };
}
