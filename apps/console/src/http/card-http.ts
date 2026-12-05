/**
 * The routes for decision cards (src/cards.ts): the "Needs you" page, and
 * the one form that answers a card, from that page or from Home. Every one
 * needs a signed-in person, and an answer checks the form's token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { Cards } from "../cards.js";
import type { ConsoleConfig } from "../config.js";
import { NotAllowed, NotValid } from "../github-act.js";
import { personFor } from "../home.js";
import type { Session } from "../sessions.js";
import { NotStarted } from "../starts.js";
import { CARDS_PATH, HOME_CARDS, homeCards, needsYouPage, type CardsFrom } from "./card-pages.js";

export interface CardHost {
  config: Pick<ConsoleConfig, "allowlist">;
  cards: Cards;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  /** Shows Home with a sentence on one card saying what was not done. */
  showHome(response: ServerResponse, session: Session, status: number, problem: { card: number; words: string }): Promise<void>;
}

export function createCardRoutes(host: CardHost) {
  const { config, cards, now, send, redirect } = host;

  const showList = async (response: ServerResponse, session: Session, status: number, problem?: { card: number; words: string }) => {
    const [open, answered] = await Promise.all([cards.open(), cards.answered()]);
    send(response, status, needsYouPage(session, { open, answered }, { person: personFor(config, session), now: now(), problem }));
  };

  return {
    /** Home's first section, and how many cards wait on this person. */
    async forHome(session: Session, problem?: { card: number; words: string }): Promise<{ html: string; total: number }> {
      const person = personFor(config, session);
      const [open, total] = await Promise.all([cards.open(HOME_CARDS, person), cards.openCount(person)]);
      return { html: homeCards(open, total, { session, person, now: now(), problem }), total };
    },

    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === CARDS_PATH && !posting) {
        await showList(response, session, 200);
        return true;
      }
      const answering = /^\/needs-you\/(\d{1,12})\/answer$/.exec(path);
      if (!answering || !posting) return false;
      const form = await host.requireCsrf(request, session);
      const id = Number(answering[1]);
      const from: CardsFrom = form.get("from") === "home" ? "home" : "list";
      const option = form.get("option");
      const person = personFor(config, session);
      try {
        if (option !== null && !/^[1-4]$/.test(option)) throw new NotValid("That is not one of the card's options.");
        await cards.answer(id, option !== null ? { option: Number(option) - 1 } : { text: form.get("text") ?? "" }, { githubId: person.githubId, login: person.login, owner: person.owner });
      } catch (error) {
        if (!(error instanceof NotStarted || error instanceof NotAllowed || error instanceof NotValid)) throw error;
        // What was refused is said on the card itself, which is still open.
        const problem = { card: id, words: error.message };
        const status = error instanceof NotStarted && error.failed ? 502 : error instanceof NotAllowed ? 403 : 409;
        if (from === "home") await host.showHome(response, session, status, problem);
        else await showList(response, session, status, problem);
        return true;
      }
      // Answered, or already answered by an earlier press: either way the card has folded away.
      redirect(response, from === "home" ? "/" : CARDS_PATH);
      return true;
    },
  };
}
