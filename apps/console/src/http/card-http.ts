/**
 * The writes on decision cards (src/cards.ts) and what waits on a person
 * (#7600, once the Inbox's): the answer to a card and "Granted" on a missing
 * thing, which answer Work, Health › Access and an agent's page (#7402) in
 * JSON, and Release on a stuck claim (#7173), which answers the Roadmap's
 * Stuck list (#7181) in JSON and an issue's page with a redirect. Each is
 * taken at its address under `/inbox/` and `/needs-you/` too, where a page
 * drawn before still posts: a redirect would turn the press into a GET and
 * lose it. Every one needs a signed-in person, and a write checks the form's
 * token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { Cards } from "../cards.js";
import type { ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { gap, grantGaps, mayGrant } from "../gaps.js";
import { NotAllowed, NotValid, refusalWords, type Acts, type Asker } from "../github-act.js";
import { personFor } from "../home.js";
import type { Session } from "../sessions.js";
import { ACCOUNTS_PATH, isDepth, NotStarted } from "../starts.js";
import { clock } from "../day.js";
import { outOfUsageNow, releaseOne } from "../stalls.js";
import { hrefOf, item as readItem, type Item } from "../work.js";
import { GRANTED_PATH, WORK_PATH, workRowHref, type CardReply, type Read } from "../../web/routes.js";
import { placedWords } from "./work-data.js";
import { again, done, NOTICES } from "./notice.js";
import { messagePage } from "./pages.js";

export interface CardHost {
  config: Pick<ConsoleConfig, "allowlist">;
  db: Db;
  cards: Cards;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
  /** What the console does to GitHub, or null while it is not connected. */
  acts(): Acts | null;
  /** The name the tracker knows a person by, for what is signed on GitHub. */
  askerName(who: { githubId: number; login: string }): Promise<string>;
  /** An issue's own page, drawn again with what was not done: where "Release it" is pressed (#7076). */
  showIssue(response: ServerResponse, session: Session, status: number, found: Item, said: { problem?: string }): Promise<void>;
  /** An answer in JSON, to a React page's write. */
  json(response: ServerResponse, status: number, body: unknown): void;
  /** True for a React page's write, which asks for JSON (web/api.ts `postForm`). */
  wantsJson(request: IncomingMessage): boolean;
  /** A JSON read kept until what it shows changes, answered 304 when the browser already holds it (server.ts `keptJson`). Left out, `json`. */
  keptJson?(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>): Promise<void>;
}

/** Room for the longest own answer a card takes (cards.ts `ANSWER_MOST`), percent-encoded, and the form's token. */
const ANSWER_FORM_BYTES = 32 * 1024;

/** More cards than could wait on one person at once; the sidebar counts these. */
export const CARDS_MOST = 500;

/** The most gaps one Granted press marks: more than one missing thing could have, across every account. */
const GRANTED_MOST = 100;

