import type { Middleware } from "openapi-fetch";
import { INBOX_FIRST_PAGE_SIZE, TASK_LIST_PAGE_SIZE } from "@repo/validation";
import { mintRequestId, REQUEST_ID_HEADER } from "./request-id";
import type { components, paths } from "./types";

/** A section `GET /v1/bootstrap` can answer. */
export type BootstrapSection = keyof components["schemas"]["BootstrapDto"];

/**
 * The reads `GET /v1/bootstrap` answers, by the route each stands in for
 * (#4709). Only routes that take no path or query parameter are here, plus
 * the two {@link FIXED_QUERIES} names, at the one page the bootstrap reads.
 */
const SECTION_BY_PATH: Readonly<Record<string, BootstrapSection>> = {
  // Checked against the generated paths (the `satisfies` below), so a route
  // renamed in the API fails the build here instead of silently leaving the
  // batch.
  "/v1/users/me": "user",
  "/v1/users/me/permissions": "permissions",
  "/v1/users/me/legal-acceptance": "legal_acceptance",
  "/v1/users/me/whats-new": "whats_new",
  "/v1/users/me/new-frapp": "new_frapp_preview",
  "/v1/users/me/release-ring": "release_ring",
  "/v1/chapters": "chapters",
  "/v1/chapters/current": "current_chapter",
  "/v1/settings": "settings",
  "/v1/channels": "channels",
  "/v1/channels/unread": "channel_unread",
  "/v1/channels/categories/list": "channel_categories",
  "/v1/channels/notification-preferences": "channel_notification_preferences",
  "/v1/channels/mention-roles": "mention_roles",
  "/v1/chat-sidebar": "chat_sidebar",
  "/v1/chat/blocks": "chat_blocks",
  "/v1/chat-backgrounds/default": "chat_background_default",
  "/v1/gifs/availability": "gif_availability",
  "/v1/roles": "roles",
  "/v1/events": "events",
  "/v1/documents": "documents",
  "/v1/documents/any": "documents_any",
  "/v1/members/roster": "member_roster",
  "/v1/notifications": "notifications",
  "/v1/event-types": "event_types",
  "/v1/events/channel-meetings": "channel_meetings",
  "/v1/council-events": "council_events",
  "/v1/activity/now": "events_now",
  "/v1/activity/needs-you": "needs_you",
  "/v1/tasks": "my_open_tasks",
  "/v1/threads": "threads",
  "/v1/shared-conversations": "shared_conversations",
  "/v1/scheduled-messages": "scheduled_messages",
  "/v1/chat/timeout": "chat_timeout",
  "/v1/ai/consent": "ai_consent",
} satisfies Partial<Record<keyof paths, BootstrapSection>>;

/** The sections that answer a route at one exact query, and that query. */
const FIXED_QUERIES: Partial<
  Record<BootstrapSection, Readonly<Record<string, string>>>
> = {
  notifications: { limit: String(INBOX_FIRST_PAGE_SIZE) },
  my_open_tasks: { scope: "mine_open", limit: String(TASK_LIST_PAGE_SIZE) },
};

/**
 * Sections that read the same whatever chapter is active. A read for one of
 * these may go out before the client knows its chapter (web builds a client
 * per active chapter, and the first one exists before the persisted chapter
 * loads), so it joins whichever batch its session has open.
 */
const USER_SECTIONS: ReadonlySet<BootstrapSection> = new Set([
  "user",
  "legal_acceptance",
  "whats_new",
  "new_frapp_preview",
  "release_ring",
  "chapters",
  "settings",
  "ai_consent",
]);

/**
 * The section a read stands for, or null when the bootstrap can't answer it:
 * a write, a route it doesn't cover, or one with a query it doesn't read.
 */
export function bootstrapSectionFor(
  method: string,
  schemaPath: string,
  query: Record<string, unknown> | undefined,
): BootstrapSection | null {
  if (method !== "GET") return null;
  const section = SECTION_BY_PATH[schemaPath];
  if (!section) return null;
  const keys = Object.keys(query ?? {}).filter(
    (key) => query?.[key] !== undefined,
  );
  const fixed = FIXED_QUERIES[section] ?? {};
  return keys.length === Object.keys(fixed).length &&
    keys.every((key) => String(query?.[key]) === fixed[key])
    ? section
    : null;
}

