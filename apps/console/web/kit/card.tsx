import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { postForm } from "../api.js";
import { Link } from "../link.js";
import { cardAnswerPath, WORK_READ, type CardReply, type DecisionCard, type TaskDepth } from "../routes.js";
import { Button } from "./button.js";
import { Chip } from "./chip.js";
import { Icon } from "./icon.js";
import { StatusMark } from "./status-mark.js";

/**
 * A decision card, as Work's rows (#7420, #7600) and an agent's page (#7402) draw it, and the press that answers it. One component,
 * so the two places cannot draw one card two ways.
 */

/** The press on its way: which card, and which answer (an option's value, or "text" for the person's own words). */
export type Pressing = { card: number; answer: number | "text" } | null;
/** What was not done about one card, said on that card. */
export type Refused = { card: number; words: string } | null;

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

export interface CardProps {
  card: DecisionCard;
  pressing: Pressing;
  refused: string | null;
  onAnswer: (card: DecisionCard, answer: number | "text", fields: Record<string, string>) => void;
}

/**
 * One card waiting on the reader. A plan leads with what is true after it, then its issue and pull request, its
 * before → after rows, what a person will see and its size; a decision leads with its question. Then the answers, the
 * recommended one first, each saying where a press on it leads, and the plan's words and the reader's own answer,
 * each opening in place. While a press is on its way, the answer it sent is a status, and no answer can be pressed.
 */
export function CardView({ card, pressing, refused, onAnswer }: CardProps) {
  const [text, setText] = useState("");
  // The depth a build starts at (#7010): its plan's recommendation, which the reader may switch before pressing.
  const [depth, setDepth] = useState<TaskDepth>(card.depth?.deepOff ? "standard" : (card.depth?.recommended ?? "standard"));
  const sending = pressing !== null;
  const mine = pressing?.card === card.id ? pressing.answer : null;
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
 * Answering a card: `POST /cards/<id>/answer` in JSON. A yes that starts or queues a build lands on its row of the Work
 * page, or, on the Work page itself (`stay`), is handed where the build went, to say on its row (#7420); any other answer
 * says what came of it. A refusal is said on the card, or, when the card has gone from the page's read (a newer plan
 * replaced it, or it was built meanwhile), as the page's problem, so a press never ends in silence.
 */
export function useCardAnswer({ reread, stillShown, stay }: { reread: () => Promise<unknown>; stillShown: (card: number) => boolean; stay?: (card: DecisionCard, words: string | null) => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [pressing, setPressing] = useState<Pressing>(null);
  const [refused, setRefused] = useState<Refused>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const answer = async (card: DecisionCard, chosen: number | "text", fields: Record<string, string>) => {
    if (pressing !== null) return;
    setPressing({ card: card.id, answer: chosen });
    setRefused(null);
    setProblem(null);
    setNotice(null);
    let said: CardReply | null = null;
    let status = 0;
    try {
      const response = await postForm(cardAnswerPath(card.id), fields);
      status = response.status;
      said = (await response.json().catch(() => null)) as CardReply | null;
    } catch {
      said = { problem: "The console did not answer." };
    }
    if (said && "href" in said) {
      if (stay) {
        await reread();
        stay(card, said.notice ?? null);
        setPressing(null);
        return;
      }
      // The Work page is read afresh when it opens, so the row the build became is there to mark.
      client.removeQueries({ queryKey: WORK_READ.key });
      await reread();
      setPressing(null);
      void navigate(said.href);
      return;
    }
    if (said && "notice" in said && stay) {
      // On the Work page every answer says what came of it on its own row (#7420).
      await reread();
      stay(card, said.notice ?? null);
      setPressing(null);
      return;
    }
    if (said && "notice" in said) setNotice(said.notice ?? null);
    else
      setRefused({
        card: card.id,
        words: said && "problem" in said ? said.problem : `The console answered ${status}.`,
      });
    await reread();
    const words = said && "problem" in said ? said.problem : null;
    if (words && !stillShown(card.id)) setProblem(`Not done. ${words}`);
    setPressing(null);
  };

  return { pressing, refused, problem, notice, setProblem, setNotice, answer };
}
