/**
 * The Hub (#6866, #6948): the page is the channel. Messages fill the pane,
 * oldest at the top, and the composer is pinned under them, the way the new
 * Frapp chat lays a channel out (spec/ui/reference R6Chat, R6Composer;
 * spec/behavior/chat/README.md): one person's messages within a few minutes
 * sit under one name and face, a divider with the written-out date marks a
 * new day, and the time is quiet at the line's end. An `@Claude`'s answer
 * sits under the message that asked. The console keeps its own colours and
 * marks, and stays server-drawn HTML with script.ts doing what a page alone
 * cannot (sending without a reload, the `@` and `#` lists, the keys).
 *
 * What people wrote is shown as plain text, escaped, never as markdown. Only
 * a mention (`@Claude`, or the login of someone who may sign in) and a
 * `#1234` the console's copy of GitHub knows are drawn as more than text,
 * and both are found in the escaped text, so nothing typed becomes markup.
 */

import { isLive, LIVE_MINUTES } from "../agent-state.js";
import { TEXT_MOST } from "../agent-talk.js";
import { dayIn, ZONE } from "../day.js";
import { asksClaude, type HubMessage, type Thread } from "../hub.js";
import { failureWords, type StartRow } from "../starts.js";
import { hrefOf, type Linked } from "../work.js";
import { escapeHtml, face, heading, icon, kindMark, post, shell, status, writtenDate, type Viewer } from "./pages.js";
import { symbolOf, wordOf } from "./work-pages.js";

export const hubChannelPath = (channel: string) => `/hub/${channel}`;
export const askAgainPath = (channel: string, id: number) => `${hubChannelPath(channel)}/${id}/ask`;

/**
 * Messages from one person this close together sit under one name and face.
 * The new chat's window (`GROUPING_WINDOW_MS` in @repo/chat-core), copied:
 * the console imports no member package.
 */
export const GROUPING_WINDOW_MS = 5 * 60_000;

/**
 * True while a message's start still holds back another for it: on its way, or failed with no answer from the
 * fire endpoint, which starts.ts still counts for ten minutes (`COUNTED`). An Ask again then would only be refused.
 */
export const stillCounts = (start: Pick<StartRow, "at" | "outcome" | "reason"> | undefined, now: Date) =>
  !!start && isLive(start.at, now) && (start.outcome !== "failed" || start.reason === "no_answer");

/** An `@Claude` with nothing recorded this long after it was written was never started (its process stopped first). */
const UNRECORDED_MS = 2 * 60_000;

/** Why an `@Claude` from the reader would not be answered now, and where that is put right. Null when it would be. */
export interface CannotAnswer {
  words: string;
  href: string;
  link: string;
}

export interface ChannelData {
  channel: string;
  threads: readonly Thread[];
  /** The newest start made for each message that asked `@Claude`. */
  answers: ReadonlyMap<number, StartRow>;
  /** What the copy of GitHub knows of each #number written in the messages. */
  linked: ReadonlyMap<number, Linked>;
  /** The logins that may sign in, lower case: an `@` before one of them is a mention. */
  people: ReadonlySet<string>;
  /** Why the reader's `@Claude` would not be answered now; null when it would. */
  cannot: CannotAnswer | null;
  now: Date;
  /** What went wrong with the message just written, and what was typed. */
  problem?: string;
  draft?: string;
}

/** "2:02 PM": the time of day, in the owner's time zone, as the rest of the console writes dates. */
const CLOCK = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: ZONE });
const clock = (at: Date) => CLOCK.format(at);
const DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: ZONE });
const DAY_YEAR = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: ZONE });

/** "Saturday, December 5", with the year when it is not this one. */
export const dayWords = (at: Date, now: Date) => (dayIn(at).slice(0, 4) === dayIn(now).slice(0, 4) ? DAY : DAY_YEAR).format(at);

const time = (at: Date) => `<time class="tm" datetime="${at.toISOString()}" title="${escapeHtml(writtenDate(at))}">${escapeHtml(clock(at))}</time>`;

