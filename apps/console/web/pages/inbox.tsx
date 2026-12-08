import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";

import { postForm } from "../api.js";
import { Button, LinkButton } from "../kit/button.js";
import { Chip } from "../kit/chip.js";
import { Icon } from "../kit/icon.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { ANSWERED_PATH, ANSWERED_READ, INBOX_PATH, INBOX_READ, QUEUE_READ, SHELL_READ, type AnsweredData, type InboxAnswer, type InboxCard, type InboxData, type InboxHand } from "../routes.js";

/** The press on its way: which card, and which answer (an option's value, or "text" for the person's own words). */
type Pressing = { card: number; answer: number | "text" } | null;
/** What was not done about one card, said on that card. */
type Refused = { card: number; words: string } | null;

/** When a card was asked, as the reader's own clock says it. */
const askedAt = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** One side of a plan's change: the state it names as a symbol, then its short label. */
function Side({ side }: { side: InboxCard["changes"][number]["now"] }) {
  return (
    <span className="cs">
      {side.mark ? <StatusMark symbol={side.mark.symbol} word={side.mark.word} /> : null}
      <span className="el">{side.label}</span>
    </span>
  );
}

interface CardProps {
  card: InboxCard;
  pressing: Pressing;
  refused: string | null;
  onAnswer: (card: InboxCard, answer: number | "text", fields: Record<string, string>) => void;
}

/**
 * One card waiting on the reader. A plan leads with what is true after it, then its issue and pull request, its
 * before → after rows, what a person will see and its size; a decision leads with its question. Then the answers, the
 * recommended one first, each saying where a press on it leads, and the plan's words and the reader's own answer,
 * each opening in place. While a press is on its way, the answer it sent is a status, and no answer can be pressed.
 */
function CardView({ card, pressing, refused, onAnswer }: CardProps) {
  const [text, setText] = useState("");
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
      <div className="cop" role="group" aria-label="Answers">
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
              onClick={() => onAnswer(card, option.value, { option: String(option.value) })}
              title={option.recommended ? card.reason : undefined}
            >
              <span className="ol">
                {option.label}
                {option.recommended ? <Chip on>Recommended</Chip> : null}
              </span>
              <span className="mt">{option.effect}</span>
              <span className="mt">{option.leads}</span>
            </button>
          ),
        )}
      </div>
      <div className="cl">
        {card.planHtml ? (
          <details>
            <summary>Read the whole plan</summary>
            {/* The console's own Markdown: built from escaped text and a fixed set of tags (src/http/markdown.ts). */}
            <div className="md" dangerouslySetInnerHTML={{ __html: card.planHtml }} />
          </details>
        ) : null}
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
      </div>
    </article>
  );
}

/** Cards under their section's title. With none, nothing is drawn. */
function Cards({ title, cards, ...rest }: { title: string; cards: readonly InboxCard[]; pressing: Pressing; refused: Refused; onAnswer: CardProps["onAnswer"] }) {
  if (!cards.length) return null;
  return (
    <section className="st" aria-label={title}>
      <h2 className="sec">{title}</h2>
      <div className="cds">
        {cards.map((card) => (
          <CardView key={card.id} card={card} pressing={rest.pressing} refused={rest.refused?.card === card.id ? rest.refused.words : null} onAnswer={rest.onAnswer} />
        ))}
      </div>
    </section>
  );
}

/** One step only the reader can do: its title leads where it is done, and a gap they may grant carries Granted. */
function Hand({ hand, onGrant, busy }: { hand: InboxHand; onGrant: (hand: InboxHand) => void; busy: boolean }) {
  const mark = <StatusMark symbol={hand.symbol} word={hand.word} />;
  const detail = `${hand.word} · ${hand.detail}`;
  // Its key is its anchor: Settings › Starting agents links a gap to `/inbox#gap-12`.
  if (hand.grant === null) return <Row id={hand.key} mark={mark} title={hand.title} detail={detail} {...(hand.href ? { to: hand.href } : {})} />;
  return (
    <Row
      id={hand.key}
      mark={mark}
      title={hand.href ? <Link to={hand.href}>{hand.title}</Link> : hand.title}
      detail={detail}
      end={
        <Button quiet label={`Granted: ${hand.title}`} onPress={() => onGrant(hand)} disabled={busy}>
          Granted
        </Button>
      }
    />
  );
}

/**
 * Inbox (#7180): only what waits on the reader. Plans waiting for a yes, the other decisions, then the steps only their
 * hands can do: an agent waiting on them, a gap only they can grant, a `[human]` issue of theirs. A section with nothing
 * in it is not drawn, and answered cards are one quiet link at the foot. A yes that starts or queues a build lands on its
 * row of the Queue; any other answer folds its card away and says what came of it.
 */