export function createCardRoutes(host: CardHost) {
  const { config, db, cards, now, send, redirect } = host;

  /**
   * What was not done, told to whoever pressed: in JSON to Work, Health › Access or an agent's page (#7402), or, from a
   * page drawn before those moved to React, on a page of its own. A press never ends in silence.
   */
  const refuse = (request: IncomingMessage, response: ServerResponse, status: number, problem: string) => {
    if (host.wantsJson(request)) return host.json(response, status, { problem } satisfies CardReply);
    send(response, status, messagePage("Not done", problem));
  };

  return {
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      // "Granted" on a missing thing (gaps.ts): its account's person or the owner says it can now be reached. One gap by its
      // address, or a group of them (Work's and Access's rows, #7600: one row however many accounts hit it) by `ids`.
      const granting = /^\/(?:(?:inbox|needs-you)\/)?gaps\/(\d{1,12})\/granted$/.exec(path);
      if ((granting || path === GRANTED_PATH) && posting) {
        const form = await host.requireCsrf(request, session);
        const person = personFor(config, session);
        const ids = granting ? [Number(granting[1])] : [...new Set((form.get("ids") ?? "").split(",").filter((one) => /^\d{1,12}$/.test(one)).map(Number))];
        if (!ids.length || ids.length > GRANTED_MOST) {
          refuse(request, response, 422, "Say which gaps are granted.");
          return true;
        }
        const found = await Promise.all(ids.map((id) => gap(db, id)));
        const missing = found.some((one) => one === null);
        if (missing) {
          refuse(request, response, 404, ids.length === 1 ? "That gap is not one the console knows." : "One of those gaps is not one the console knows.");
          return true;
        }
        // Every one is checked before any is marked: a press marks all of them, or none.
        const refused = found.find((one) => one !== null && !mayGrant(one, person));
        if (refused) {
          refuse(request, response, 403, `${refused.login}, whose account it is, or the owner marks this granted.`);
          return true;
        }
        // One write for them all, so a failure marks none. Already granted, or seen granted by a check-in: either way it has gone from the list.
        await grantGaps(db, ids, { login: person.login }, now());
        // A form from a server page lands on Settings → Accounts, which lists what each account cannot reach and draws the line.
        if (host.wantsJson(request)) host.json(response, 200, { notice: NOTICES.granted.done } satisfies CardReply);
        else redirect(response, done(ACCOUNTS_PATH, "granted"));
        return true;
      }
      // "Release it" on a stuck claim (stalls.ts), pressed on the issue's own page (#7076), or Give back on the Roadmap's
      // Stuck list (#7181): anyone signed in gives it back to the board now. The Roadmap asks for JSON and is told what came
      // of it; the issue's page is drawn again with what was not done, or lands on itself with what was.
      const releasing = /^\/(?:(?:inbox|needs-you)\/)?stalls\/(\d{1,9})\/release$/.exec(path);
      if (releasing && posting) {
        await host.requireCsrf(request, session);
        const number = Number(releasing[1]);
        const asJson = host.wantsJson(request);
        const refuse = async (status: number, problem: string) => {
          if (asJson) return host.json(response, status, { problem } satisfies CardReply);
          const found = await readItem(db, number);
          if (found) await host.showIssue(response, session, status, found, { problem });
          else send(response, status, messagePage("Not done", problem));
        };
        const acts = host.acts();
        if (!acts) {
          await refuse(403, "The console is not connected to GitHub, so nothing can be released from here.");
          return true;
        }
        const asker: Asker = { githubId: session.githubId, login: session.login, name: await host.askerName(session) };
        let released: boolean;
        try {
          // False when it was no longer held: somebody took it up, or released it, meanwhile. Either way it is no longer stuck.
          released = await releaseOne(db, acts, asker, number, now());
        } catch (error) {
          if (error instanceof NotAllowed || error instanceof NotValid) await refuse(409, error.message);
          else await refuse(502, refusalWords(error));
          return true;
        }
        // Not released because its account went out of usage since the page was drawn: it was not given back, and the person is told so.
        const held = released ? undefined : (await outOfUsageNow(db, now())).find((one) => one.number === number);
        if (held) {
          await refuse(409, `#${number} was not released: ${held.account} is out of usage until ${clock(held.until)}, and its claim goes on from there.`);
          return true;
        }
        if (asJson) {
          host.json(response, 200, { notice: (released ? NOTICES.released.done : NOTICES.released.again).replace("#N", `#${number}`) } satisfies CardReply);
          return true;
        }
        const to = done(hrefOf({ isPull: false, number }), "released", { n: number });
        redirect(response, released ? to : again(to));
        return true;
      }
      const answering = /^\/(?:cards|inbox|needs-you)\/(\d{1,12})\/answer$/.exec(path);
      if (!answering || !posting) return false;
      // A person's own answer is up to 2,000 characters, which percent-encoded can be nine bytes each: room for that.
      const form = await host.requireCsrf(request, session, ANSWER_FORM_BYTES);
      const id = Number(answering[1]);
      const option = form.get("option");
      const person = personFor(config, session);
      let answered: Awaited<ReturnType<Cards["answer"]>>;
      try {
        if (option !== null && !/^[1-4]$/.test(option)) throw new NotValid("That is not one of the card's options.");
        // The depth a person switched a build to on the card (#7010); left out, its plan's.
        const depth = form.get("depth");
        answered = await cards.answer(id, option !== null ? { option: Number(option) - 1, ...(isDepth(depth) ? { depth } : {}) } : { text: form.get("text") ?? "" }, { githubId: person.githubId, login: person.login, owner: person.owner });
      } catch (error) {
        if (!(error instanceof NotStarted || error instanceof NotAllowed || error instanceof NotValid)) throw error;
        const status = error instanceof NotStarted && error.failed ? 502 : error instanceof NotAllowed ? 403 : 409;
        refuse(request, response, status, error.message);
        return true;
      }
      // A press on a card whose plan was replaced meanwhile did nothing, and the person is told: the newer plan's card is the one to answer.
      if (!answered.done && answered.card.state === "withdrawn") {
        refuse(request, response, 409, `A newer plan was posted on #${answered.card.issue}, so nothing was started. Its card is the one to answer.`);
        return true;
      }
      // The build the yes started or queued, now or by an earlier press: its row on the Work page (#7179, #7420), and in words
      // where it went, which the Work page says in place without going anywhere.
      const row = answered.started?.row ?? answered.queued?.row ?? null;
      if (host.wantsJson(request)) {
        // The same words a start pressed anywhere else says (work-data.ts `placedWords`).
        const went = answered.started
          ? placedWords(answered.card.issue, { state: "started", ...(answered.started.already ? { already: true as const } : {}) })
          : answered.queued
            ? placedWords(answered.card.issue, { state: "waiting", place: answered.queued.place, ...(answered.queued.already ? { already: true as const } : {}) })
            : null;
        // A build picked on a held issue (#7035): the answer is kept and nothing started, which the notice says.
        const notice = answered.notStarted ? `Answered. Nothing was started: ${answered.notStarted}` : answered.done ? NOTICES.answered.done : NOTICES.answered.again;
        host.json(response, 200, (row !== null ? { href: workRowHref(row), ...(went ? { notice: went } : {}) } : { notice }) satisfies CardReply);
        return true;
      }
      // A form from a page drawn before the Inbox moved to React lands on Work, where what waits on a person is now (#7600).
      redirect(response, row !== null ? workRowHref(row) : WORK_PATH);
      return true;
    },
  };
}
