/**
 * "Move to another account" (#7732, plan 339): a build paused at its account's usage limit gives its work to another
 * account at once, instead of waiting for the limit to lift. queue.ts `moveStart` frees the slot and lines the build up
 * again on the same plan; this module says what came of it, tells the paused session to stop, and refuses that session
 * when it calls again, so the work is never done twice once its limit lifts.
 *
 * The session is told by a message to it alone, never to the issue: a message to the issue would reach the new build on
 * the same issue too (goes.ts `holdGo` sends to the issue, which is right for a hold, where nothing else builds).
 */

import { sendMessage } from "./agent-talk.js";
import type { Db } from "./db.js";
import type { Moved, NotMoved, Queue } from "./queue.js";
import { SESSION_OF } from "./session-ties.js";
import { movedWords } from "./starts.js";

export { movedWords };

/** Why a move did nothing, as the Work page and the agent door say it. */
export const MOVE_REFUSED: Record<NotMoved["refused"], string> = {
  not_holding: "That start no longer holds a slot: it finished, or was released or moved already.",
  not_allowed: "Only the person who asked for a start, or the owner, moves it to another account.",
  not_paused: "Only a build paused at its account's usage limit is moved to another account.",
  not_build: "Only a build is moved to another account.",
  same_account: "That is the account it is paused in. Pick another, or any with room.",
  no_plan: "Its plan is no longer the one built (a newer plan was posted, or it was given back), so there is nothing to carry over.",
};

/** What a move says it did: "Moved start 751 from Burner Account to Shawn (start 760). Kept branch x. The paused session is told to stop on its next call." */
export function movedNotice(moved: Moved & { told: boolean }): string {
  const where = moved.started ? `to ${moved.started.account} (start ${moved.started.id})` : `into line for ${moved.to ?? "any account with room"}${moved.reason ? `: ${moved.reason}` : ""}`;
  const kept =
    moved.branch && moved.pull !== null
      ? ` Kept branch ${moved.branch} and PR #${moved.pull}.`
      : moved.branch
        ? ` Kept branch ${moved.branch}.`
        : moved.pull !== null
          ? ` Kept PR #${moved.pull}.`
          : " It had pushed no branch, so the plan is built from main.";
  const told = moved.session === null ? " No session of it reached the console; it is refused if one does." : moved.told ? " The paused session is told to stop on its next call." : " The paused session could not be messaged; it is refused on its next call.";
  return `Moved start ${moved.start} from ${moved.from} ${where}.${kept}${told}`;
}

/**
 * Moves one paused build (queue.ts `moveStart`), then messages its session to stop. The move stands whatever the message
 * does: a failure to send it is said in `told`, never a refusal, and get_start and check_in refuse the session anyway.
 */
export async function moveStart(
  db: Db,
  queue: Pick<Queue, "moveStart">,
  start: number,
  who: { githubId: number; login: string; owner: boolean },
  to: { githubId: number; label: string } | null,
  at: Date,
): Promise<(Moved & { told: boolean }) | NotMoved> {
  const moved = await queue.moveStart(start, who, to);
  if ("refused" in moved) return moved;
  const told =
    moved.session === null
      ? false
      : await sendMessage(db, { login: who.login, connectionId: null, label: null, sessionId: null }, { session: moved.session }, { text: movedWords(start, who.login), about: moved.issue }, at).then(
          () => true,
          () => false,
        );
  return { ...moved, told };
}

/**
 * The moved start a session is a session of (session-ties.ts `SESSION_OF`), and who moved it; null for any other session.
 * Only a session that began before the move is the paused one: a later session of that account on the same issue (a
 * person's own chat, say) would be tied by account and issue alone, and is not told to stop.
 */
export async function movedStartOf(db: Db, session: string): Promise<{ start: number; by: string } | null> {
  const { rows } = await db.query<{ id: string | number; released_by_login: string | null }>(
    `select s.id, s.released_by_login from console.agent_starts s join console.agent_sessions g on g.id = $1 and ${SESSION_OF} where s.moved_at is not null and g.started_at <= s.moved_at order by s.id desc limit 1`,
    [session],
  );
  return rows[0] ? { start: Number(rows[0].id), by: rows[0].released_by_login ?? "a person" } : null;
}

/**
 * A moved session may still say it stopped: done, blocked, or at its limit again (which still marks its account, so no new
 * start goes there meanwhile). Anything else is work the start that took it over does now.
 */
export const MOVED_MAY_SAY: readonly string[] = ["done", "blocked", "limit_hit"];
