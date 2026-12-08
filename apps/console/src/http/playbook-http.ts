/**
 * The playbook over HTTP (#7404): the JSON its React pages read (web/pages/playbook.tsx), and the writes a signed-in
 * person adds, rewrites, retires and marks a lesson with. What each does is in playbook.ts; agents reach the same
 * lessons through tools-playbook.ts. The pages themselves are the app's (web/routes.ts), so every word a page shows of
 * a lesson's state is worked out here.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { Db } from "../db.js";
import { NotValid } from "../github-act.js";
import {
  addLesson,
  AREA_MOST,
  editLesson,
  findLessons,
  graduateLesson,
  lesson as readLesson,
  LESSON_TEXT_MOST,
  retireLesson,
  shelves,
  TOOL_MOST,
  verdicts,
  WHERE_MOST,
  type Lesson,
  type LessonText,
  type Standing,
  type Verdict,
} from "../playbook.js";
import type { Session } from "../sessions.js";
import { hrefOf, issueNumber } from "../work.js";
import {
  lessonHref,
  lessonRead,
  PLAYBOOK_PATH,
  playbookRead,
  playbookView,
  type LessonAct,
  type LessonAnswer,
  type LessonData,
  type LessonFields,
  type LessonStanding,
  type PlaybookData,
  type PlaybookShelf,
  type PlaybookView,
  type Read,
} from "../../web/routes.js";
import { NOTICES } from "./notice.js";
import { agoInline, count, writtenDate } from "./pages.js";

/** What the playbook needs of the server it sits in. */
export interface PlaybookHost {
  db: Db;
  now(): Date;
  json(response: ServerResponse, status: number, body: unknown): void;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string | string[]>, type?: string): void;
  keptJson(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>): Promise<void>;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
}

/** How many lessons one list shows. */
const ROWS = 200;
/** A lesson's form is two short texts and three words; this bounds what is read to find out. */
const MAX_LESSON_BYTES = 16_384;

// ── The words ────────────────────────────────────────────────────────────────

const SHELF_WORD: Record<PlaybookShelf, string> = { in_use: "In use", ready: "Ready for the repo", in_repo: "In the repo", retired: "Retired" };
const SHELF_EMPTY: Record<PlaybookShelf, string> = {
  in_use: "No agent has left a lesson yet.",
  ready: "No lesson is ready for the repo.",
  in_repo: "No lesson has been moved to the repo.",
  retired: "No lesson is retired.",
};
const STANDING: Record<Standing, LessonStanding> = {
  new: { symbol: "idle", word: "Not tested yet" },
  held: { symbol: "ok", word: "Held" },
  disputed: { symbol: "bad", word: "Disputed" },
  ready: { symbol: "ok", word: "Ready for the repo" },
  in_repo: { symbol: "mg", word: "In the repo" },
  retired: { symbol: "off", word: "Retired" },
};

const LIMITS = { text: LESSON_TEXT_MOST, area: AREA_MOST, tool: TOOL_MOST, where: WHERE_MOST };

const tally = (lesson: Pick<Lesson, "confirmed" | "disputed">) =>
  lesson.confirmed || lesson.disputed
    ? [lesson.confirmed ? `Held for ${count(lesson.confirmed)}` : "", lesson.disputed ? `${lesson.confirmed ? "did" : "Did"} not hold for ${count(lesson.disputed)}` : ""].filter(Boolean).join(", ")
    : "Not tested yet";

/** The list a view asks for. */
export async function playbookData(db: Db, view: PlaybookView, now: Date): Promise<PlaybookData> {
  const [lessons, shelved] = await Promise.all([findLessons(db, view, ROWS), shelves(db)]);
  const filtered = Boolean(view.text || view.area || view.tool);
  const total = shelved.counts[view.shelf];
  return {
    tabs: (Object.keys(SHELF_WORD) as PlaybookShelf[]).map((shelf) => ({ shelf, label: SHELF_WORD[shelf], count: shelf === "ready" ? shelved.counts.ready : 0 })),
    title: SHELF_WORD[view.shelf],
    count: filtered ? lessons.length : total,
    tail: !filtered && total > lessons.length ? `The first ${count(lessons.length)}` : null,
    rows: lessons.map((lesson) => ({
      id: lesson.id,
      standing: STANDING[lesson.standing],
      doNext: lesson.doNext,
      detail: `${tally(lesson)} · ${lesson.label ?? lesson.login} · ${agoInline(lesson.createdAt, now)}`,
      area: lesson.area,
      tool: lesson.tool,
    })),
    empty: filtered ? "No lesson matches." : SHELF_EMPTY[view.shelf],
    areas: shelved.areas,
    tools: shelved.tools,
    limits: LIMITS,
  };
}

