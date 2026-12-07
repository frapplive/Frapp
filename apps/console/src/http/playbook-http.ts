/**
 * The playbook over HTTP: its list, one lesson, and the forms a signed-in
 * person adds, rewrites, retires and marks a lesson with. What each does is
 * in playbook.ts; agents reach the same lessons through tools-playbook.ts.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { Db } from "../db.js";
import { NotValid } from "../github-act.js";
import { addLesson, editLesson, findLessons, graduateLesson, lesson as readLesson, retireLesson, shelves, SHELVES, verdicts, type Lesson, type LessonText, type Shelf } from "../playbook.js";
import type { Session } from "../sessions.js";
import { issueNumber } from "../work.js";
import { messagePage, type Viewer } from "./pages.js";
import { done, refusedFor, type NoticeCode } from "./notice.js";
import { EMPTY_LESSON, formOf, lessonDialog, lessonPage, playbookPage, type FromIssue, type LessonForm, type PlaybookView } from "./playbook-pages.js";

/** What the playbook needs of the server it sits in. */
export interface PlaybookHost {
  db: Db;
  now(): Date;
  send(response: ServerResponse, status: number, body: string, headers?: Record<string, string | string[]>, type?: string): void;
  redirect(response: ServerResponse, location: string, cookies?: string[]): void;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
}

/** How many lessons one list shows. */
const ROWS = 200;
/** A lesson's form is two short texts and three words; this bounds what is read to find out. */
const MAX_LESSON_BYTES = 16_384;

/** The list the address asks for. Anything it does not recognise is dropped, not guessed at. */
function parseView(query: URLSearchParams): PlaybookView {
  const text = (key: string, most: number) => (query.get(key) ?? "").trim().slice(0, most);
  const shelf = text("shelf", 20);
  return {
    shelf: (SHELVES as readonly string[]).includes(shelf) ? (shelf as Shelf) : "in_use",
    ...(text("q", 120) ? { text: text("q", 120) } : {}),
    ...(text("area", 40) ? { area: text("area", 40) } : {}),
    ...(text("tool", 60) ? { tool: text("tool", 60) } : {}),
  };
}

const typedOf = (form: URLSearchParams): LessonForm => ({
  doNext: form.get("doNext") ?? "",
  whatHappened: form.get("whatHappened") ?? "",
  area: form.get("area") ?? "",
  tool: form.get("tool") ?? "",
  issue: (form.get("issue") ?? "").trim(),
});

/** What was typed, as a lesson. An issue that is not a number is refused, not dropped. */
function textOf(typed: LessonForm): LessonText {
  const issue = typed.issue ? issueNumber(typed.issue) : null;
  if (typed.issue && issue === null) throw new NotValid("From issue is an issue's number.");
  return { doNext: typed.doNext, whatHappened: typed.whatHappened, area: typed.area, tool: typed.tool, issue };
}