export function InboxPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { data, isError } = useQuery(queryOf<InboxData>(INBOX_READ));
  const [pressing, setPressing] = useState<Pressing>(null);
  const [granting, setGranting] = useState<number | null>(null);
  const [refused, setRefused] = useState<Refused>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const ready = data !== undefined;
  const busy = pressing !== null || granting !== null;

  useEffect(() => {
    document.title = "Inbox · Frapp Console";
  }, []);
  // A link to one card (`/inbox#card-12`, from the Roadmap, the Queue or the Agents page) lands on that card.
  useEffect(() => {
    if (!ready || !hash) return;
    let id = hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // A hand-edited or cut-off link: look for it as written, and draw the page either way.
    }
    const found = document.getElementById(id);
    // jsdom has no layout, so a spec has nothing to scroll.
    if (found && typeof found.scrollIntoView === "function") found.scrollIntoView({ block: "start" });
  }, [hash, ready]);

  /** What was pressed, read back: the Inbox and the sidebar's count. */
  const reread = () => Promise.all([client.invalidateQueries({ queryKey: INBOX_READ.key }), client.invalidateQueries({ queryKey: SHELL_READ.key })]);

  const answer = async (card: InboxCard, chosen: number | "text", fields: Record<string, string>) => {
    if (busy) return;
    setPressing({ card: card.id, answer: chosen });
    setRefused(null);
    setProblem(null);
    setNotice(null);
    let said: InboxAnswer | null = null;
    let status = 0;
    try {
      const response = await postForm(`${INBOX_PATH}/${card.id}/answer`, fields);
      status = response.status;
      said = (await response.json().catch(() => null)) as InboxAnswer | null;
    } catch {
      said = { problem: "The console did not answer." };
    }
    if (said && "href" in said) {
      // The Queue is read afresh when it opens, so the row the build became is there to mark.
      client.removeQueries({ queryKey: QUEUE_READ.key });
      await reread();
      setPressing(null);
      void navigate(said.href);
      return;
    }
    if (said && "notice" in said) setNotice(said.notice);
    else setRefused({ card: card.id, words: said && "problem" in said ? said.problem : `The console answered ${status}.` });
    await reread();
    // A refusal because the card is no longer open (a newer plan replaced it, or it was built meanwhile) folds the card
    // away on the read: the reason is then said at the top of the page, so the press never ends in silence.
    const now = client.getQueryData<InboxData>(INBOX_READ.key);
    const words = said && "problem" in said ? said.problem : null;
    if (words && now && ![...now.plans, ...now.decisions].some((one) => one.id === card.id)) setProblem(`Not done. ${words}`);
    setPressing(null);
  };

  const grant = async (hand: InboxHand) => {
    if (busy || hand.grant === null) return;
    setGranting(hand.grant);
    setProblem(null);
    setNotice(null);
    try {
      const response = await postForm(`${INBOX_PATH}/gaps/${hand.grant}/granted`);
      const said = (await response.json().catch(() => null)) as InboxAnswer | null;
      if (response.ok && said && "notice" in said) setNotice(said.notice);
      else setProblem(`Not marked granted. ${said && "problem" in said ? said.problem : `The console answered ${response.status}.`}`);
    } catch {
      setProblem("Not marked granted. The console did not answer.");
    }
    await reread();
    setGranting(null);
  };

  return (
    <>
      <PageHeader title="Inbox" />
      <div className="col">
        {isError ? (
          <p className="note" role="alert">
            The console did not answer. Open the page again.
          </p>
        ) : null}
        {problem ? (
          <p className="note bad" role="alert">
            {problem}
          </p>
        ) : null}
        {notice ? (
          <p className="note" role="status">
            {notice}
          </p>
        ) : null}
        {data ? (
          <>
            <Cards title={data.words.plans} cards={data.plans} pressing={pressing} refused={refused} onAnswer={(card, chosen, fields) => void answer(card, chosen, fields)} />
            <Cards title={data.words.decisions} cards={data.decisions} pressing={pressing} refused={refused} onAnswer={(card, chosen, fields) => void answer(card, chosen, fields)} />
            <Section title={data.words.hands}>
              {data.hands.map((hand) => (
                <Hand key={hand.key} hand={hand} onGrant={(one) => void grant(one)} busy={busy} />
              ))}
            </Section>
            {data.answered > 0 ? (
              <p className="foot">
                <Link to={ANSWERED_PATH}>{data.words.answered}</Link>
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}

/** Answered (#7180): the newest answered cards, one row each, each leading to its issue. Back returns to the Inbox. */
export function AnsweredPage() {
  const { data, isError } = useQuery(queryOf<AnsweredData>(ANSWERED_READ));
  useEffect(() => {
    document.title = "Answered · Frapp Console";
  }, []);
  return (
    <>
      <PageHeader title={data?.title ?? ""}>
        <LinkButton to={INBOX_PATH} quiet>
          Back to Inbox
        </LinkButton>
      </PageHeader>
      <div className="col">
        {isError ? (
          <p className="note" role="alert">
            The console did not answer. Open the page again.
          </p>
        ) : null}
        {data && data.total > data.cards.length ? (
          <p className="note">
            The newest {data.cards.length} of {data.total}.
          </p>
        ) : null}
        {data?.cards.length ? (
          <div className="grp">
            {data.cards.map((card) => (
              <Row key={card.id} mark={<StatusMark symbol="ok" word={data.title} />} title={card.question} detail={`${card.answer} · ${card.detail}`} to={card.issueHref} />
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}
