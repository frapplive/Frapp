/**
 * The playbook's pages: the lessons agents left, by how they stand, one
 * lesson with what agents said of it, and the form a person adds or rewrites
 * one with. What the pages read and change is in playbook.ts.
 */

import { AREA_MOST, LESSON_TEXT_MOST, TOOL_MOST, WHERE_MOST, type Lesson, type LessonFilter, type Shelf, type Standing, type Verdict } from "../playbook.js";
import type { Session } from "../sessions.js";
import { hrefOf } from "../work.js";
import { agoInline, count, emptyRow, escapeHtml, face, heading, icon, menu, post, section, shell, status, writtenDate, type Symbol } from "./pages.js";

const SHELF_WORD: Record<Shelf, string> = { in_use: "In use", ready: "Ready for the repo", in_repo: "In the repo", retired: "Retired" };
const SHELF_EMPTY: Record<Shelf, string> = {
  in_use: "No agent has left a lesson yet.",
  ready: "No lesson is ready for the repo.",
  in_repo: "No lesson has been moved to the repo.",
  retired: "No lesson is retired.",
};
const STANDING_WORD: Record<Standing, string> = { new: "Not tested yet", held: "Held", disputed: "Disputed", ready: "Ready for the repo", in_repo: "In the repo", retired: "Retired" };
const STANDING_SYMBOL: Record<Standing, Symbol> = { new: "idle", held: "ok", disputed: "bad", ready: "ok", in_repo: "mg", retired: "off" };

/** The list as the address asks for it. */
export interface PlaybookView extends LessonFilter {
  shelf: Shelf;
}

type Key = "shelf" | "q" | "area" | "tool";

function listHref(view: PlaybookView, change: Partial<Record<Key, string | null>> = {}): string {
  const query = new URLSearchParams();
  const now: Record<Key, string | undefined> = { shelf: view.shelf === "in_use" ? undefined : view.shelf, q: view.text, area: view.area, tool: view.tool };
  for (const [key, value] of Object.entries({ ...now, ...change })) if (value) query.set(key, value);
  const text = query.toString();
  return escapeHtml(text ? `/playbook?${text}` : "/playbook");
}

/** An agent's account is a rounded square, a person a circle, as everywhere in the console. */
const writer = (lesson: Pick<Lesson, "label" | "login">) =>
  `<span class="who">${face(lesson.label ?? lesson.login, true, lesson.label !== null)}<span class="el">${escapeHtml(lesson.label ?? lesson.login)}</span></span>`;

const tally = (lesson: Pick<Lesson, "confirmed" | "disputed">) =>
  lesson.confirmed || lesson.disputed
    ? [lesson.confirmed ? `Held for ${count(lesson.confirmed)}` : "", lesson.disputed ? `${lesson.confirmed ? "did" : "Did"} not hold for ${count(lesson.disputed)}` : ""].filter(Boolean).join(", ")
    : "Not tested yet";

function lessonRow(lesson: Lesson, now: Date): string {
  const about = (lesson.area ? `<span class="chip">${escapeHtml(lesson.area)}</span>` : "") + (lesson.tool ? `<span class="chip mono">${escapeHtml(lesson.tool)}</span>` : "");
  return (
    `<a class="r t" href="/playbook/${lesson.id}">${status(STANDING_SYMBOL[lesson.standing], STANDING_WORD[lesson.standing])}` +
    `<div class="bx"><div class="tt el">${escapeHtml(lesson.doNext)}</div>` +
    `<div class="mt el">${escapeHtml(tally(lesson))} · ${escapeHtml(lesson.label ?? lesson.login)} · ${escapeHtml(agoInline(lesson.createdAt, now))}</div></div>` +
    (about ? `<span class="mid x-ab">${about}</span>` : "") +
    `</a>`
  );
}

