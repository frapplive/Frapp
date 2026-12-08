import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import { postForm } from "../api.js";
import { Button, LinkButton } from "../kit/button.js";
import { CardView, useCardAnswer, type CardProps, type Pressing, type Refused } from "../kit/card.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { ANSWERED_PATH, ANSWERED_READ, INBOX_PATH, INBOX_READ, SHELL_READ, type AnsweredData, type InboxAnswer, type InboxCard, type InboxData, type InboxHand } from "../routes.js";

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
  const { hash } = useLocation();
  const { data, isError } = useQuery(queryOf<InboxData>(INBOX_READ));
  const [granting, setGranting] = useState<number | null>(null);
  /** What was pressed, read back: the Inbox and the sidebar's count. */
  const reread = () => Promise.all([client.invalidateQueries({ queryKey: INBOX_READ.key }), client.invalidateQueries({ queryKey: SHELL_READ.key })]);
  const { pressing, refused, problem, notice, setProblem, setNotice, answer } = useCardAnswer({
    reread,
    stillShown: (id) => {
      const now = client.getQueryData<InboxData>(INBOX_READ.key);
      return !now || [...now.plans, ...now.decisions].some((one) => one.id === id);
    },
  });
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