const author = (one: HubMessage) => one.label ?? one.login;
/** One writer: a person by their login, an agent by its account's name and person. */
const writer = (one: HubMessage) => `${one.label === null ? "p" : "a"}:${one.login.toLowerCase()}:${one.label ?? ""}`;

/** A token in what was typed: an `@name` or a `#number`, not inside a word, an e-mail address or an entity (`&#39;`). Found before escaping, so an escape's own `#` is never one. */
export const TOKEN = /(^|[^\w@.&])(@[A-Za-z0-9][A-Za-z0-9-]{0,38}|#\d{1,9})(?![\w-])/g;

/** The #numbers a message's text names, for the one read that finds them all. */
export function numbersIn(text: string): number[] {
  return [...text.matchAll(TOKEN)].map((match) => match[2] as string).filter((token) => token.startsWith("#")).map((token) => Number(token.slice(1)));
}

/** An issue or pull request as a pill: its state, its number, and its title cut short, opening its console page. */
export const pill = (linked: Linked) =>
  `<a class="pil" href="${hrefOf(linked)}" title="${escapeHtml(`${wordOf(linked)}: ${linked.title}`)}">${status(symbolOf(linked), wordOf(linked))}<span class="mono">#${linked.number}</span><span class="el">${escapeHtml(linked.title)}</span></a>`;

/** One token drawn: a mention, a pill, or, when it is neither, the text it was. */
function token(text: string, data: Pick<ChannelData, "linked" | "people">): string {
  if (text.startsWith("#")) {
    const linked = data.linked.get(Number(text.slice(1)));
    return linked ? pill(linked) : escapeHtml(text);
  }
  const name = text.slice(1).toLowerCase();
  if (name === "claude") return `<span class="mn">@Claude</span>`;
  return data.people.has(name) ? `<span class="mn">${escapeHtml(text)}</span>` : escapeHtml(text);
}

/** A message's words: escaped, with its mentions and known #numbers drawn. */
export function words(text: string, data: Pick<ChannelData, "linked" | "people">): string {
  let html = "";
  let at = 0;
  for (const match of text.matchAll(TOKEN)) {
    const start = (match.index ?? 0) + (match[1] as string).length;
    html += escapeHtml(text.slice(at, start)) + token(match[2] as string, data);
    at = start + (match[2] as string).length;
  }
  return html + escapeHtml(text.slice(at));
}

/** Where a message's `@Claude` stands while no reply is under it, in one quiet line: being answered, or not, and Ask again when it can be. */
function answerLine(one: Thread, data: ChannelData, viewer: Viewer): string {
  if (one.replies.some((reply) => reply.label !== null)) return "";
  // A message whose start never ran (the process stopped first) says so once a start would long have been recorded.
  if (!one.answer && !(asksClaude(one.text) && data.now.getTime() - one.at.getTime() > UNRECORDED_MS)) return "";
  const start = one.answer?.startId == null ? undefined : data.answers.get(one.id);
  // Asked again only by its writer, only while their account can answer, and not while the start before still counts; the server checks the same.
  const again =
    one.githubId === viewer.githubId && data.cannot === null && !stillCounts(start, data.now)
      ? post(viewer, askAgainPath(data.channel, one.id), `<button class="lk" type="submit">Ask again</button>`, ' class="inl" data-once')
      : "";
  if (!one.answer || one.answer.problem || !start)
    return `<div class="hb-st" role="status" title="${escapeHtml(one.answer?.problem ?? "")}">${status("idle", "Not answered")}<span>Not answered</span>${again}</div>`;
  if (start.outcome === "failed")
    return `<div class="hb-st" role="status">${status("idle", "Not started")}<span>Not started: ${escapeHtml(failureWords(start.reason ?? "no_answer"))}</span>${again}</div>`;
  // It spins only while an answer can still be on its way (#6950): past that it is said as waiting, not as work.
  if (!isLive(start.at, data.now)) return `<div class="hb-st" role="status">${status("wt", "No answer yet")}<span>No answer yet · ${escapeHtml(start.account)}</span>${again}</div>`;
  const until = new Date(start.at.getTime() + LIVE_MINUTES * 60_000);
  return `<div class="hb-st" role="status">${status("run", "Answering", until)}<span>Answering · ${escapeHtml(start.account)}</span></div>`;
}

/** An agent's reply, under the message it answers: its account, for whom, and how long the answer took. */
function reply(one: HubMessage, under: HubMessage, data: ChannelData): string {
  const took = Math.max(0, Math.round((one.at.getTime() - under.at.getTime()) / 1000));
  const meta = one.label === null ? "" : `<span class="fa sm">for ${escapeHtml(one.login)} · answered in ${took} s</span>`;
  return (
    `<div class="hb-rp" id="m${one.id}">${face(author(one), true, one.label !== null)}<div class="bx">` +
    `<div class="by"><span class="tt">${escapeHtml(author(one))}</span>${meta}${time(one.at)}</div>` +
    `<p class="hb-tx">${words(one.text, data)}</p></div></div>`
  );
}

/** One message's line: its words, then its time, quiet, at the line's end. */
const line = (one: Thread, data: ChannelData) => `<div class="ml" id="m${one.id}"><p class="hb-tx">${words(one.text, data)}</p>${time(one.at)}</div>`;

/** The messages, oldest first, in runs: a day divider where the day changes, and one name and face over a person's messages close together. */
export function messagesHtml(data: ChannelData, viewer: Viewer): string {
  if (!data.threads.length) return `<p class="hb-none mu">No messages yet.</p>`;
  let html = "";
  let open = false;
  let last: Thread | null = null;
  for (const one of data.threads) {
    const newDay = !last || dayIn(last.at) !== dayIn(one.at);
    // A reply or an answer's line under the message before ends its run, so the next message says who wrote it again.
    const runs =
      last !== null && !newDay && writer(last) === writer(one) && one.at.getTime() - last.at.getTime() < GROUPING_WINDOW_MS && !last.replies.length && !answerLine(last, data, viewer);
    if (!runs && open) html += `</div></div>`;
    if (newDay) html += `<div class="dd" role="separator"><span>${escapeHtml(dayWords(one.at, data.now))}</span></div>`;
    if (!runs) {
      html += `<div class="hg">${face(author(one), false, one.label !== null)}<div class="bx"><div class="by"><span class="tt">${escapeHtml(author(one))}</span></div>`;
      open = true;
    }
    html += line(one, data) + one.replies.map((under) => reply(under, one, data)).join("") + answerLine(one, data, viewer);
    last = one;
  }
  return html + (open ? `</div></div>` : "");
}

/** The one muted line by the composer that says why an `@Claude` would not be answered now. */
const cannotLine = (cannot: CannotAnswer | null) =>
  cannot ? `<p class="hb-why mu" role="note">${escapeHtml(cannot.words)} <a href="${escapeHtml(cannot.href)}">${escapeHtml(cannot.link)}</a></p>` : "";

export function channelPage(session: Viewer, data: ChannelData): string {
  const name = `#${data.channel}`;
  const composer = post(
    session,
    hubChannelPath(data.channel),
    (data.problem ? `<p class="hb-no" role="alert">${status("bad", "Not sent")}<span>${escapeHtml(data.problem)}</span></p>` : "") +
      `<div class="cmp-box"><textarea class="cmp-in" name="text" rows="1" required maxlength="${TEXT_MOST}" placeholder="Message ${escapeHtml(name)}" aria-label="Message ${escapeHtml(name)}" enterkeyhint="send" autocomplete="off">${escapeHtml(data.draft ?? "")}</textarea>` +
      `<button class="cmp-go" type="submit" aria-label="Send" title="Send">${icon("send")}</button></div>` +
      `<div class="cmp-menu" role="listbox" aria-label="Suggestions" hidden></div>`,
    ` class="cmp" data-chat-composer data-people="${escapeHtml([...data.people].join(" "))}"`,
  );
  const body =
    `<div class="chat" data-chat>` +
    `<div class="chat-log" data-chat-log role="log" aria-label="Messages in ${escapeHtml(name)}">${messagesHtml(data, session)}</div>` +
    `<div data-chat-why>${cannotLine(data.cannot)}</div>${composer}</div>`;
  return shell("/hub", session, name, kindMark("hub", "Hub") + heading(name), body);
}