function filterMenu(view: PlaybookView, choices: { areas: readonly string[]; tools: readonly string[] }): string {
  const choice = (key: "area" | "tool", value: string, current: string | undefined) =>
    `<a class="chip${key === "tool" ? " mono" : ""}${current === value ? " on" : ""}" href="${listHref(view, { [key]: current === value ? null : value })}"${current === value ? ' aria-current="true"' : ""}>${escapeHtml(value)}</a>`;
  const group = (title: string, chips: string) => (chips ? `<div class="fg"><div class="lb">${title}</div><div class="chips">${chips}</div></div>` : "");
  const kept = (["shelf", "area", "tool"] as const)
    .map((key) => {
      const value = key === "shelf" ? (view.shelf === "in_use" ? "" : view.shelf) : (view[key] ?? "");
      return value ? `<input type="hidden" name="${key}" value="${escapeHtml(value)}">` : "";
    })
    .join("");
  return menu(
    "Filter lessons",
    icon("filter"),
    `<form class="fg" method="get" action="/playbook" role="search">${kept}<label class="lb" for="pb-q">Words</label>` +
      `<span class="fld">${icon("find")}<input id="pb-q" name="q" type="search" maxlength="120" autocomplete="off" value="${escapeHtml(view.text ?? "")}"></span></form>` +
      group("Area", choices.areas.map((area) => choice("area", area, view.area)).join("")) +
      group("Tool or command", choices.tools.map((tool) => choice("tool", tool, view.tool)).join("")),
    { wide: true },
  );
}

function filterChips(view: PlaybookView): string {
  const chip = (key: Key, label: string) =>
    `<a class="chip on" href="${listHref(view, { [key]: null })}" aria-label="Remove the filter ${escapeHtml(label)}">${escapeHtml(label)}<span aria-hidden="true">&#215;</span></a>`;
  const chips = (view.text ? chip("q", view.text) : "") + (view.area ? chip("area", view.area) : "") + (view.tool ? chip("tool", view.tool) : "");
  return chips ? `<div class="mid fl">${chips}<span class="fx"></span><a href="${listHref({ shelf: view.shelf })}">Clear filters</a></div>` : "";
}

export interface PlaybookData {
  view: PlaybookView;
  lessons: readonly Lesson[];
  counts: Record<Shelf, number>;
  areas: readonly string[];
  tools: readonly string[];
  now: Date;
}

const SHELF_ORDER: readonly Shelf[] = ["in_use", "ready", "in_repo", "retired"];

export function playbookPage(session: Session, data: PlaybookData, over = ""): string {
  const { view } = data;
  const tabs =
    `<span class="seg" role="group" aria-label="Lessons">` +
    SHELF_ORDER.map((shelf) => {
      // The one count worth a glance from any tab: lessons waiting on a person.
      const waiting = shelf === "ready" && data.counts.ready ? ` <span class="n">${count(data.counts.ready)}</span>` : "";
      return `<a${shelf === view.shelf ? ' class="on" aria-current="page"' : ""} href="${listHref({ shelf })}">${SHELF_WORD[shelf]}${waiting}</a>`;
    }).join("") +
    `</span>`;
  const filtered = Boolean(view.text || view.area || view.tool);
  const header = heading(
    "Playbook",
    `${tabs}<span class="fx"></span><a class="btn gh sm" href="/playbook/new">${icon("plus")}New lesson</a>${filterMenu(view, data)}`,
  );
  const rows = data.lessons.length ? data.lessons.map((lesson) => lessonRow(lesson, data.now)).join("") : emptyRow(filtered ? "No lesson matches." : SHELF_EMPTY[view.shelf]);
  const total = data.counts[view.shelf];
  const tail = !filtered && total > data.lessons.length ? `<span class="fa sm tail">The first ${count(data.lessons.length)}</span>` : "";
  const body =
    filterChips(view) +
    `<div class="pb stack"><section class="st"><div class="sec">${SHELF_WORD[view.shelf]} <span class="n">${count(filtered ? data.lessons.length : total)}</span>${tail}</div>` +
    `<div class="grp">${rows}</div></section></div>`;
  return shell("/playbook", session, over ? "Lesson" : "Playbook", header, body, over);
}

// ── One lesson ───────────────────────────────────────────────────────────────

/** The issue a lesson came from, as the copy knows it. */
export interface FromIssue {
  number: number;
  title: string | null;
  isPull: boolean;
}

const issueLink = (from: FromIssue) =>
  `<a class="lk2 el" href="${hrefOf(from)}">${from.title ? escapeHtml(from.title) : `#${from.number}`}</a>${from.title ? `<span class="mono mu">#${from.number}</span>` : ""}`;

const verdictRow = (verdict: Verdict, now: Date) =>
  `<div class="r t top">${status(verdict.held ? "ok" : "bad", verdict.held ? "Held" : "Did not hold")}` +
  `<div class="bx"><div class="pre">${escapeHtml(verdict.why)}</div>` +
  `<div class="mt">${escapeHtml(verdict.label)}${verdict.issue === null ? "" : ` · <span class="mono">#${verdict.issue}</span>`} · <span title="${escapeHtml(writtenDate(verdict.at))}">${escapeHtml(agoInline(verdict.at, now))}</span></div></div></div>`;