/** The issue a lesson came from, as the copy knows it. */
interface FromIssue {
  number: number;
  title: string | null;
  isPull: boolean;
}

const verdictOf = (verdict: Verdict, now: Date) => ({
  held: verdict.held,
  standing: verdict.held ? STANDING.held : { symbol: "bad" as const, word: "Did not hold" },
  why: verdict.why,
  detail: [verdict.label, verdict.issue === null ? "" : `#${verdict.issue}`, agoInline(verdict.at, now)].filter(Boolean).join(" · "),
  at: writtenDate(verdict.at),
});

/** What can be done to a lesson as it stands. A ready lesson's one step, marking it moved, is its State box's own form. */
function actsOf(standing: Standing): LessonAct[] {
  if (standing === "retired") return ["rewrite", "bring-back"];
  if (standing === "in_repo") return ["rewrite", "not-moved", "retire"];
  if (standing === "ready") return ["rewrite", "retire"];
  return ["rewrite", "mark-moved", "retire"];
}

export const fieldsOf = (lesson: Lesson): LessonFields => ({
  doNext: lesson.doNext,
  whatHappened: lesson.whatHappened,
  area: lesson.area ?? "",
  tool: lesson.tool ?? "",
  issue: lesson.issue === null ? "" : String(lesson.issue),
});

export function lessonData(lesson: Lesson, said: readonly Verdict[], from: FromIssue | null, now: Date): LessonData {
  const dated = (label: string, at: Date | null, by = "") => (at ? [{ label, value: `${writtenDate(at)}${by ? `, by ${by}` : ""}` }] : []);
  return {
    id: lesson.id,
    standing: STANDING[lesson.standing],
    writer: { name: lesson.label ?? lesson.login, agent: lesson.label !== null, said: `wrote this${lesson.label ? ` for ${lesson.login}` : ""}, ${agoInline(lesson.createdAt, now)}` },
    doNext: lesson.doNext,
    whatHappened: lesson.whatHappened,
    found: lesson.confirmed + lesson.disputed,
    verdicts: said.map((verdict) => verdictOf(verdict, now)),
    state: {
      word: STANDING[lesson.standing].word,
      detail: lesson.standing === "in_repo" ? (lesson.graduatedTo ?? "") : lesson.standing === "retired" ? `By ${lesson.retiredBy ?? "someone"}` : tally(lesson),
    },
    from: from ? { number: from.number, title: from.title, href: hrefOf(from) } : null,
    details: [
      ...(lesson.area ? [{ label: "Area", value: lesson.area, filter: { key: "area" as const, mono: false } }] : []),
      ...(lesson.tool ? [{ label: "Tool", value: lesson.tool, filter: { key: "tool" as const, mono: true } }] : []),
      { label: "Written by", value: `${lesson.label ?? lesson.login}${lesson.label ? ", an agent" : ""}` },
      { label: "Written", value: writtenDate(lesson.createdAt) },
      ...dated("Rewritten", lesson.editedAt, lesson.editedBy ?? ""),
      { label: "Handed over", value: lesson.handed === 1 ? "To 1 agent" : `To ${count(lesson.handed)} agents` },
      ...dated("Moved", lesson.graduatedAt),
      ...dated("Retired", lesson.retiredAt),
    ],
    acts: actsOf(lesson.standing),
    waitsOn: lesson.standing === "disputed" ? "retire" : lesson.standing === "ready" ? "moved" : null,
    fields: fieldsOf(lesson),
    limits: LIMITS,
  };
}

// ── The writes ───────────────────────────────────────────────────────────────

const typedOf = (form: URLSearchParams): LessonFields => ({
  doNext: form.get("doNext") ?? "",
  whatHappened: form.get("whatHappened") ?? "",
  area: form.get("area") ?? "",
  tool: form.get("tool") ?? "",
  issue: (form.get("issue") ?? "").trim(),
});

/** What was typed, as a lesson. An issue that is not a number is refused, not dropped. */
function textOf(typed: LessonFields): LessonText {
  const issue = typed.issue ? issueNumber(typed.issue) : null;
  if (typed.issue && issue === null) throw new NotValid("From issue is an issue's number.");
  return { doNext: typed.doNext, whatHappened: typed.whatHappened, area: typed.area, tool: typed.tool, issue };
}

/** A refusal as a page says it: the same words a tool gives, with a field's name as the form labels it. */
const FIELD_WORD: Record<string, string> = { '"do_next"': "Next time", '"what_happened"': "What happened", '"area"': "Area", '"tool"': "Tool or command", '"where"': "Where it is in the repo" };
const wordsOf = (error: NotValid) => error.message.replace(/^"[a-z_]+"/, (name) => FIELD_WORD[name] ?? name);

