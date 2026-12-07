/**
 * The console as a GitHub App, installed on this one repository.
 *
 * An App has no long-lived token. It proves who it is with a JWT signed by
 * its private key, good for ten minutes at most, and trades that for an
 * installation token good for an hour, which is what reads the repository.
 * Both are made here and kept in memory only; the private key and the
 * webhook secret come from Secret Manager (src/secrets.ts).
 *
 * The App reads the repository and writes to its issues, which is all the
 * console is allowed: what it may do is whatever its installation was
 * granted, and `allowed()` reads that from GitHub instead of assuming it.
 */

import { createHmac, createPrivateKey, createSign, timingSafeEqual, type KeyObject } from "node:crypto";
import { GITHUB_API, githubHeaders } from "./github-http.js";

/** GitHub refuses a JWT that lasts over ten minutes; a minute less leaves room for two clocks to disagree. */
const JWT_SECONDS = 9 * 60;
/** A token this close to its end is replaced before it is used. */
const RENEW_BEFORE_MS = 5 * 60_000;

const base64url = (value: Buffer | string) => Buffer.from(value).toString("base64url");

/**
 * The key as Node reads it. GitHub hands out a PEM file; a secret store can
 * turn its line breaks into the two characters `\n`, which are put back.
 */
export function readPrivateKey(pem: string): KeyObject {
  const text = pem.includes("\\n") && !pem.includes("\n") ? pem.replace(/\\n/g, "\n") : pem;
  try {
    return createPrivateKey(text);
  } catch {
    // Node's own message can quote the input.
    throw new Error("GITHUB_APP_PRIVATE_KEY is not a private key Node can read. Store the whole .pem file GitHub gave, first line to last.");
  }
}

