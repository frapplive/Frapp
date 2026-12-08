/**
 * The routes for decision cards (src/cards.ts): the "Inbox" page, and
 * the one form that answers a card on it. Every one
 * needs a signed-in person, and an answer checks the form's token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { Cards } from "../cards.js";
import { areasForPage, type Area } from "../changes.js";
import type { ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { gap, grantGap, mayGrant } from "../gaps.js";
import { NotAllowed, NotValid, refusalWords, type Acts, type Asker } from "../github-act.js";
import { INBOX_KINDS, personFor, waitingOn } from "../home.js";
import type { Session } from "../sessions.js";
import { NotStarted } from "../starts.js";
import { clock } from "../day.js";
import { outOfUsageNow, releaseOne, stuckNow, underEpic } from "../stalls.js";
import { hrefOf, item as readItem, type Item } from "../work.js";
import { CARDS_PATH, inboxPage, stallsPage, STALLS_PATH } from "./card-pages.js";
import { again, done, refusedFor } from "./notice.js";
import { isStallsBack, stallsEpicIn, type Viewer } from "./pages.js";

export interface CardHost {
  config: Pick<ConsoleConfig, "allowlist">;
  db: Db;
  cards: Cards;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  /** What the console does to GitHub, or null while it is not connected. */
  acts(): Acts | null;
  /** The name the tracker knows a person by, for what is signed on GitHub. */
  askerName(who: { githubId: number; login: string }): Promise<string>;
  /** An issue's own page, drawn again with what was not done: where "Release it" is pressed (#7076). */
  showIssue(response: ServerResponse, session: Session, status: number, found: Item, said: { problem?: string }): Promise<void>;
  /** The server's cache (fact-cache.ts): a read kept until something it shows is announced as changed. Left out, every read is fresh. */
  kept?<T>(key: string, areas: readonly Area[], read: () => Promise<T>): Promise<T>;
}

/** What the Inbox shows changes with these (changes.ts `areasForPage`). */
const INBOX_AREAS = areasForPage(CARDS_PATH);

/** Where an answer may come back to besides the Inbox: one agent's page, by its own address and nothing else a form could name. */
const cardBack = (asked: string | null) => (asked !== null && /^\/agents\/[A-Za-z0-9_-]{43}$/.test(asked) ? asked : null);

/** More cards than could wait on one person at once; the sidebar counts these. */
export const CARDS_MOST = 500;

