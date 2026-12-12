import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { postForm } from "../api.js";
import { Link } from "../link.js";
import { cardAnswerPath, WORK_READ, type CardReply, type DecisionCard, type TaskDepth } from "../routes.js";
import { Button } from "./button.js";
import { Chip } from "./chip.js";
import { Icon } from "./icon.js";
import { readAnswer, confirmed, usePress, useStillShown, type Outcome } from "./press.js";
import { StatusMark } from "./status-mark.js";

/**
 * A decision card, as Work's rows (#7420, #7600) and an agent's page (#7402) draw it, and the press that answers it. One component,
 * so the two places cannot draw one card two ways.
 */

/**
 * What the reader typed or picked on a card and has not had answered yet, by card: a card closes as its answer is sent
 * (Work, #7647), so a refusal opens it again with what was typed still there.
 */
const drafts = new Map<number, { text: string; depth: TaskDepth }>();

/** When a card was asked, as the reader's own clock says it. */
const askedAt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** One side of a plan's change: the state it names as a symbol, then its short label. */
function Side({ side }: { side: DecisionCard["changes"][number]["now"] }) {
  return (
    <span className="cs">
      {side.mark ? <StatusMark symbol={side.mark.symbol} word={side.mark.word} /> : null}
      <span className="el">{side.label}</span>
    </span>
  );
}

/** How each claim's verdict is drawn: a refuted claim is the one a person must see, so it is the only one in red. */
const VERDICT_MARK = {
  CONFIRMED: { symbol: "ok", word: "Confirmed" },
  REFUTED: { symbol: "bad", word: "Refuted" },
  UNCHECKED: { symbol: "off", word: "Unchecked" },
} as const;

