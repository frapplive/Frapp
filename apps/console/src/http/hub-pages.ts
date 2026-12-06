/**
 * The Hub's channel page (#6866 step 1): a channel's messages, oldest first,
 * each with its replies under it, and one box to write in. A message that
 * asked `@Claude` says where its answer stands; a reply from an agent says
 * the account it ran in and how long the answer took. An open page fetches
 * itself again when a person posts or an agent replies (changes.ts: the Hub
 * listens to every area); the channel list comes in a later step.
 *
 * What people wrote is shown as plain text, escaped, never as markdown.
 */

import { isLive } from "../agent-state.js";
import { TEXT_MOST } from "../agent-talk.js";
import { ZONE } from "../day.js";
import type { HubMessage, Thread } from "../hub.js";
import { failureWords, type StartRow } from "../starts.js";
import { ago, escapeHtml, face, heading, kindMark, post, shell, status, writtenDate, type Viewer } from "./pages.js";

export const hubChannelPath = (channel: string) => `/hub/${channel}`;

export interface ChannelData {
  channel: string;
  threads: readonly Thread[];
  /** The newest start made for each message that asked `@Claude`. */
  answers: ReadonlyMap<number, StartRow>;
  now: Date;
  /** What went wrong with the message just written, and what was typed. */
  problem?: string;
  draft?: string;
}

/** "2:02 PM": the time of day, in the owner's time zone, as the rest of the console writes dates. */
const CLOCK = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: ZONE });
const clock = (at: Date) => CLOCK.format(at);

const stamp = (at: Date, now: Date) => `<span class="fa sm" title="${escapeHtml(writtenDate(at))}">${escapeHtml(ago(at, now))}</span>`;

const author = (one: HubMessage) => one.label ?? one.login;

/** Where a message's `@Claude` stands while no reply is under it: on its way, or why it is not. */
function answerLine(one: Thread, start: StartRow | undefined, now: Date): string {
  if (!one.answer || one.replies.some((reply) => reply.label !== null)) return "";
  if (one.answer.problem) return `<div class="hb-st" role="status">${status("bad", "Not asked")}<span>${escapeHtml(one.answer.problem)}</span></div>`;
  if (!start) return "";
  if (start.outcome === "failed") return `<div class="hb-st" role="status">${status("bad", "Not started")}<span>${escapeHtml(failureWords(start.reason ?? "no_answer"))}</span></div>`;
  // It spins only while an answer can still be on its way (#6950): past that it is said as waiting, not as work.
  if (!isLive(start.at, now))
    return `<div class="hb-st" role="status">${status("wt", "No answer yet")}<span>No answer yet, asked ${escapeHtml(clock(start.at))} in ${escapeHtml(start.account)}</span>${stamp(start.at, now)}</div>`;
  return (
    `<div class="hb-st" role="status">${status("run", "Answering")}<span>Claude is on it, asked ${escapeHtml(clock(start.at))} in ${escapeHtml(start.account)}</span>` +
    `${stamp(start.at, now)}</div>`
  );
}

/** One message as a row: who wrote it, when, and its words. A reply from an agent also says how long its answer took. */
function entry(one: HubMessage, now: Date, under: HubMessage | null): string {
  const agent = one.label !== null;
  const took = agent && under ? Math.max(0, Math.round((one.at.getTime() - under.at.getTime()) / 1000)) : null;
  const meta = agent ? `<span class="chip">for ${escapeHtml(one.login)}</span>${took === null ? "" : `<span class="chip">answered in ${took} s</span>`}` : "";
  return (
    `<article class="cm${under ? " hb-rp" : ""}" id="m${one.id}">${face(author(one), !!under, agent)}<div class="bx"><div class="by"><span class="tt">${escapeHtml(author(one))}</span>` +
    `${meta}${stamp(one.at, now)}</div><p class="hb-tx">${escapeHtml(one.text)}</p></div></article>`
  );
}

function threadHtml(thread: Thread, data: ChannelData): string {
  return (
    `<div class="hb-th">${entry(thread, data.now, null)}` +
    thread.replies.map((reply) => entry(reply, data.now, thread)).join("") +
    answerLine(thread, data.answers.get(thread.id), data.now) +
    `</div>`
  );
}

export function channelPage(session: Viewer, data: ChannelData): string {
  const header = kindMark("hub", "Hub") + heading(`#${data.channel}`, `<span class="fx"></span><a class="btn gh sm" href="/hub">Back to the Hub</a>`);
  const form = post(
    session,
    hubChannelPath(data.channel),
    (data.problem ? `<p class="say" role="alert">${status("bad", "Not sent")}<span>${escapeHtml(data.problem)}</span></p>` : "") +
      `<textarea class="ta" name="text" rows="3" required maxlength="${TEXT_MOST}" placeholder="Message #${escapeHtml(data.channel)}. Write @Claude to ask Claude." aria-label="Message #${escapeHtml(data.channel)}">${escapeHtml(data.draft ?? "")}</textarea>` +
      `<div class="mid cmb"><span class="mt fx">An @Claude starts an agent in your own Claude account. It answers here, usually in a minute or two.</span><button class="btn sm" type="submit">Send</button></div>`,
    ' class="cmf" data-once',
  );
  const messages = data.threads.length ? data.threads.map((thread) => threadHtml(thread, data)).join("") : `<div class="r"><span class="mu">No messages yet. Say hello.</span></div>`;
  const body = `<section class="st" id="chat"><div class="sec">Messages</div><div class="grp hb">${messages}${form}</div></section>`;
  return shell("/hub", session, `#${data.channel}`, header, body);
}
