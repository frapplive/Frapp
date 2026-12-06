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
 * The one exception (#7024) is an agent's answer's Details, whose lines
 * starting `- ` or `1. ` are drawn as list rows; their words go through the
 * same escaping. A long text folds behind "Show more".
 */

import { isLive, LIVE_MINUTES } from "../agent-state.js";
import { TEXT_MOST } from "../agent-talk.js";
import { dayIn, ZONE } from "../day.js";
import { asksClaude, type HubMessage, type NextStep, type Thread } from "../hub.js";
import { waitingWords } from "../queue.js";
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

/** What an issue offered as a next step may offer on its card: why no agent can start on it, and the plan waiting on it. */
export interface NextIssue {
  refusal: string | null;
  plan: number | null;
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
  /** While the reader's next message would follow Claude's answer to them (hub.ts `followsAnswer`): the seconds left. Else null. */
  followLeft?: number | null;
  /** For each issue an answer offers as a next step: what its card may offer. One missing offers only Open. */
  nextFor?: ReadonlyMap<number, NextIssue>;
  /** Each message whose answer waits in the start queue (#7018): its place in line. */
  waiting?: ReadonlyMap<number, number>;
  now: Date;
  /** What was typed in a message that was refused; why is the frame's notice line (notice.ts). */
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

/** The words a reference carries for a reader who cannot see its symbol, and in its tooltip: "Open: the title". */
const refWords = (linked: Linked) => `${wordOf(linked)}: ${linked.title}`;

/**
 * An issue or pull request inside a sentence (#7024): its state symbol and
 * its number, on the text's own line height, with no box. Its state word and
 * title are in its tooltip and its accessible name. It opens its console page.
 */
export const inlineRef = (linked: Linked) =>
  `<a class="ref" href="${hrefOf(linked)}" title="${escapeHtml(refWords(linked))}" aria-label="${escapeHtml(`#${linked.number}, ${refWords(linked)}`)}">${status(symbolOf(linked), wordOf(linked))}<span class="mono">#${linked.number}</span></a>`;

/**
 * An issue or pull request that is a line of its own: a row with its symbol,
 * number and title cut with an ellipsis, as GitHub draws a reference alone
 * on a list line and Plain draws one in a list.
 */
export const rowRef = (linked: Linked) =>
  `<a class="ref-row" href="${hrefOf(linked)}" title="${escapeHtml(refWords(linked))}">${status(symbolOf(linked), wordOf(linked))}<span class="mono">#${linked.number}</span><span class="el">${escapeHtml(linked.title)}</span></a>`;

/** A line whose only content is one #number: alone, or as a list line (`- #1`, `* #1`, `1. #1`), with punctuation after it at most. */
const ROW_LINE = /^\s*(?:[-*\u2022]\s+|\d{1,3}[.)]\s+)?#(\d{1,9})[.,;:]?\s*$/;

type Said = Pick<ChannelData, "linked" | "people">;

/** One token drawn: a mention, a reference, or, when it is neither, the text it was. */
function token(text: string, data: Said): string {
  if (text.startsWith("#")) {
    const linked = data.linked.get(Number(text.slice(1)));
    return linked ? inlineRef(linked) : escapeHtml(text);
  }
  const name = text.slice(1).toLowerCase();
  if (name === "claude") return `<span class="mn">@Claude</span>`;
  return data.people.has(name) ? `<span class="mn">${escapeHtml(text)}</span>` : escapeHtml(text);
}

/** One line's words, escaped, with its mentions and known #numbers drawn inline. */
function inlineWords(text: string, data: Said): string {
  let html = "";
  let at = 0;
  for (const match of text.matchAll(TOKEN)) {
    const start = (match.index ?? 0) + (match[1] as string).length;
    html += escapeHtml(text.slice(at, start)) + token(match[2] as string, data);
    at = start + (match[2] as string).length;
  }
  return html + escapeHtml(text.slice(at));
}

/**
 * A message's words: escaped, with its mentions and known #numbers drawn. A
 * line that is one known #number alone is a row; anywhere else a #number is
 * small, inside its sentence. A row is a block, so the line breaks around it
 * are left out: the text is drawn with its own line breaks kept.
 */
export function words(text: string, data: Said): string {
  const lines = text.split("\n").map((line) => {
    const alone = ROW_LINE.exec(line);
    const linked = alone ? data.linked.get(Number(alone[1])) : undefined;
    return linked ? { html: rowRef(linked), row: true } : { html: inlineWords(line, data), row: false };
  });
  return lines.map((line, index) => (index > 0 && !line.row && !(lines[index - 1] as { row: boolean }).row ? "\n" : "") + line.html).join("");
}

/** A message longer than this many lines or characters shows its first part and "Show more" (#7024), as Obvious and Slack do. */
export const FOLD_LINES = 8;
export const FOLD_CHARACTERS = 700;

/**
 * Where a long text is cut: at the last line break inside the first
 * `FOLD_LINES` lines and `FOLD_CHARACTERS` characters, else the last
 * sentence's end, else the last space. Null when it is short enough to show whole.
 */
export function foldAt(text: string): number | null {
  const breaks = [...text.matchAll(/\n/g)].map((match) => match.index ?? 0);
  if (breaks.length < FOLD_LINES && text.length <= FOLD_CHARACTERS) return null;
  // The first FOLD_LINES lines end at the break after the last of them, which may itself be the cut.
  const most = Math.min(FOLD_CHARACTERS, breaks[FOLD_LINES - 1] ?? Infinity);
  const head = text.slice(0, most + (text[most] === "\n" ? 1 : 0));
  // A cut too near the start would fold nearly everything, so each kind of cut must keep a third of what may show.
  const floor = most / 3;
  const line = head.lastIndexOf("\n");
  if (line > floor) return line;
  const sentence = Math.max(...[". ", "? ", "! ", ".\n"].map((end) => head.lastIndexOf(end)));
  if (sentence > floor) return sentence + 1;
  const space = head.lastIndexOf(" ");
  return space > floor ? space : most;
}

/** A message's text as it is drawn: whole, or its first part with the rest behind "Show more", which needs no script. */
export function textHtml(text: string, data: Said): string {
  const cut = foldAt(text);
  if (cut === null) return `<p class="hb-tx">${words(text, data)}</p>`;
  return (
    `<div class="tx"><p class="hb-tx">${words(text.slice(0, cut).trimEnd(), data)}</p>` +
    `<details class="more"><summary>Show more</summary><p class="hb-tx">${words(text.slice(cut).replace(/^\s+/, ""), data)}</p></details></div>`
  );
}

/** A list line in an answer's details: `- `, `* ` or `1. `, and what follows it. */
const LIST_LINE = /^\s*(?:([-*\u2022])|(\d{1,3})[.)])\s+(.*)$/;