export function createCardRoutes(host: CardHost) {
  const { config, db, cards, now, send, redirect } = host;

  const showList = async (response: ServerResponse, session: Session, status: number, problem?: { card: number; words: string }, said?: string) => {
    const person = personFor(config, session);
    const read = async () => {
      // The same reads, with the same carded agents left out, as the sidebar's number (sidebar.ts), so the two agree.
      const [open, answered, all] = await Promise.all([cards.open(CARDS_MOST, person), cards.answered(), person.owner ? null : cards.open()]);
      const waiting = await waitingOn(db, person, now(), INBOX_KINDS, new Set(open.map((card) => card.issue)));
      return { open, answered, all, waiting };
    };
    // Kept per person while nothing it shows changes; a page that answers a form reads fresh, since its write is announced only once it is answered.
    const { open, answered, all, waiting } = status === 200 && !problem && !said && host.kept ? await host.kept(`inbox:${person.githubId}:${person.owner}`, INBOX_AREAS, read) : await read();
    const mine = new Set(open.map((card) => card.id));
    // What was not done outside one card is the frame's notice line (notice.ts); a card's own refusal is said on the card.
    const viewer: Viewer = refusedFor(session, said);
    send(response, status, inboxPage(viewer, { open, answered, waiting, ...(all ? { others: all.filter((card) => !mine.has(card.id)) } : {}) }, { person, now: now(), problem }));
  };

  /** The Stuck page (#7173), with what was not done in the frame's notice line when a release was refused. */
  const showStalls = async (response: ServerResponse, session: Session, status: number, epic: number | undefined, problem?: string) => {
    const moment = now();
    // The epic's tree is walked once for both lists, and only its title is read.
    const [under, named] = await Promise.all([
      epic === undefined ? null : underEpic(db, epic),
      epic === undefined ? null : db.query<{ title: string }>("select title from console.github_items where number = $1 and not is_pull", [epic]),
    ]);
    const [rows, usage] = await Promise.all([stuckNow(db, moment, under), outOfUsageNow(db, moment, under)]);
    const data = { rows, usage, epic: epic === undefined ? null : { number: epic, title: named?.rows[0]?.title ?? null } };
    send(response, status, stallsPage(refusedFor(session, problem), data, moment));
  };

  return {
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === CARDS_PATH && !posting) {
        await showList(response, session, 200);
        return true;
      }
      if (path === STALLS_PATH && request.method === "GET") {
        await showStalls(response, session, 200, stallsEpicIn(url.searchParams));
        return true;
      }
      // A form drawn by a page from before the Inbox was renamed (#7054) still posts to /needs-you/…: a 301 would turn its
      // press into a GET and lose it, so those addresses are taken here too.
      // "Granted" on a gap (gaps.ts): its account's person or the owner says it can now be reached.
      const granting = /^\/(?:inbox|needs-you)\/gaps\/(\d{1,12})\/granted$/.exec(path);
      if (granting && posting) {
        await host.requireCsrf(request, session);
        const person = personFor(config, session);
        const found = await gap(db, Number(granting[1]));
        if (!found) {
          await showList(response, session, 404, undefined, "That gap is not one the console knows.");
          return true;
        }
        if (!mayGrant(found, person)) {
          await showList(response, session, 403, undefined, `${found.login}, whose account it is, or the owner marks this granted.`);
          return true;
        }
        // Already granted, or seen granted by a check-in: either way it has gone from the list.
        await grantGap(db, found.id, { login: person.login }, now());
        redirect(response, done(CARDS_PATH, "granted"));
        return true;
      }
      // "Release it" on a stuck claim (stalls.ts), pressed on the issue's own page (#7076) or on the Stuck page (#7173):
      // anyone signed in gives it back to the board now, and the person lands back on the page the press was made on (the
      // Stuck page when the form's `back` is that page's own address, the issue's otherwise), with what was not done said there.
      const releasing = /^\/(?:inbox|needs-you)\/stalls\/(\d{1,9})\/release$/.exec(path);
      if (releasing && posting) {
        const form = await host.requireCsrf(request, session);
        const number = Number(releasing[1]);
        const asked = form.get("back") ?? "";
        const page = isStallsBack(asked) ? asked : null;
        const refuse = async (status: number, problem: string) => {
          if (page) return showStalls(response, session, status, stallsEpicIn(new URL(page, "http://console").searchParams), problem);
          const found = await readItem(db, number);
          if (found) await host.showIssue(response, session, status, found, { problem });
          else await showList(response, session, status, undefined, problem);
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
        const to = done(page ?? hrefOf({ isPull: false, number }), "released", { n: number });
        redirect(response, released ? to : again(to));
        return true;
      }
      const answering = /^\/(?:inbox|needs-you)\/(\d{1,12})\/answer$/.exec(path);
      if (!answering || !posting) return false;
      const form = await host.requireCsrf(request, session);
      const id = Number(answering[1]);
      // A card answered on its agent's page (#7187) comes back to that page; any other press, to the Inbox. A press that
      // was refused is drawn in the Inbox either way, where the card and what was not done about it are.
      const home = cardBack(form.get("back")) ?? CARDS_PATH;
      const option = form.get("option");
      const person = personFor(config, session);
      let answered: Awaited<ReturnType<Cards["answer"]>>;
      try {
        if (option !== null && !/^[1-4]$/.test(option)) throw new NotValid("That is not one of the card's options.");
        answered = await cards.answer(id, option !== null ? { option: Number(option) - 1 } : { text: form.get("text") ?? "" }, { githubId: person.githubId, login: person.login, owner: person.owner });
      } catch (error) {
        if (!(error instanceof NotStarted || error instanceof NotAllowed || error instanceof NotValid)) throw error;
        // What was refused is said on the card itself, which is still open, and in the frame's notice line, which stays
        // until it is closed (#7187): the card may be far down the page, and a press must never end in silence.
        const problem = { card: id, words: error.message };
        const status = error instanceof NotStarted && error.failed ? 502 : error instanceof NotAllowed ? 403 : 409;
        await showList(response, session, status, problem, error.message);
        return true;
      }
      // A press on a card whose plan was replaced meanwhile did nothing, and the person is told: the newer plan's card is the one to answer.
      if (!answered.done && answered.card.state === "withdrawn") {
        await showList(response, session, 409, undefined, `A newer plan was posted on #${answered.card.issue}, so nothing was started. Its card is the one to answer.`);
        return true;
      }
      // Answered, or already answered by an earlier press: either way the card has folded away, and the line says what
      // came of it (#7187): the build it started, its build's place in the start queue (#7018) with a link to its row,
      // "already in line" when that build was queued before this press, or that the answer was kept.
      const to = answered.started
        ? done(home, "started", { start: answered.started.id })
        : answered.queued
          ? done(home, "in_line", { row: answered.queued.row })
          : done(home, "answered");
      redirect(response, answered.done && !answered.queued?.already ? to : again(to));
      return true;
    },
  };
}