/** How long a batch waits for more reads after its first. */
export const FIRST_SCREEN_BATCH_WINDOW_MS = 12;

/**
 * A batch needs this many different sections to be worth one bootstrap call;
 * a lone read goes out on its own route as before.
 */
const FIRST_SCREEN_BATCH_MIN_SECTIONS = 2;

interface Waiter {
  section: BootstrapSection;
  resolve: (response: Response | undefined) => void;
}

interface Batch {
  /** The session the batch reads for (its credentials and the API origin). */
  session: string;
  /** The read whose headers the bootstrap call carries. */
  request: Request;
  /** The `x-chapter-id` the batch reads for, or null while none has one. */
  chapter: string | null;
  waiters: Waiter[];
}

/**
 * The batches waiting to go out, by session (its credentials and the API's
 * origin). Module-wide, not per client: a client is rebuilt when the chapter
 * changes, and the reads one open fires can straddle two clients.
 */
const openBatches = new Map<string, Batch[]>();

/**
 * The first layer of an open (#5049, Paul 2026-11-26: "queried in layers"):
 * who the member is and what the shell draws around every page, the member,
 * their permissions, the chapter, their chapters and the roster, plus the
 * reads that gate or follow those (the terms gate, What's new, and the
 * settings the account menu's status rows read). A batch that holds some of these and some
 * page sections sends them as two bootstrap calls at once, so the shell's
 * answer never waits on the slowest page section (an inbox page, a big
 * events list, a stalled unread count). Each call runs the guard chain once,
 * so the split costs one more chain on an open that splits; a batch whose
 * shell or page side is a single section isn't split, because that section
 * would otherwise go to its own route, a chain of its own anyway, and lose
 * the companions the batch fetches.
 */
const SHELL_SECTIONS: ReadonlySet<BootstrapSection> = new Set([
  "user",
  "permissions",
  "legal_acceptance",
  "whats_new",
  "new_frapp_preview",
  "release_ring",
  "chapters",
  "current_chapter",
  "member_roster",
  "settings",
]);

/**
 * The last layer of an open: what the app asks for around the page, which
 * the page itself doesn't wait for (the marks on the sidebar, Needs you, what
 * the composer checks). Each was a request of its own, so an open sent eleven
 * more, each through the whole guard chain (#9459). They always go apart from
 * the shell's and the page's sections, so the slowest of them never holds
 * those back: a lone one goes to its own route instead of joining them.
 */
const AROUND_SECTIONS: ReadonlySet<BootstrapSection> = new Set([
  "event_types",
  "channel_meetings",
  "council_events",
  "events_now",
  "needs_you",
  "my_open_tasks",
  "threads",
  "shared_conversations",
  "scheduled_messages",
  "chat_timeout",
  "ai_consent",
]);

/**
 * Reads a screen makes only once an earlier one has answered: What's new
 * once the user is known, the nav's "not set up yet" check (whether any
 * document exists) once permissions are. Fetching them with the read they
 * wait on spares the open a second bootstrap call a few hundred
 * milliseconds later.
 *
 * The documents check is `documents_any`, not the whole `documents` list
 * (#7112): on a chapter with an imported Drive the list was thousands of
 * rows read on every open only to be counted.
 */
const COMPANIONS: Partial<Record<BootstrapSection, BootstrapSection[]>> = {
  user: ["whats_new"],
  permissions: ["documents_any"],
};

/**
 * How long a companion's answer waits for its read. Long enough for the
 * render that issues it, short enough that nothing a member did since can
 * have changed it in a way they'd see; a read after that goes out as usual.
 */
export const FIRST_SCREEN_COMPANION_TTL_MS = 3_000;

/**
 * How long a batch waits for the bootstrap before its reads go out on their
 * own routes instead: the same limit any single read gets
 * (`REQUEST_TIMEOUT_MS.read` in `client.ts`, not imported here because
 * `client.ts` imports this file).
 *
 * It was 5 s. A bootstrap that slow is almost always a database stall, not a
 * lost request, and the server keeps working on it after the client gives
 * up. Re-sending its dozen sections as their own requests then ran a dozen
 * more guard chains onto the jammed pool and made the stall longer for
 * everyone (staging, 2026-11-20: the Events page sat on its skeleton for
 * about 10 s). A bootstrap that answers within the limit now answers the
 * screen; one that stalls past it still falls back, as before.
 *
 * The cost: a bootstrap that never answers (a lost request, a half-open
 * socket) holds the first screen 15 s instead of 5 s before its reads go out,
 * and each of those then has its own 15 s, so the slowest path to an error is
 * about 30 s. Sentry saw 18 bootstraps reach the old 5 s cap in the week
 * before this change, across staging and production, during database stalls.
 */