/**
 * An answer's details (#7024): paragraphs, and lines starting `- ` or `1. `
 * as list rows (a list line that is one #number is a reference row).
 */
export function detailsHtml(text: string, data: Said): string {
  let html = "";
  let list: { ordered: boolean; items: string[] } | null = null;
  let paragraph: string[] = [];
  const endList = () => {
    if (list) html += `<${list.ordered ? "ol" : "ul"}>${list.items.map((item) => `<li>${item}</li>`).join("")}</${list.ordered ? "ol" : "ul"}>`;
    list = null;
  };
  const endParagraph = () => {
    if (paragraph.length) html += `<p class="hb-tx">${words(paragraph.join("\n"), data)}</p>`;
    paragraph = [];
  };
  for (const line of text.split("\n")) {
    const item = LIST_LINE.exec(line);
    if (item) {
      endParagraph();
      const ordered = item[2] !== undefined;
      if (list && (list as { ordered: boolean }).ordered !== ordered) endList();
      list ??= { ordered, items: [] };
      (list as { items: string[] }).items.push(words(item[3] as string, data));
    } else if (!line.trim()) {
      endParagraph();
      endList();
    } else {
      endList();
      paragraph.push(line);
    }
  }
  endParagraph();
  endList();
  return html;
}

/**
 * "0:12", "4:05": how long an answer has been on its way. The page's script
 * keeps counting from `data-ago`, the seconds it had been when the page was
 * drawn, against the browser's own clock, so a device clock set wrong does
 * not change the count.
 */
