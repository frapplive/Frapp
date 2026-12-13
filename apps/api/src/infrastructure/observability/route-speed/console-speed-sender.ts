import { randomUUID } from 'node:crypto';
import type { MinuteReport, RouteSpeedRecorder } from './route-speed-recorder';

/**
 * Sends the recorder's closed minutes to the console (#7512), once a minute.
 *
 * The console's `POST /ingest/api-speed` takes them with no shared secret:
 * each post carries an identity token for this service's own Google account
 * (`frapp-api-runtime@<project>`), which Cloud Run's metadata server mints for
 * the console's address, and the console checks Google's signature and the
 * account's address. So nothing new is stored in Infisical, and a token is
 * good for that one audience for an hour.
 *
 * A post that fails keeps its minutes for the next one, up to
 * `MOST_MINUTES_HELD`; past that the oldest are dropped. The console stores a
 * minute by instance, minute and route and replaces what it had, so a minute
 * sent twice (a post that landed but whose answer was lost) counts once.
 * Nothing here ever waits on a request or throws into one.
 */

export const CONSOLE_ORIGIN = 'https://console.frapp.live';
export const INGEST_PATH = '/ingest/api-speed';
/**
 * The most minutes kept for a console that can't be reached: half an hour
 * of a busy instance (a quiet one sends no report for an empty minute).
 * They live in memory, so an instance that stops while the console is down
 * loses them.
 */
export const MOST_MINUTES_HELD = 30;
/**
 * A post and its token fit inside the ten seconds Cloud Run gives a stopping
 * instance, so the last minutes still go.
 */
const POST_TIMEOUT_MS = 5_000;
const TOKEN_TIMEOUT_MS = 3_000;
const TOKEN_MARGIN_MS = 5 * 60_000;
const METADATA_IDENTITY =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity';

export interface SpeedReport {
  v: 1;
  env: 'staging' | 'production';
  /** This process, for the life of it. */
  instance: string;
  /** Cloud Run's revision, `K_REVISION`. */
  revision: string;
  minutes: MinuteReport[];
}

export type SendOutcome =
  { sent: number } | { failed: string; held: number; dropped: number };

/** An identity token for `audience` from the metadata server, kept until shortly before it expires. */
export class IdentityTokens {
  private cached: { token: string; until: number } | null = null;

  constructor(
    private readonly audience: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async get(): Promise<string> {
    if (this.cached && this.now() < this.cached.until) return this.cached.token;
    const url = `${METADATA_IDENTITY}?audience=${encodeURIComponent(this.audience)}&format=full`;
    const response = await this.fetchImpl(url, {
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(
        `metadata server answered ${response.status} for an identity token`,
      );
    }
    const token = (await response.text()).trim();
    const expires = expiryOf(token);
    // A token whose expiry can't be read is used once and never kept: a
    // kept dead token would fail every post until it was dropped.
    this.cached =
      expires === null ? null : { token, until: expires - TOKEN_MARGIN_MS };
    return token;
  }
}

/** A JWT's `exp`, in epoch ms, read without checking it (the console checks it). */
export function expiryOf(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const exp = (
      JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        exp?: unknown;
      }
    ).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    // caught-failure-exempt: a token whose payload doesn't parse is used once and not kept; the console refuses it if it is bad
    return null;
  }
}

export class ConsoleSpeedSender {
  readonly instance = randomUUID().slice(0, 8);
  private held: MinuteReport[] = [];
  private sending: Promise<SendOutcome> | null = null;

  constructor(
    private readonly recorder: RouteSpeedRecorder,
    private readonly options: {
      env: 'staging' | 'production';
      revision: string;
      origin?: string;
      tokens: { get(): Promise<string> };
      fetchImpl?: typeof fetch;
      now?: () => number;
    },
  ) {}

  /** How many minutes wait to be sent; for tests and the log. */
  get waiting(): number {
    return this.held.length;
  }

  /**
   * Sends every closed minute, and with `all` the open one too (the instance
   * is stopping). One post at a time: a call while one runs waits for it.
   */
  async flush(all = false): Promise<SendOutcome> {
    if (this.sending) await this.sending;
    this.sending = this.send(all);
    try {
      return await this.sending;
    } finally {
      this.sending = null;
    }
  }

  private async send(all: boolean): Promise<SendOutcome> {
    const now = (this.options.now ?? Date.now)();
    this.held.push(...this.recorder.take(now, all));
    let dropped = 0;
    if (this.held.length > MOST_MINUTES_HELD) {
      dropped = this.held.length - MOST_MINUTES_HELD;
      this.held = this.held.slice(dropped);
    }
    if (this.held.length === 0) return { sent: 0 };
    const minutes = this.held;
    const report: SpeedReport = {
      v: 1,
      env: this.options.env,
      instance: this.instance,
      revision: this.options.revision,
      minutes,
    };
    try {
      const token = await this.options.tokens.get();
      const response = await (this.options.fetchImpl ?? fetch)(
        `${this.options.origin ?? CONSOLE_ORIGIN}${INGEST_PATH}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(report),
          redirect: 'error',
          signal: AbortSignal.timeout(POST_TIMEOUT_MS),
        },
      );
      await response.body?.cancel().catch(() => undefined);
      if (!response.ok) {
        return {
          failed: `console answered ${response.status}`,
          held: this.held.length,
          dropped,
        };
      }
      // One post runs at a time and only a post takes minutes, so every
      // minute held was in this one.
      this.held = [];
      return { sent: minutes.length };
    } catch (error) {
      // caught-failure-exempt: the caller logs a failed send at most once per ten minutes; a request never sees it
      const reason =
        error instanceof Error
          ? error.name === 'TimeoutError'
            ? 'timed out'
            : error.message
          : 'failed';
      return { failed: reason, held: this.held.length, dropped };
    }
  }
}