export const FIRST_SCREEN_BATCH_TIMEOUT_MS = 15_000;

interface Stashed {
  value: unknown;
  expires: number;
}

/** Companion answers no read has taken yet, by session, chapter and section. */
const stash = new Map<string, Stashed>();

function stashKey(
  session: string,
  chapter: string | null,
  section: BootstrapSection,
): string {
  // A user section reads the same for every chapter.
  const scope = USER_SECTIONS.has(section) ? "" : (chapter ?? "");
  return `${session}|${scope}|${section}`;
}

/**
 * Companion answers on their way, by stash key, settled once their layer has
 * answered and stashed them. A split open sends companions with the page
 * layer, while the reads that want them fire once the shell layer answers
 * (the setup checklist's documents check waits on permissions): such a read
 * waits for its companion instead of sending a batch of its own (#5049).
 */
const inFlight = new Map<string, Promise<void>>();

/** Takes a fresh companion answer for this read, once. */
function takeStashed(key: string, now: number): unknown {
  const entry = stash.get(key);
  if (!entry) return undefined;
  stash.delete(key);
  return entry.expires > now ? entry.value : undefined;
}

/** Drops the answers no read took in time, so the stash can't grow. */
function sweepStash(now: number): void {
  for (const [key, entry] of stash) {
    if (entry.expires <= now) stash.delete(key);
  }
}

/**
 * A write that changes nothing a held answer says: the read stamp a channel
 * open sends itself, and the rows an app recorded. A stamp lands moments into
 * every app open, usually before What's new takes its companion answer, which
 * forgetting the session there sent back out as a bootstrap call of its own
 * (#7463), and rows can go at any moment. Any other write may change a held
 * answer, so it drops them. The channel open's held answers
 * (`channel-open-batch.ts`) keep through the same writes.
 */
export function isBookkeeping(method: string, schemaPath: string): boolean {
  return (
    method === "POST" &&
    (schemaPath === "/v1/channels/{id}/read" || schemaPath === "/v1/rows")
  );
}

/**
 * Drops a session's held answers when it writes (any write but
 * {@link isBookkeeping}): a write may change what a held answer says, and the
 * read its invalidation sends must reach the route.
 */
function forgetSession(session: string): void {
  for (const key of stash.keys()) {
    if (key.startsWith(`${session}|`)) stash.delete(key);
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(`${session}|`)) inFlight.delete(key);
  }
}

/**
 * The session a read belongs to: its credentials and the API's origin. Reads
 * share a batched answer only within one session (this batch and the
 * channel open's, `channel-open-batch.ts`).
 */
export function sessionOf(request: Request): string {
  return `${request.headers.get("authorization") ?? ""}|${
    new URL(request.url).origin
  }`;
}

/** A batched part as the 200 its own route would have answered. */
export function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/**
 * The open batch a read joins: one for its own chapter, or, for a user
 * section read that names no chapter, any open batch of its session. A
 * chapter read takes over a batch that holds only user sections and no
 * chapter yet, since those read the same either way. Null when it must start
 * its own.
 */
function batchFor(
  batches: Batch[],
  chapter: string | null,
  section: BootstrapSection,
): Batch | null {
  const same = batches.find((batch) => batch.chapter === chapter);
  if (same) return same;
  if (chapter === null) {
    return USER_SECTIONS.has(section) ? (batches[0] ?? null) : null;
  }
  const chapterless = batches.find(
    (batch) =>
      batch.chapter === null &&
      batch.waiters.every((waiter) => USER_SECTIONS.has(waiter.section)),
  );
  return chapterless ?? null;
}