/** The JWT that says "I am this App", signed RS256. `issuer` is the App's client ID (or its numeric id). */
export function appJwt(issuer: string, key: KeyObject, now: Date): string {
  const seconds = Math.floor(now.getTime() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  // Issued a minute ago, for a machine whose clock runs ahead of GitHub's.
  const payload = base64url(JSON.stringify({ iat: seconds - 60, exp: seconds + JWT_SECONDS, iss: issuer }));
  const signature = createSign("RSA-SHA256").update(`${header}.${payload}`).sign(key);
  return `${header}.${payload}.${base64url(signature)}`;
}

/**
 * True when `signature` (the `X-Hub-Signature-256` header) is GitHub's HMAC
 * of exactly these bytes under the webhook secret. Compared in constant time.
 */
export function signedByGithub(secret: string, body: Buffer, signature: string | undefined): boolean {
  if (!signature?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(signature.slice("sha256=".length), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface GithubAppSecrets {
  /** The App's client ID (`Iv23…`), which GitHub recommends as the JWT's issuer; its numeric App ID works too. */
  clientId: string;
  privateKey: string;
  webhookSecret: string;
}

interface GithubReply<T> {
  status: number;
  body: T;
  /** Requests left this hour, and when the hour ends, where GitHub said. */
  remaining: number | null;
  resetAt: Date | null;
}

/** What the installation was granted, by GitHub's own names: `{ issues: "write", pull_requests: "read" }`. */
export type Granted = Readonly<Record<string, string>>;

/** GitHub as the App's installation on one repository sees it. */
export interface GithubApp {
  /** A GET under the repository, for example `get("/issues?state=all")`. Throws on anything but 200. */
  get<T>(path: string): Promise<GithubReply<T>>;
  /**
   * A write under the repository: `send("POST", "/issues", { title })`.
   * Returns GitHub's answer. Throws `GithubRefused` on anything but a 2XX;
   * a 403 or 404 here is GitHub saying the installation may not do this.
   */
  send<T>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T>;
  /**
   * What the installation is allowed, asked of GitHub and kept ten minutes,
   * so a permission the owner approves shows without a restart. Null when
   * GitHub could not be asked and nothing is kept.
   */
  allowed(): Promise<Granted | null>;
  /**
   * The login GitHub shows on what the App writes, `frapp-console[bot]`, once
   * GitHub has described the installation; null before that.
   */
  login(): string | null;
}

/** How long an answer about what the installation may do is kept. */
const GRANTED_FRESH_MS = 10 * 60_000;

export class GithubRefused extends Error {
  constructor(
    readonly status: number,
    what: string,
    /** When GitHub's hourly allowance comes back, if that is why it refused. */
    readonly retryAt: Date | null = null,
    /** Plain words for a refusal whose cause is known, in place of the status and the address. */
    words?: string,
  ) {
    super(words ?? `GitHub answered HTTP ${status} for ${what}.`);
  }
}

/** GitHub says the item is gone from this repository: 404 or 410, deleted or moved to another one. */
export const isGone = (error: unknown): error is GithubRefused => error instanceof GithubRefused && (error.status === 404 || error.status === 410);

export function createGithubApp({
  secrets,
  repository,
  fetchImpl = fetch,
  now = () => new Date(),
}: {
  secrets: Pick<GithubAppSecrets, "clientId" | "privateKey">;
  /** `owner/name`. */
  repository: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}): GithubApp {
  const key = readPrivateKey(secrets.privateKey);
  let installation: Promise<number> | null = null;
  let token: { value: string; expiresAt: Date } | null = null;
  let renewing: Promise<string> | null = null;

  const asApp = async <T>(method: "GET" | "POST", path: string): Promise<T> => {
    const response = await fetchImpl(GITHUB_API + path, {
      method,
      headers: githubHeaders(`Bearer ${appJwt(secrets.clientId, key, now())}`),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new GithubRefused(response.status, `${method} ${path} as the App`);
    return (await response.json()) as T;
  };

  let granted: { value: Granted; at: number } | null = null;
  let slug: string | null = null;
  let asking: Promise<unknown> | null = null;
  const describe = async () => {
    const found = await asApp<{ id?: unknown; permissions?: unknown; app_slug?: unknown }>("GET", `/repos/${repository}/installation`).catch((error: unknown) => {
      // GitHub knows the App (it took the JWT) and has no installation of it here: the one failure a person fixes with a click, so it is said in words.
      if (error instanceof GithubRefused && error.status === 404) {
        throw new GithubRefused(404, `GET /repos/${repository}/installation as the App`, null, `The console's GitHub App is not installed on ${repository}. Install it there from the App's settings page, under Install App.`);
      }
      throw error;
    });
    if (typeof found.id !== "number") throw new Error("GitHub named no installation of the App on this repository.");
    const permissions = found.permissions && typeof found.permissions === "object" ? (found.permissions as Record<string, unknown>) : {};
    const value = Object.fromEntries(Object.entries(permissions).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
    granted = { value, at: now().getTime() };
    if (typeof found.app_slug === "string" && found.app_slug) slug = found.app_slug;
    return found.id;
  };

  /** Which installation is this repository's. Asked once; a failure is asked again. */
  const installationId = () => {
    installation ??= describe().catch((error: unknown) => {
      installation = null;
      throw error;
    });
    return installation;
  };

  const renew = async () => {
    const made = await asApp<{ token?: unknown; expires_at?: unknown }>("POST", `/app/installations/${await installationId()}/access_tokens`);
    if (typeof made.token !== "string" || typeof made.expires_at !== "string") throw new Error("GitHub returned no installation token.");
    token = { value: made.token, expiresAt: new Date(made.expires_at) };
    return made.token;
  };

  /** The installation token, replaced a few minutes before it ends. Two callers share one renewal. */
  const installationToken = () => {
    if (token && token.expiresAt.getTime() - now().getTime() > RENEW_BEFORE_MS) return Promise.resolve(token.value);
    renewing ??= renew().finally(() => {
      renewing = null;
    });
    return renewing;
  };

  /** One request under the repository with the installation's token. Throws `GithubRefused` unless GitHub answers 2XX. */
  const ask = async (method: string, path: string, body?: unknown) => {
    const what = `${method} /repos/${repository}${path.split("?")[0]}`;
    const response = await fetchImpl(`${GITHUB_API}/repos/${repository}${path}`, {
      method,
      headers: { ...githubHeaders(`Bearer ${await installationToken()}`), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20_000),
    });
    const left = response.headers.get("x-ratelimit-remaining");
    const reset = response.headers.get("x-ratelimit-reset");
    const remaining = left === null ? null : Number(left);
    const resetAt = reset === null ? null : new Date(Number(reset) * 1000);
    // A token GitHub no longer takes (revoked, or the App re-installed) is dropped, so the next call makes a new one.
    if (response.status === 401) {
      token = null;
      installation = null;
    }
    const spent = (response.status === 403 || response.status === 429) && remaining === 0;
    // A token may carry what the installation was allowed when it was made. A refusal that is not the hourly
    // allowance drops it, so a permission the owner has since approved is not held back until the token ends.
    if (response.status === 403 && !spent) token = null;
    if (!response.ok) {
      throw new GithubRefused(response.status, what, spent ? resetAt : null);
    }
    return { response, remaining, resetAt };
  };

  return {
    async get<T>(path: string) {
      const { response, remaining, resetAt } = await ask("GET", path);
      return { status: response.status, body: (await response.json()) as T, remaining, resetAt };
    },
    async send<T>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown) {
      const { response } = await ask(method, path, body);
      // A removal answers 204, with nothing to read.
      return (response.status === 204 ? null : await response.json()) as T;
    },
    async allowed() {
      if (granted && now().getTime() - granted.at < GRANTED_FRESH_MS) return granted.value;
      // The last answer stands while GitHub is asked again, or cannot be: a page never waits on this twice.
      // The first ask is also the one that finds the installation, so the token's own lookup does not repeat it.
      asking ??= (installation === null ? installationId() : describe())
        .catch(() => {})
        .finally(() => {
          asking = null;
        });
      if (!granted) await asking;
      return granted?.value ?? null;
    },
    login: () => (slug === null ? null : `${slug}[bot]`),
  };
}
