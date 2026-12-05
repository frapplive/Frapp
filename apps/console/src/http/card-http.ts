/**
 * The routes for decision cards (src/cards.ts): the "Needs you" page, and
 * the one form that answers a card, from that page or from Home. Every one
 * needs a signed-in person, and an answer checks the form's token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { Cards } from "../cards.js";
import type { ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { gap, grantGap, mayGrant, openGaps } from "../gaps.js";
import { NotAllowed, NotValid, refusalWords, type Acts, type Asker } from "../github-act.js";
import { personFor } from "../home.js";
import type { Session } from "../sessions.js";
import { NotStarted } from "../starts.js";
import { releaseOne, stalledNow } from "../stalls.js";
import { CARDS_PATH, HOME_CARDS, homeCards, needsYouPage, type CardsFrom } from "./card-pages.js";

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
  /** Shows Home with a sentence on one card saying what was not done. */
  showHome(response: ServerResponse, session: Session, status: number, problem: { card: number; words: string }): Promise<void>;
}

/** More cards than could wait on one person at once; Home counts these. */
export const HOME_MOST = 500;

export function createCardRoutes(host: CardHost) {
  const { config, db, cards, now, send, redirect } = host;

  const showList = async (response: ServerResponse, session: Session, status: number, problem?: { card: number; words: string }, said?: string) => {
    const [open, answered, gaps, stalls] = await Promise.all([cards.open(), cards.answered(), openGaps(db), stalledNow(db)]);
    send(response, status, needsYouPage(session, { open, answered, said, gaps, stalls }, { person: personFor(config, session), now: now(), problem }));
  };

  return {
    /** Home's first section, how many cards wait on this person, and the issues they are about. */
    async forHome(session: Session, problem?: { card: number; words: string }): Promise<{ html: string; total: number; issues: Set<number> }> {
      const person = personFor(config, session);
      const open = await cards.open(HOME_MOST, person);
      return { html: homeCards(open.slice(0, HOME_CARDS), open.length, { session, person, now: now(), problem }), total: open.length, issues: new Set(open.map((card) => card.issue)) };
    },

    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === CARDS_PATH && !posting) {
        await showList(response, session, 200);
        return true;
      }
      // "Granted" on a gap (gaps.ts): its account's person or the owner says it can now be reached.
      const granting = /^\/needs-you\/gaps\/(\d{1,12})\/granted$/.exec(path);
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
        redirect(response, CARDS_PATH);
        return true;
      }
      // "Release it" on a stalled claim (stalls.ts): anyone signed in gives it back to the board now.
      const releasing = /^\/needs-you\/stalls\/(\d{1,9})\/release$/.exec(path);
      if (releasing && posting) {
        await host.requireCsrf(request, session);
        const acts = host.acts();
        if (!acts) {
          await showList(response, session, 403, undefined, "The console is not connected to GitHub, so nothing can be released from here.");
          return true;
        }
        const asker: Asker = { githubId: session.githubId, login: session.login, name: await host.askerName(session) };
        try {
          // False when it was no longer held: somebody took it up, or released it, meanwhile. Either way it has gone from the list.
          await releaseOne(db, acts, asker, Number(releasing[1]), now());
        } catch (error) {
          if (error instanceof NotAllowed || error instanceof NotValid) await showList(response, session, 409, undefined, error.message);
          else await showList(response, session, 502, undefined, refusalWords(error));
          return true;
        }
        redirect(response, CARDS_PATH);
        return true;
      }
      const answering = /^\/needs-you\/(\d{1,12})\/answer$/.exec(path);
      if (!answering || !posting) return false;
      const form = await host.requireCsrf(request, session);
      const id = Number(answering[1]);
      const from: CardsFrom = form.get("from") === "home" ? "home" : "list";
      const option = form.get("option");
      const person = personFor(config, session);
      let answered: Awaited<ReturnType<Cards["answer"]>>;
      try {
        if (option !== null && !/^[1-4]$/.test(option)) throw new NotValid("That is not one of the card's options.");
        answered = await cards.answer(id, option !== null ? { option: Number(option) - 1 } : { text: form.get("text") ?? "" }, { githubId: person.githubId, login: person.login, owner: person.owner });
      } catch (error) {
        if (!(error instanceof NotStarted || error instanceof NotAllowed || error instanceof NotValid)) throw error;
        // What was refused is said on the card itself, which is still open.
        const problem = { card: id, words: error.message };
        const status = error instanceof NotStarted && error.failed ? 502 : error instanceof NotAllowed ? 403 : 409;
        if (from === "home") await host.showHome(response, session, status, problem);
        else await showList(response, session, status, problem);
        return true;
      }
      // A press on a card whose plan was replaced meanwhile did nothing, and the person is told: the newer plan's card is the one to answer.
      if (!answered.done && answered.card.state === "withdrawn") {
        await showList(response, session, 409, undefined, `A newer plan was posted on #${answered.card.issue}, so nothing was started. Its card is the one to answer.`);
        return true;
      }
      // Answered, or already answered by an earlier press: either way the card has folded away.
      redirect(response, from === "home" ? "/hub" : CARDS_PATH);
      return true;
    },
  };
}