export const elapsed = (since: Date, now: Date) => {
  const seconds = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
const clockSince = (since: Date, now: Date) =>
  `<span class="clk" data-ago="${Math.max(0, Math.floor((now.getTime() - since.getTime()) / 1000))}">${elapsed(since, now)}</span>`;

/** Where a message's `@Claude` stands while no reply is under it, in one quiet line: being answered, or not, and Ask again when it can be. */
function answerLine(one: Thread, data: ChannelData, viewer: Viewer): string {
  if (one.replies.some((reply) => reply.label !== null)) return "";
  // Waiting in the start queue for a free slot (#7018): it starts on its own, so there is nothing to ask again.
  const place = data.waiting?.get(one.id);
  if (place !== undefined) return `<div class="hb-st" role="status">${status("wt", "Waiting in line")}<span>${escapeHtml(waitingWords(place))}</span></div>`;
  // A message whose start never ran (the process stopped first) says so once a start would long have been recorded.
  if (!one.answer && !((asksClaude(one.text) || one.follows !== null) && data.now.getTime() - one.at.getTime() > UNRECORDED_MS)) return "";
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
  return `<div class="hb-st" role="status">${status("run", "Answering", until)}<span>Answering · ${escapeHtml(start.account)} · ${clockSince(start.at, data.now)}</span></div>`;
}

/**
 * An agent's reply, under the message it answers: its account, for whom, and
 * how long the answer took, counted from when its own start was made (not
 * from when the question was written, which can be hours before an answer was
 * started); left out when that start is not the message's newest, which is
 * the one the page has read. Then its parts (#7024): the answer itself, "For you" when it
 * names what the asker has to do, and "Details" folded shut.
 */
function reply(one: HubMessage, under: HubMessage, data: ChannelData, viewer: Viewer): string {
  const newest = data.answers.get(under.id);
  const start = newest && newest.id === one.startId ? newest : undefined;
  const took = start && one.label !== null ? ` · answered in ${Math.max(0, Math.round((one.at.getTime() - start.at.getTime()) / 1000))} s` : "";
  const meta = one.label === null ? "" : `<span class="fa sm">for ${escapeHtml(one.login)}${took}</span>`;
  const needs = one.needsYou?.length
    ? `<div class="hb-nd"><div class="hb-lb">For you</div><ul>${one.needsYou.map((line) => `<li>${words(line, data)}</li>`).join("")}</ul></div>`
    : "";
  const details = one.details ? `<details class="hb-dt"><summary>Details</summary>${detailsHtml(one.details, data)}</details>` : "";
  const next = one.label !== null && one.next?.length ? `<div class="hb-nx" role="group" aria-label="Next">${one.next.map((step) => nextCard(step, data, viewer)).join("")}</div>` : "";
  return (
    `<div class="hb-rp" id="m${one.id}">${face(author(one), true, one.label !== null)}<div class="bx">` +
    `<div class="by"><span class="tt">${escapeHtml(author(one))}</span>${meta}${time(one.at)}</div>` +
    `${textHtml(one.text, data)}${needs}${next}${details}</div></div>`
  );
}

/**
 * One thing to do next under an answer (part 2 of #7024), as Jasper offers
 * options under its answer: a card with one main button and a quiet way out.
 * An issue's card shows the issue as a row, why it is next, and "Start a
 * plan", which posts to the issue page's own start (so its checks, its
 * confirm while an agent is live and its hourly room all hold), or "Read the
 * plan" when one waits; a closed issue, or one no agent is started on, offers
 * only Open. A question's card posts it as the reader's own `@Claude`. Only
 * the issue's number and the words come from the agent: every address,
 * button and label here is the console's. No card ever offers a build.
 */
export function nextCard(step: NextStep, data: Pick<ChannelData, "channel" | "linked" | "people" | "nextFor">, viewer: Viewer): string {
  if ("ask" in step)
    return (
      `<div class="nx"><p class="nx-tx">${escapeHtml(step.ask)}</p><div class="nx-go">` +
      post(viewer, hubChannelPath(data.channel), `<input type="hidden" name="text" value="${escapeHtml(`@Claude ${step.ask}`)}"><button class="btn sm" type="submit">Ask</button>`, ' class="inl" data-once') +
      `</div></div>`
    );
  const linked = data.linked.get(step.issue);
  const href = linked ? hrefOf(linked) : `/issues/${step.issue}`;
  const head = linked ? rowRef(linked) : `<a class="ref-row" href="${href}"><span class="mono">#${step.issue}</span></a>`;
  const facts = linked && !linked.isPull ? data.nextFor?.get(step.issue) : undefined;
  const open = `<a class="lk" href="${href}">Open</a>`;
  const main = !facts || facts.refusal
    ? ""
    : facts.plan !== null
      ? `<a class="btn sm" href="${href}#agents">Read the plan</a>`
      : post(viewer, `${href}/start`, `<input type="hidden" name="kind" value="plan"><input type="hidden" name="account" value=""><button class="btn sm" type="submit">Start a plan</button>`, ' class="inl" data-once');
  return `<div class="nx">${head}<p class="nx-tx">${words(step.why, data)}</p><div class="nx-go">${main}${open}</div></div>`;
}

/** One message's line: its words, then its time, quiet, at the line's end. */
const line = (one: Thread, data: ChannelData) => `<div class="ml" id="m${one.id}">${textHtml(one.text, data)}${time(one.at)}</div>`;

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
    html += line(one, data) + one.replies.map((under) => reply(under, one, data, viewer)).join("") + answerLine(one, data, viewer);
    last = one;
  }
  return html + (open ? `</div></div>` : "");
}