/**
 * Answers the reads a screen fires together from one `GET /v1/bootstrap`
 * (#4709, #3728).
 *
 * An app open (and a resume, when TanStack refetches every stale query at
 * once) used to send each read on its own route, about 30 at once. Each runs
 * the API's whole guard chain, so one open queued hundreds of PostgREST and
 * GoTrue calls and stalled Supabase for seconds. This middleware holds a read
 * the bootstrap covers for {@link FIRST_SCREEN_BATCH_WINDOW_MS}; every covered
 * read that arrives in that window joins it, and the batch goes out as one
 * bootstrap call that `include`s the sections asked for (plus companions), or
 * as one per layer at once: the shell's sections, the page's
 * ({@link SHELL_SECTIONS}, #5049) and what sits around the page
 * ({@link AROUND_SECTIONS}). Each read
 * then gets its own section as an ordinary 200, so the hooks above see the
 * same body their own route would have answered and need no change.
 *
 * Anything the bootstrap can't answer falls through to the read's own route,
 * unchanged: a batch of one, a batch with no chapter (the bootstrap needs
 * one, and a member with none yet would only be refused), a failed, refused
 * or stalled bootstrap (a 401 then comes back on each route, where the
 * client's sign-out handling sees it), a section that came back `null`, or a
 * network error.
 *
 * A batch also fetches the reads known to follow its own ({@link COMPANIONS})
 * and holds each answer for {@link FIRST_SCREEN_COMPANION_TTL_MS}, for the
 * first read of it only, and never past a write by the same session, except
 * bookkeeping that changes none of them ({@link isBookkeeping}).
 *
 * Reads are batched only with reads carrying the same credentials, and
 * chapter reads only with reads for the same chapter, so a batch never
 * answers one session's or one chapter's read with another's.
 *
 * Runs after the auth middleware, which sets those headers.
 */