/** What each change to a lesson says it did, and says when it changed nothing because the lesson already stood so. */
const DONE = { edit: NOTICES.lesson_saved, retire: NOTICES.lesson_retired, "bring-back": NOTICES.lesson_back, moved: NOTICES.lesson_moved, "not-moved": NOTICES.lesson_not_moved } as const;
type Change = keyof typeof DONE;

export function createPlaybook(host: PlaybookHost) {
  const { db, now, json } = host;

  async function fromOf(lesson: Lesson): Promise<FromIssue | null> {
    if (lesson.issue === null) return null;
    const { rows } = await db.query<FromIssue>('select number, title, is_pull as "isPull" from console.github_items where number = $1', [lesson.issue]);
    return rows[0] ?? { number: lesson.issue, title: null, isPull: false };
  }

  async function change(what: Change, session: Session, lesson: Lesson, form: URLSearchParams): Promise<boolean> {
    if (what === "edit") return editLesson(db, session, lesson.id, textOf(typedOf(form)), now());
    if (what === "retire") return retireLesson(db, session, lesson.id, true, now());
    if (what === "bring-back") return retireLesson(db, session, lesson.id, false, now());
    if (what === "moved") return graduateLesson(db, session, lesson.id, form.get("where") ?? "", now());
    return graduateLesson(db, session, lesson.id, null, now());
  }

  return {
    /** The playbook's reads and writes. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      if (path !== `${PLAYBOOK_PATH}.json` && !path.startsWith(`${PLAYBOOK_PATH}/`)) return false;
      const posting = request.method === "POST";
      const problem = (status: number, words: string) => json(response, status, { problem: words } satisfies LessonAnswer);

      if (!posting && path === `${PLAYBOOK_PATH}.json`) {
        const read = playbookRead(url.searchParams);
        await host.keptJson(request, response, read, "anyone", () => playbookData(db, playbookView(url.searchParams), now()));
        return true;
      }
      const reading = /^\/playbook\/lessons\/(\d{1,12})\.json$/.exec(path);
      if (!posting && reading) {
        // Read first, so a lesson that is not there is a 404 and not a kept answer: one query even when the browser's copy still stands.
        const lesson = await readLesson(db, Number(reading[1]));
        if (!lesson) problem(404, "The playbook has no such lesson.");
        else
          await host.keptJson(request, response, lessonRead(lessonHref(lesson.id)), "anyone", async () => {
            const [said, from] = await Promise.all([verdicts(db, lesson.id), fromOf(lesson)]);
            return lessonData(lesson, said, from, now());
          });
        return true;
      }
      if (!posting) return false;

      if (path === `${PLAYBOOK_PATH}/new`) {
        const typed = typedOf(await host.requireCsrf(request, session, MAX_LESSON_BYTES));
        try {
          const { id, already } = await addLesson(db, session, textOf(typed), now());
          // Nothing was added, so what was typed stays in the form with where the same advice already is.
          if (already) throw new NotValid(`Lesson ${id} already says this under "Next time", so nothing was added. Open it from the list, or word this one's "Next time" differently.`);
          // Created, with where it is: the same form received again is sent there (once.ts), not run a second time.
          host.send(response, 201, JSON.stringify({ href: lessonHref(id), notice: NOTICES.lesson_added.done } satisfies LessonAnswer), { Location: lessonHref(id) }, "application/json");
        } catch (error) {
          if (!(error instanceof NotValid)) throw error;
          problem(422, wordsOf(error));
        }
        return true;
      }

      const named = /^\/playbook\/(\d{1,12})\/(edit|retire|bring-back|moved|not-moved)$/.exec(path);
      const lesson = named ? await readLesson(db, Number(named[1])) : null;
      if (!named || !lesson) {
        problem(404, "The playbook has no such lesson.");
        return true;
      }
      const what = named[2] as Change;
      const form = await host.requireCsrf(request, session, MAX_LESSON_BYTES);
      try {
        const changed = await change(what, session, lesson, form);
        // Moving and un-moving change nothing on a retired lesson (playbook.ts): that is a refusal, not "already".
        if (!changed && (what === "moved" || what === "not-moved")) throw new NotValid("This lesson is retired. Bring it back first.");
        // Accepted, with where it is: the same form received again is told it was done (once.ts), not run a second time.
        host.send(response, 202, JSON.stringify({ notice: changed ? DONE[what].done : DONE[what].again } satisfies LessonAnswer), { Location: lessonHref(lesson.id) }, "application/json");
      } catch (error) {
        if (!(error instanceof NotValid)) throw error;
        problem(422, wordsOf(error));
      }
      return true;
    },
  };
}