export interface LessonView {
  lesson: Lesson;
  verdicts: readonly Verdict[];
  from: FromIssue | null;
  now: Date;
  /** True when the form that marks it as moved is asked for by the address. */
  moving?: boolean;
  problem?: string;
}

function lessonBody(session: Session, view: LessonView): string {
  const { lesson, now } = view;
  const active = lesson.standing !== "retired" && lesson.standing !== "in_repo";
  const byline =
    `<div class="mid by1">${face(lesson.label ?? lesson.login, true, lesson.label !== null)}<span class="wh">${escapeHtml(lesson.label ?? lesson.login)}</span>` +
    `<span class="el">wrote this${lesson.label ? ` for ${escapeHtml(lesson.login)}` : ""}, ${escapeHtml(agoInline(lesson.createdAt, now))}</span></div>`;
  const text = (title: string, value: string) => `<section class="st"><div class="sec">${title}</div><div class="grp pad"><p class="pre">${escapeHtml(value)}</p></div></section>`;
  const found = section("What agents found", view.verdicts.length ? view.verdicts.map((verdict) => verdictRow(verdict, now)).join("") : emptyRow("No agent has tested it yet."), {
    count: lesson.confirmed + lesson.disputed,
  });

  const retire = lesson.standing === "disputed" ? post(session, `/playbook/${lesson.id}/retire`, `<button class="btn gh sm" type="submit">Retire</button>`, " data-once") : "";
  const state =
    `<div class="r${retire ? " ac" : ""}">${status(STANDING_SYMBOL[lesson.standing], STANDING_WORD[lesson.standing])}<div class="bx"><div class="tt">${STANDING_WORD[lesson.standing]}</div>` +
    `<div class="mt">${escapeHtml(lesson.standing === "in_repo" ? (lesson.graduatedTo ?? "") : lesson.standing === "retired" ? `By ${lesson.retiredBy ?? "someone"}` : tally(lesson))}</div></div>` +
    // A lesson agents dispute waits on a person the same way: it is retired, or rewritten from the menu.
    (retire ? `<div class="ra">${retire}</div>` : "") +
    `</div>`;
  // A lesson that is ready waits on one thing: a person saying where in the repository it now is.
  const moved =
    active && (lesson.standing === "ready" || view.moving)
      ? post(
          session,
          `/playbook/${lesson.id}/moved`,
          `<label class="lb" for="where">Where it is in the repo</label>` +
            `<div class="mid gap"><span class="fld fx"><input id="where" name="where" required maxlength="${WHERE_MOST}" autocomplete="off"${view.moving ? " autofocus" : ""}></span>` +
            `<button class="btn gh sm" type="submit">Mark as moved</button></div>` +
            (view.problem ? `<p class="say" role="alert">${status("bad", "Not done")}<span>${escapeHtml(view.problem)}</span></p>` : ""),
          ' class="mv" data-once',
        )
      : "";

  const facts =
    (lesson.area ? `<dt>Area</dt><dd><a class="chip" href="${listHref({ shelf: "in_use" }, { area: lesson.area })}">${escapeHtml(lesson.area)}</a></dd>` : "") +
    (lesson.tool ? `<dt>Tool</dt><dd><a class="chip mono" href="${listHref({ shelf: "in_use" }, { tool: lesson.tool })}">${escapeHtml(lesson.tool)}</a></dd>` : "") +
    (view.from ? `<dt>From</dt><dd>${issueLink(view.from)}</dd>` : "") +
    `<dt>Written by</dt><dd>${writer(lesson)}</dd>` +
    `<dt>Written</dt><dd>${escapeHtml(writtenDate(lesson.createdAt))}</dd>` +
    (lesson.editedAt ? `<dt>Rewritten</dt><dd>${escapeHtml(writtenDate(lesson.editedAt))}${lesson.editedBy ? `, by ${escapeHtml(lesson.editedBy)}` : ""}</dd>` : "") +
    `<dt>Handed over</dt><dd>${lesson.handed === 1 ? "To 1 agent" : `To ${count(lesson.handed)} agents`}</dd>` +
    (lesson.graduatedAt ? `<dt>Moved</dt><dd>${escapeHtml(writtenDate(lesson.graduatedAt))}</dd>` : "") +
    (lesson.retiredAt ? `<dt>Retired</dt><dd>${escapeHtml(writtenDate(lesson.retiredAt))}</dd>` : "");

  return (
    `<div class="g21"><div class="stack">${byline}${text("Next time", lesson.doNext)}${text("What happened", lesson.whatHappened)}${found}</div>` +
    `<div class="stack"><section class="st"><div class="sec">State</div><div class="grp">${state}${moved}</div></section>` +
    `<section class="st"><div class="sec">Details</div><div class="grp pad"><dl class="kv">${facts}</dl></div></section></div></div>`
  );
}