export function createPlaybook(host: PlaybookHost) {
  const { db, now, send } = host;

  async function list(session: Session, view: PlaybookView, over = "") {
    const [lessons, shelved] = await Promise.all([findLessons(db, view, ROWS), shelves(db)]);
    return playbookPage(session, { view, lessons, counts: shelved.counts, areas: shelved.areas, tools: shelved.tools, now: now() }, over);
  }

  /** One lesson's page. A `problem` is what was not done, said in the frame's notice line (notice.ts). */
  async function one(viewer: Session, lesson: Lesson, { problem, ...said }: { moving?: boolean; problem?: string } = {}, over = "") {
    const session: Viewer = refusedFor(viewer, problem);
    const from =
      lesson.issue === null
        ? null
        : ((await db.query<FromIssue>('select number, title, is_pull as "isPull" from console.github_items where number = $1', [lesson.issue])).rows[0] ?? { number: lesson.issue, title: null, isPull: false });
    return lessonPage(session, { lesson, verdicts: await verdicts(db, lesson.id), from, now: now(), ...said }, over);
  }

  return {
    /** The playbook's pages and forms. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      if (path !== "/playbook" && !path.startsWith("/playbook/")) return false;
      const posting = request.method === "POST";
      const missing = () => send(response, 404, messagePage("Not found", "There is no such page."));

      if (path === "/playbook") {
        if (posting) missing();
        else send(response, 200, await list(session, parseView(url.searchParams)));
        return true;
      }
      if (path === "/playbook/new") {
        if (!posting) {
          send(response, 200, await list(session, { shelf: "in_use" }, lessonDialog(session, "/playbook/new", "/playbook", "New lesson", "Add lesson", EMPTY_LESSON)));
          return true;
        }
        const typed = typedOf(await host.requireCsrf(request, session, MAX_LESSON_BYTES));
        try {
          const { id, already } = await addLesson(db, session, textOf(typed), now());
          // Nothing was added, so what was typed stays on the page with where the same advice already is.
          if (already) throw new NotValid(`Lesson ${id} already says this under "Next time", so nothing was added. Open it from the list, or word this one's "Next time" differently.`);
          host.redirect(response, done(`/playbook/${id}`, "lesson_added"));
        } catch (error) {
          if (!(error instanceof NotValid)) throw error;
          send(response, 422, await list(session, { shelf: "in_use" }, lessonDialog(session, "/playbook/new", "/playbook", "New lesson", "Add lesson", typed, wordsOf(error))));
        }
        return true;
      }

      const named = /^\/playbook\/(\d{1,12})(?:\/(edit|retire|bring-back|moved|not-moved))?$/.exec(path);
      const lesson = named ? await readLesson(db, Number(named[1])) : null;
      if (!named || !lesson) {
        missing();
        return true;
      }
      const page = `/playbook/${lesson.id}`;
      const what = named[2];
      if (!posting) {
        if (what === undefined) send(response, 200, await one(session, lesson, { moving: url.searchParams.get("move") === "1" }));
        else if (what === "edit") send(response, 200, await one(session, lesson, {}, lessonDialog(session, `${page}/edit`, page, "Rewrite the lesson", "Save", formOf(lesson))));
        else missing();
        return true;
      }
      if (what === undefined) {
        missing();
        return true;
      }
      const form = await host.requireCsrf(request, session, MAX_LESSON_BYTES);
      try {
        if (what === "edit") await editLesson(db, session, lesson.id, textOf(typedOf(form)), now());
        else if (what === "retire") await retireLesson(db, session, lesson.id, true, now());
        else if (what === "bring-back") await retireLesson(db, session, lesson.id, false, now());
        else if (what === "moved") await graduateLesson(db, session, lesson.id, form.get("where") ?? "", now());
        else await graduateLesson(db, session, lesson.id, null, now());
        host.redirect(response, done(page, LESSON_DONE[what] ?? "lesson_saved"));
      } catch (error) {
        if (!(error instanceof NotValid)) throw error;
        // What was typed comes back with the one line saying why it was not taken.
        if (what === "edit") send(response, 422, await one(session, lesson, {}, lessonDialog(session, `${page}/edit`, page, "Rewrite the lesson", "Save", typedOf(form), wordsOf(error))));
        else send(response, 422, await one(session, lesson, { moving: true, problem: wordsOf(error) }));
      }
      return true;
    },
  };
}

/** What each change to a lesson says it did (notice.ts). */
const LESSON_DONE: Record<string, NoticeCode> = { edit: "lesson_saved", retire: "lesson_retired", "bring-back": "lesson_back", moved: "lesson_moved", "not-moved": "lesson_not_moved" };

/** A refusal as a page says it: the same words a tool gives, with a field's name as the form labels it. */
const FIELD_WORD: Record<string, string> = { '"do_next"': "Next time", '"what_happened"': "What happened", '"area"': "Area", '"tool"': "Tool or command", '"where"': "Where it is in the repo" };
const wordsOf = (error: NotValid) => error.message.replace(/^"[a-z_]+"/, (name) => FIELD_WORD[name] ?? name);