/** The one muted line by the composer that says why an `@Claude` would not be answered now. */
const cannotLine = (cannot: CannotAnswer | null) =>
  cannot ? `<p class="hb-why mu" role="note">${escapeHtml(cannot.words)} <a href="${escapeHtml(cannot.href)}">${escapeHtml(cannot.link)}</a></p>` : "";

export function channelPage(session: Viewer, data: ChannelData): string {
  const name = `#${data.channel}`;
  // While the reader's next message would follow Claude's answer, the composer says so (part 2 of #7024); script.ts counts the window down.
  const following = data.followLeft != null && data.followLeft > 0;
  const composer = post(
    session,
    hubChannelPath(data.channel),
    `<span class="cmp-to" data-chat-to title="Claude will answer this"${following ? "" : " hidden"}>${face("Claude", true, true)}Claude</span><div class="cmp-box"><textarea class="cmp-in" name="text" rows="1" required maxlength="${TEXT_MOST}" placeholder="${following ? "Reply to Claude" : `Message ${escapeHtml(name)}`}" data-placeholder="Message ${escapeHtml(name)}" aria-label="Message ${escapeHtml(name)}" enterkeyhint="send" autocomplete="off">${escapeHtml(data.draft ?? "")}</textarea>` +
      `<button class="cmp-go" type="submit" aria-label="Send" title="Send">${icon("send")}</button></div>` +
      `<div class="cmp-menu" role="listbox" aria-label="Suggestions" hidden></div>`,
    ` class="cmp" data-chat-composer data-people="${escapeHtml([...data.people].join(" "))}"${following ? ` data-follow-left="${data.followLeft}"` : ""}`,
  );
  const body =
    `<div class="chat" data-chat>` +
    `<div class="chat-log" data-chat-log role="log" aria-label="Messages in ${escapeHtml(name)}">${messagesHtml(data, session)}</div>` +
    `<div data-chat-why>${cannotLine(data.cannot)}</div>${composer}</div>`;
  return shell("/hub", session, name, kindMark("hub", "Hub") + heading(name), body);
}