export function lessonPage(session: Session, view: LessonView, over = ""): string {
  const { lesson } = view;
  const act = (path: string, word: string) => post(session, `/playbook/${lesson.id}/${path}`, `<button class="mi" type="submit">${word}</button>`, " data-once");
  // Rare, so they live in the menu and not on the page.
  const items =
    `<a class="mi" href="/playbook/${lesson.id}/edit">Rewrite</a>` +
    (lesson.standing === "retired"
      ? act("bring-back", "Bring it back")
      : (lesson.standing === "in_repo"
          ? act("not-moved", "Not in the repo after all")
          : lesson.standing === "ready"
            ? ""
            : `<a class="mi" href="/playbook/${lesson.id}?move=1">Mark as moved to the repo</a>`) + act("retire", "Retire"));
  const header =
    `<a class="ib bk" href="/playbook" aria-label="Back to the playbook" title="Back to the playbook">${icon("back")}</a>` +
    `<h1>Lesson ${lesson.id}</h1><span class="fx"></span>` +
    menu("More for this lesson", icon("more", "dots"), items);
  return shell("/playbook", session, `Lesson ${lesson.id}`, header, lessonBody(session, view), over);
}

// ── Adding and rewriting ─────────────────────────────────────────────────────

export interface LessonForm {
  doNext: string;
  whatHappened: string;
  area: string;
  tool: string;
  issue: string;
}

export const EMPTY_LESSON: LessonForm = { doNext: "", whatHappened: "", area: "", tool: "", issue: "" };

export const formOf = (lesson: Lesson): LessonForm => ({
  doNext: lesson.doNext,
  whatHappened: lesson.whatHappened,
  area: lesson.area ?? "",
  tool: lesson.tool ?? "",
  issue: lesson.issue === null ? "" : String(lesson.issue),
});

/**
 * The form a person adds or rewrites a lesson with, drawn over the page it
 * was opened from. `action` is where it posts, and `back` where Cancel goes.
 */
export function lessonDialog(session: Session, action: string, back: string, title: string, save: string, form: LessonForm, problem = ""): string {
  const field = (name: keyof LessonForm, label: string, input: string) => `<div class="fg"><label class="lb" for="l-${name}">${label}</label>${input}</div>`;
  const area = (name: "doNext" | "whatHappened", label: string, autofocus = false) =>
    field(
      name,
      label,
      `<textarea class="ta" id="l-${name}" name="${name}" rows="3" data-send-keys required maxlength="${LESSON_TEXT_MOST}"${autofocus ? " autofocus" : ""}>${escapeHtml(form[name])}</textarea>`,
    );
  const line = (name: "area" | "tool" | "issue", label: string, attributes: string) =>
    field(name, label, `<span class="fld"><input id="l-${name}" name="${name}" autocomplete="off" spellcheck="false" value="${escapeHtml(form[name])}" ${attributes}></span>`);
  return (
    `<div class="scrim" aria-hidden="true"></div>` +
    `<div class="dlg new" role="dialog" aria-modal="true" aria-labelledby="lesson-form">` +
    post(
      session,
      action,
      `<div class="hd"><h2 id="lesson-form">${title}</h2><span class="fx"></span>` +
        `<a class="ib" href="${back}" aria-label="Close" title="Close" data-esc>${icon("close")}</a></div>` +
        `<div class="dbd pbf">` +
        (problem ? `<div class="grp"><div class="r" role="alert">${status("bad", "Not done")}<span class="fx">${escapeHtml(problem)}</span></div></div>` : "") +
        area("doNext", "Next time", true) +
        area("whatHappened", "What happened") +
        `<div class="three">${line("area", "Area", `maxlength="${AREA_MOST}"`)}${line("tool", "Tool or command", `maxlength="${TOOL_MOST}"`)}${line("issue", "From issue", `inputmode="numeric" pattern="[0-9]{1,9}" maxlength="9"`)}</div>` +
        `</div>` +
        `<div class="ft"><span class="fx"></span><a class="btn gh" href="${back}">Cancel</a>` +
        `<button class="btn" type="submit">${save}</button></div>`,
      " data-once",
    ) +
    `</div>`
  );
}