/** A plan's claims from its brief (#7617): each row's number, its verdict as a symbol, the claim and its evidence. */
function Claims({ claims }: { claims: DecisionCard["claims"] }) {
  return (
    <ol className="ccl" aria-label="Claims from the brief">
      {claims.map((row) => (
        <li className={row.verdict === "REFUTED" ? "cclr bad" : "cclr"} key={row.n}>
          <span className="ccln">{row.n}</span>
          <StatusMark symbol={VERDICT_MARK[row.verdict].symbol} word={VERDICT_MARK[row.verdict].word} />
          <span className="cclt">
            <span className="cclc">
              {row.verdict === "REFUTED" ? <strong>Refuted: </strong> : null}
              {row.claim}
            </span>
            <span className="ccle">{row.evidence}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export interface CardProps {
  card: DecisionCard;
  /** This card's answer on its way: an option's value, or "text" for the person's own words. Other cards stay live. */
  pending: number | "text" | null;
  refused: string | null;
  onAnswer: (card: DecisionCard, answer: number | "text", fields: Record<string, string>) => void;
}

/**
 * One card waiting on the reader. A plan leads with what is true after it, then what it found of its brief's claims
 * (#7617, a refuted one marked), then its issue and pull request, its
 * before → after rows, what a person will see and its size; a decision leads with its question. Then the answers, the
 * recommended one first, each saying where a press on it leads, and the plan's words and the reader's own answer,
 * each opening in place. While its answer is on its way, the answer it sent is a status and this card's other answers
 * wait; every other card on the page stays live.
 */
export function CardView({ card, pending, refused, onAnswer }: CardProps) {
  const kept = drafts.get(card.id);
  const [text, setTextNow] = useState(kept?.text ?? "");
  // The depth a build starts at (#7010): its plan's recommendation, which the reader may switch before pressing.
  const [depth, setDepthNow] = useState<TaskDepth>(kept?.depth ?? (card.depth?.deepOff ? "standard" : (card.depth?.recommended ?? "standard")));
  const setText = (next: string) => {
    setTextNow(next);
    drafts.set(card.id, { text: next, depth });
  };
  const setDepth = (next: TaskDepth) => {
    setDepthNow(next);
    drafts.set(card.id, { text, depth: next });
  };
  const sending = pending !== null;
  const mine = pending;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!sending && text.trim()) onAnswer(card, "text", { text });
  };
  return (
    <article className="cd" id={`card-${card.id}`} aria-labelledby={`card-q-${card.id}`}>
      <div className="ck">
        <span>{card.by}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={card.askedAt}>{askedAt(card.askedAt)}</time>
      </div>
      <h3 className="cq" id={`card-q-${card.id}`} title={card.question}>
        {card.headline}
      </h3>
      {refused ? (
        <p className="note bad" role="alert">
          Not done. {refused}
        </p>
      ) : null}
      {card.returned ? (
        <p className="note" role="note">
          {card.returned}
        </p>
      ) : null}
      {card.carryOn ? (
        <p className="note" role="note">
          {card.carryOn}
        </p>
      ) : null}
      {card.claims.length ? <Claims claims={card.claims} /> : null}
      {card.claimsMissing ? (
        <p className="note" role="note">
          {card.claimsMissing}
        </p>
      ) : null}
      <dl className="cf">
        <div>
          <dt>Issue</dt>
          <dd>
            <Link to={card.issueHref}>#{card.issue}</Link>
            {card.title ? <span className="el">{card.title}</span> : null}
          </dd>
        </div>
        {card.pull ? (
          <div>
            <dt>Pull request</dt>
            <dd>
              <Link to={card.pull.href}>#{card.pull.number}</Link>
              {card.pull.added !== null && card.pull.removed !== null ? (
                <>
                  <span className="add">+{card.pull.added}</span>
                  <span className="del">−{card.pull.removed}</span>
                </>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
      {card.changes.length ? (
        <ul className="cc" aria-label="What changes">
          {card.changes.map((change, index) => (
            // An agent's rows may repeat a label, and never move: their place is their key.
            <li className="cr" key={index}>
              <span className="cw el">{change.what}</span>
              <Side side={change.now} />
              <span className="ca" role="img" aria-label="becomes">
                <Icon name="arrow" />
              </span>
              <Side side={change.after} />
            </li>
          ))}
        </ul>
      ) : null}
      {card.youWillSee.length ? (
        <ul className="cy" aria-label="What you will see">
          {card.youWillSee.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      ) : null}
      {card.size.length ? (
        <div className="czs">
          {card.size.map((tile) => (
            <div className="cz" key={tile.word}>
              <span className="v">{tile.value}</span>
              <span className="w">{tile.word}</span>
            </div>
          ))}
        </div>
      ) : null}
      {card.answeredBy ? (
        // Someone else answers it: its answers are shown, never as something to press, and who answers is said.
        <>
          <ul className="cop" aria-label="Answers">
            {card.options.map((option) => (
              <li key={option.value} className={`opt off${option.recommended ? " rec" : ""}`}>
                <span className="ol">{option.label}</span>
                <span className="mt">{option.effect}</span>
              </li>
            ))}
          </ul>
          <p className="mt">{card.answeredBy}</p>
        </>
      ) : (
        <div className="cop" role="group" aria-label="Answers">
          {card.depth ? (
            <div className="seg cdp" role="group" aria-label="Build depth">
              {(["standard", "deep"] as const).map((one) => (
                <button
                  key={one}
                  type="button"
                  aria-pressed={depth === one}
                  disabled={sending || (one === "deep" && card.depth?.deepOff !== null)}
                  title={one === "deep" ? (card.depth?.deepOff ?? undefined) : undefined}
                  onClick={() => setDepth(one)}
                >
                  {one === "deep" ? "Deep" : "Standard"}
                  {one === card.depth?.recommended && card.depth.recommended === "deep" ? <Chip on>Recommended</Chip> : null}
                </button>
              ))}
            </div>
          ) : null}
          {card.options.map((option) =>
            mine === option.value ? (
              <div key={option.value} className={`opt sent${option.recommended ? " rec" : ""}`} role="status">
                <StatusMark symbol="run" word={option.builds ? "Starting" : "Sending"} />
                <span className="ol">{option.builds ? "Starting…" : "Sending…"}</span>
              </div>
            ) : (
              <button
                key={option.value}
                type="button"
                className={`opt${option.recommended ? " rec" : ""}`}
                disabled={sending}
                onClick={() => onAnswer(card, option.value, { option: String(option.value), ...(option.builds && card.depth ? { depth } : {}) })}
                title={option.recommended ? card.reason : undefined}
              >
                <span className="ol">
                  {option.builds && card.depth && depth === "deep" ? `${option.label} (deep)` : option.label}
                  {option.recommended ? <Chip on>Recommended</Chip> : null}
                </span>
                <span className="mt">{option.effect}</span>
                <span className="mt">{option.leads}</span>
              </button>
            ),
          )}
        </div>
      )}
      <div className="cl">
        {card.planHtml ? (
          <details>
            <summary>Read the whole plan</summary>
            {/* The console's own Markdown: built from escaped text and a fixed set of tags (src/http/markdown.ts). */}
            <div className="md" dangerouslySetInnerHTML={{ __html: card.planHtml }} />
          </details>
        ) : null}
        {card.answeredBy ? null : (
          <details>
            <summary>Answer in your own words</summary>
            <form className="cel" onSubmit={send}>
              <textarea className="ta" rows={2} required maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} aria-label={`Your own answer to: ${card.headline}`} />
              {mine === "text" ? (
                <span className="chip" role="status">
                  Sending…
                </span>
              ) : (
                <Button type="submit" quiet disabled={sending}>
                  Send
                </Button>
              )}
            </form>
          </details>
        )}
      </div>
    </article>
  );
}

/**
 * Answering a card: `POST /cards/<id>/answer` in JSON, through the press layer (kit/press.tsx), so each card's answer is
 * its own press: answering one card never waits on another, and the toast says how it ended. A yes that starts or queues
 * a build lands on its row of the Work page, or, on the Work page itself (`stay`), the card closes at once and what came
 * of it is said on its row (#7420); a refusal opens it again (`stay.failed`). A refusal is also said on the card itself.
 */
export function useCardAnswer({ reread, stay }: { reread: () => Promise<unknown>; stay?: { sent: (card: DecisionCard) => void; done: (card: DecisionCard, words: string | null) => void; failed: (card: DecisionCard) => void } }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const press = usePress();
  const [chosen, setChosen] = useState<ReadonlyMap<number, number | "text">>(new Map());
  // Each card's own refusal: several answers can be on their way at once, and each is said on its own card.
  const [refused, setRefused] = useState<ReadonlyMap<number, string>>(new Map());
  const without = <T,>(map: ReadonlyMap<number, T>, card: number) => {
    const left = new Map(map);
    left.delete(card);
    return left;
  };
  // A press outlives its page (kit/press.tsx): once the page has gone, a yes no longer moves the reader to Work.
  const shown = useStillShown();

  const answer = (card: DecisionCard, picked: number | "text", fields: Record<string, string>) => {
    const option = picked === "text" ? null : card.options.find((one) => one.value === picked);
    const label = `${option ? option.label : "Your answer"}: #${card.issue}`;
    void press.run(`card-${card.id}`, label, async (signal): Promise<Outcome> => {
      setRefused((was) => without(was, card.id));
      setChosen((was) => new Map(was).set(card.id, picked));
      stay?.sent(card);
      let outcome: Outcome;
      try {
        const { body: said, outcome: read } = await readAnswer<Exclude<CardReply, { problem: string }>>(await postForm(cardAnswerPath(card.id), fields, signal));
        outcome = read;
        if (outcome.ok) {
          drafts.delete(card.id);
          if (stay) stay.done(card, outcome.words ?? null);
          else if (said && "href" in said && shown.current) {
            // The Work page is read afresh when it opens, so the row the build became is there to mark.
            client.removeQueries({ queryKey: WORK_READ.key });
            void navigate(said.href);
          }
        }
      } catch {
        // No answer: settled by the press's one-time value (#7787). Done, the answer was kept, so its draft goes and its row says so.
        outcome = await confirmed(signal);
        if (outcome.ok) {
          drafts.delete(card.id);
          stay?.done(card, outcome.words ?? null);
        }
      }
      if (!outcome.ok) {
        const words = outcome.words;
        setRefused((was) => new Map(was).set(card.id, words));
        stay?.failed(card);
      }
      setChosen((was) => without(was, card.id));
      void reread();
      return outcome;
    });
  };

  return { chosen, refused, answer };
}
