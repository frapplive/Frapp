import { Throttle } from '@nestjs/throttler';
import { CHAT_HINT_HOURLY_MAX, SEARCH_MINUTE_MAX } from '@repo/validation';

/**
 * Per-route rate-limit profiles for endpoints that cost real money or fan out
 * beyond the caller (#850).
 *
 * ## Why these override `read`/`write` instead of adding a named bucket
 *
 * `ThrottlerGuard.generateKey` hashes
 * `${ClassName}-${HandlerName}-${throttlerName}-${tracker}`, so every handler
 * already owns a private counter per caller. The app-wide `read` 100/min and
 * `write` 30/min registered in `AppModule` are therefore *per endpoint*, not a
 * shared pool — the ceiling this file lowers is "30 report generations a
 * minute, forever", which is ~43k/day against a route that aggregates a whole
 * chapter.
 *
 * A third named throttler (`expensive`) would be registered globally and so
 * would run on **every** route in the app, forcing `CustomThrottlerGuard` to
 * learn a third gating rule to keep it off the other 90 handlers. Overriding
 * the existing bucket's limit on the handlers that need it is the same result
 * with no new global state, and it composes with the guard's existing
 * method gating (`write` is already skipped for GET/HEAD/OPTIONS, `read` for
 * everything else) untouched. (The one third throttler the app does register,
 * `unverified`, is the opposite case: a single counter per address shared by
 * every route, which no per-route override can express; the guard gates it.)
 *
 * ## Choosing a profile
 *
 * The numbers are deliberately generous against *human* use and hostile only to
 * scripted use: a treasurer exporting every report on the page still fits in
 * {@link ThrottleExpensiveWrite}. They are plain constants rather than chapter
 * configuration because nothing in the product exposes a knob for them — see
 * `spec/behavior/README.md` § Per-route rate limits.
 *
 * Overriding a bucket does not change *which* bucket a route lands in, so a
 * `read` profile on a POST route (or vice versa) is silently inert. Match the
 * profile to the HTTP method.
 */
const MINUTE_MS = 60_000;

/**
 * 5/min — full-chapter aggregation, export rendering, or bulk token minting.
 * One request here can touch every row a chapter owns.
 */
export const ThrottleExpensiveWrite = () =>
  Throttle({ write: { limit: 5, ttl: MINUTE_MS } });

/**
 * 10/min — the request cheap, its consequence not: a push notification to every
 * member, a signed URL that unlocks object storage, or a guess at a credential.
 */
export const ThrottleFanOutWrite = () =>
  Throttle({ write: { limit: 10, ttl: MINUTE_MS } });

/**
 * 20/min — a read whose database cost is superlinear in the caller's input.
 * Only for GET routes; `write` routes are not gated by this bucket.
 */
export const ThrottleExpensiveRead = () =>
  Throttle({ read: { limit: 20, ttl: MINUTE_MS } });

/**
 * 90/min: search, which the apps send as the member types (#9399). Each app
 * keeps its own pace under this (`SEARCH_BURST` and `SEARCH_GAP_MS`), so only
 * a script, or one member typing on two devices at once, reaches it.
 */
export const ThrottleSearch = () =>
  Throttle({ read: { limit: SEARCH_MINUTE_MAX, ttl: MINUTE_MS } });

/**
 * 120/min — a lookup by an unguessable token that needs no account, counted
 * per address because there is no user to count it by. Higher than the
 * default `write` bucket rather than lower: a whole pledge class opens the
 * chapter link at once on one campus network (#5625), and the token, not the
 * rate, is what keeps a guess from finding anything.
 */
export const ThrottlePublicTokenRead = () =>
  Throttle({ write: { limit: 120, ttl: MINUTE_MS } });

/**
 * 3/hour — a push to one person who never asked to hear from the caller, such
 * as "Ask for a new link" on a dead invite (#5625). A real visitor asks once;
 * the hourly window keeps a stranger holding an old link from paging the
 * sender all day, about 72 pushes a day per account at most.
 */
export const ThrottlePersonalNudge = () =>
  Throttle({ write: { limit: 3, ttl: 60 * MINUTE_MS } });

/**
 * A chat hint (#6296): at most 20 an hour per member, the same number the
 * spec gives (`CHAT_HINT_HOURLY_MAX`). Clients ask only for a message the
 * shared gate passed, so a member chatting about plans stays well under it;
 * past it, a hint is simply not shown.
 */
export const ThrottleChatHint = () =>
  Throttle({ write: { limit: CHAT_HINT_HOURLY_MAX, ttl: 60 * MINUTE_MS } });

/**
 * 240/min: one tap per person down a list, such as Take attendance (#6449).
 * Higher than the default `write` bucket rather than lower: an organizer
 * marking a 50-person meeting taps about once a second, which the default 30
 * a minute would stop at the thirty-first name. Each tap is one small
 * transaction for one member; four a second is still faster than a hand.
 */
export const ThrottleListTap = () =>
  Throttle({ write: { limit: 240, ttl: MINUTE_MS } });

/**
 * 600/min — checking in to a council event by scanning (#8909). A room of a
 * few hundred people scans within a minute, mostly from one campus address,
 * and the short form has no user to count by. The code, which only someone
 * who can see it holds, is what keeps strangers out, not the rate.
 */
export const ThrottleRoomScan = () =>
  Throttle({ write: { limit: 600, ttl: MINUTE_MS } });

/**
 * 10/hour — joining a list from a public page with no account, where each new
 * address is sent a mail (the marketing site's waitlist, #7520). Counted per
 * address because there is no user. A chapter joins once; ten an hour still
 * covers an exec board on one campus network trying a few addresses, and
 * keeps a script from using the route to mail strangers.
 */
export const ThrottlePublicSignUp = () =>
  Throttle({ write: { limit: 10, ttl: 60 * MINUTE_MS } });

/**
 * 20/hour: adding a school address (#8827), which emails it at once. A
 * council holds 20 addresses, so an officer can fill the list in one sitting;
 * past that it is adding and stopping one address over and over, and each
 * round mails someone who may not have asked.
 */
export const ThrottleSchoolShare = () =>
  Throttle({ write: { limit: 20, ttl: 60 * MINUTE_MS } });

/**
 * 60/hour: a council inviting a chapter (#8916), which notifies and emails
 * that chapter's officers. A council of fifty chapters invites them all in
 * one sitting; past that it is inviting and cancelling the same one.
 */
export const ThrottleCouncilInvite = () =>
  Throttle({ write: { limit: 60, ttl: 60 * MINUTE_MS } });

/**
 * 10/hour: a chapter asking to join a council (#8916), which notifies and
 * emails the council's officers. A school has a handful of councils.
 */
export const ThrottleCouncilRequest = () =>
  Throttle({ write: { limit: 10, ttl: 60 * MINUTE_MS } });

/**
 * 20 a day: a write that emails Frapp's team each time, a suggestion or a
 * report of one (#8869). The board counts ten suggestions a day by the rows it
 * holds, so posting and deleting over and over passes that; this counts the
 * asking.
 */
export const ThrottleTeamMail = () =>
  Throttle({ write: { limit: 20, ttl: 24 * 60 * MINUTE_MS } });