export function createFirstScreenBatchMiddleware(options: {
  windowMs?: number;
  /**
   * Sends the bootstrap: `client.ts`'s `fetchWithTimeout` at
   * {@link FIRST_SCREEN_BATCH_TIMEOUT_MS}, the one place a request and its
   * body are bounded, so this file keeps no second copy of that race.
   */
  send: (request: Request) => Promise<Response>;
}): Middleware {
  const windowMs = options.windowMs ?? FIRST_SCREEN_BATCH_WINDOW_MS;

  const alone = (waiters: Waiter[]) => {
    for (const waiter of waiters) waiter.resolve(undefined);
  };
  const sectionsOf = (waiters: Waiter[]) => [
    ...new Set(waiters.map((w) => w.section)),
  ];

  /**
   * Splits a batch into its layers and sends each at once. What sits around
   * the page always goes apart ({@link AROUND_SECTIONS}). The shell and the
   * page split when each is worth a bootstrap call of its own; otherwise they
   * go out whole. Companions are worked out for the two together, so none is
   * fetched twice, and each rides the layer that shares its kind: What's new
   * with the shell, the nav's "not set up yet" read (documents_any) with the
   * page, so the shell's answer never waits on them.
   */
  const send = (batch: Batch) => {
    if (batch.chapter === null) {
      alone(batch.waiters);
      return;
    }
    const around = batch.waiters.filter((w) => AROUND_SECTIONS.has(w.section));
    if (sectionsOf(around).length < FIRST_SCREEN_BATCH_MIN_SECTIONS) {
      alone(around);
    } else {
      void sendLayer(batch, around, []);
    }
    const screen = batch.waiters.filter((w) => !AROUND_SECTIONS.has(w.section));
    const asked = sectionsOf(screen);
    if (asked.length < FIRST_SCREEN_BATCH_MIN_SECTIONS) {
      alone(screen);
      return;
    }
    const companions = [
      ...new Set(asked.flatMap((section) => COMPANIONS[section] ?? [])),
    ].filter((section) => !asked.includes(section));
    const isShell = (section: BootstrapSection) => SHELL_SECTIONS.has(section);
    const shell = screen.filter((w) => isShell(w.section));
    const page = screen.filter((w) => !isShell(w.section));
    if (
      sectionsOf(shell).length < FIRST_SCREEN_BATCH_MIN_SECTIONS ||
      sectionsOf(page).length < FIRST_SCREEN_BATCH_MIN_SECTIONS
    ) {
      void sendLayer(batch, screen, companions);
      return;
    }
    void sendLayer(batch, shell, companions.filter(isShell));
    void sendLayer(
      batch,
      page,
      companions.filter((section) => !isShell(section)),
    );
  };

  const sendLayer = async (
    batch: Batch,
    waiters: Waiter[],
    companions: BootstrapSection[],
  ) => {
    const asked = sectionsOf(waiters);
    const companionKeys = companions.map((section) =>
      stashKey(batch.session, batch.chapter, section),
    );
    let landed: () => void = () => undefined;
    const arrived = new Promise<void>((resolve) => {
      landed = resolve;
    });
    for (const key of companionKeys) inFlight.set(key, arrived);
    let body: Record<string, unknown> | null = null;
    try {
      const url = new URL(batch.request.url);
      url.pathname = url.pathname.replace(/\/v1\/.*$/, "/v1/bootstrap");
      url.search = `?include=${[...asked, ...companions].join(",")}`;
      const headers = new Headers(batch.request.headers);
      headers.set(REQUEST_ID_HEADER, mintRequestId());
      // `send` bounds the whole answer, body included, and fails once
      // FIRST_SCREEN_BATCH_TIMEOUT_MS runs out. The body bound matters on an
      // iPhone: `expo/fetch`'s `json()` never settles when the connection
      // drops after the headers, and an abort doesn't settle it either, so an
      // unbounded read left the first screen's reads waiting for good instead
      // of going to their routes (#4457). On Android the same drop resolves
      // with a cut-off body, whose parse fails into the catch below.
      const response = await options.send(
        new Request(url.toString(), { method: "GET", headers }),
      );
      if (response.ok) {
        const parsed: unknown = await response.json();
        if (parsed && typeof parsed === "object") {
          body = parsed as Record<string, unknown>;
        }
      }
    } catch {
      body = null;
    }
    const expires = Date.now() + FIRST_SCREEN_COMPANION_TTL_MS;
    for (const section of companions) {
      const value = body?.[section];
      if (value !== undefined && value !== null) {
        stash.set(stashKey(batch.session, batch.chapter, section), {
          value,
          expires,
        });
      }
    }
    for (const key of companionKeys) {
      if (inFlight.get(key) === arrived) inFlight.delete(key);
    }
    landed();
    for (const waiter of waiters) {
      const value = body?.[waiter.section];
      waiter.resolve(
        value === undefined || value === null ? undefined : jsonResponse(value),
      );
    }
  };

  return {
    onRequest({ request, schemaPath, params }) {
      const session = sessionOf(request);
      const now = Date.now();
      sweepStash(now);
      if (request.method !== "GET" && request.method !== "HEAD") {
        if (!isBookkeeping(request.method, schemaPath)) forgetSession(session);
        return undefined;
      }
      const section = bootstrapSectionFor(
        request.method,
        schemaPath,
        (params as { query?: Record<string, unknown> } | undefined)?.query,
      );
      if (!section) return undefined;
      const chapter = request.headers.get("x-chapter-id");
      const key = stashKey(session, chapter, section);
      const stashed = takeStashed(key, now);
      if (stashed !== undefined) return jsonResponse(stashed);
      const coming = inFlight.get(key);
      if (coming) {
        // Its companion is on its way with another layer: take that answer,
        // or go to the route if it didn't come (or the read is cancelled).
        return new Promise<Response | undefined>((resolve) => {
          request.signal?.addEventListener("abort", () => resolve(undefined), {
            once: true,
          });
          void coming.then(() => {
            const value = takeStashed(key, Date.now());
            resolve(value === undefined ? undefined : jsonResponse(value));
          });
        });
      }
      return new Promise<Response | undefined>((resolve) => {
        // A read its caller cancels leaves the batch at once: it goes on to
        // its own route, which sees the aborted signal and fails there,
        // instead of waiting out a slow bootstrap. Its section still rides
        // the batch; resolving twice is a no-op.
        request.signal?.addEventListener("abort", () => resolve(undefined), {
          once: true,
        });
        const batches = openBatches.get(session) ?? [];
        const joined = batchFor(batches, chapter, section);
        if (joined) {
          joined.waiters.push({ section, resolve });
          if (joined.chapter === null && chapter !== null) {
            joined.chapter = chapter;
            joined.request = request;
          }
          return;
        }
        const created: Batch = {
          session,
          request,
          chapter,
          waiters: [{ section, resolve }],
        };
        openBatches.set(session, [...batches, created]);
        setTimeout(() => {
          const left = (openBatches.get(session) ?? []).filter(
            (batch) => batch !== created,
          );
          if (left.length > 0) openBatches.set(session, left);
          else openBatches.delete(session);
          send(created);
        }, windowMs);
      });
    },
  };
}
