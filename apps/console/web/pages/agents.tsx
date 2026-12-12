import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { postForm, ReadFailed } from "../api.js";
import { useBack } from "../back.js";
import { Button, LinkButton } from "../kit/button.js";
import { CardView, useCardAnswer } from "../kit/card.js";
import { confirmed, usePress, type Outcome } from "../kit/press.js";
import { Menu } from "../kit/menu.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import {
  agentRead,
  agentsHref,
  agentsRead,
  agentsView,
  AGENTS_AT_WORK_PATH,
  GATEWAY_PATH,
  SHELL_READ,
  type AgentData,
  type AgentsAtWorkData,
  type AgentsGroup,
  type AgentsRow,
  type MessageAnswer,
} from "../routes.js";

/** How often an open Agents page reads itself again with nothing announced: an agent that stops calling goes from Working to quiet by the clock alone (facts.ts `LIVE_MINUTES`), as the sidebar's read does. */
const QUIET_CHECK_MS = 60_000;

function AgentRowView({ row }: { row: AgentsRow }) {
  return (
    <Row
      to={row.href}
      mark={<StatusMark symbol={row.symbol} word={row.words} />}
      title={row.named ? row.title : <span className="mu">{row.title}</span>}
      detail={row.detail}
      end={row.number === null ? undefined : <span className="mono mu">#{row.number}</span>}
    />
  );
}

/** One group: its title, its count and its link, then its rows, or the words for none. A folded group opens in place. */
function Group({ group }: { group: AgentsGroup }) {
  const rows = group.rows.length ? (
    group.rows.map((row) => <AgentRowView key={row.id} row={row} />)
  ) : (
    <div className="r">
      <span className="mt">{group.empty}</span>
    </div>
  );
  if (group.folded) {
    return (
      <details className="st agf" aria-label={group.title}>
        <summary className="sec">
          {group.title} <span className="n">{group.rows.length}</span>
        </summary>
        <div className="grp">{rows}</div>
      </details>
    );
  }
  return (
    <section className="st" aria-label={group.title}>
      <h2 className="sec">
        {group.title}
        <span className="n">{group.rows.length}</span>
        {group.link ? (
          <Link to={group.link.href} className="tail">
            {group.link.label}
          </Link>
        ) : null}
      </h2>
      <div className="grp">{rows}</div>
    </section>
  );
}

/**
 * Agents (#7402): what each agent is doing. "What needs to happen" groups the rows by what needs to happen next (what
 * waits on a person, what is working, what is stuck, and, folded, what finished today); "By epic" puts the unfinished
 * ones under the epic each works for. Both are addresses, so Back steps through them. A row opens its agent's page, or
 * its plan's card on Work while that waits for a yes. The Claude accounts are Health › Agents', not this page's.
 */
export function AgentsAtWorkPage() {
  const [search] = useSearchParams();
  const view = agentsView(search.get("view"));
  const { data, isError } = useQuery({
    ...queryOf<AgentsAtWorkData>(agentsRead(search)),
    refetchInterval: QUIET_CHECK_MS,
  });
  useEffect(() => {
    document.title = "Agents · Frapp Console";
  }, []);
  return (
    <>
      <PageHeader
        title="Agents"
        tabs={[
          { label: "What needs to happen", to: agentsHref("groups") },
          { label: "By epic", to: agentsHref("epic") },
        ]}
        current={agentsHref(view)}
      >
        <LinkButton to={GATEWAY_PATH} quiet>
          MCP gateway
        </LinkButton>
      </PageHeader>
      <div className="col">
        {isError ? (
          <p className="note" role="alert">
            The console did not answer. Open the page again.
          </p>
        ) : null}
        {data?.groups.map((group) => (
          <Group key={group.key} group={group} />
        ))}
      </div>
    </>
  );
}

/** The box a person writes to the agent in. Ctrl or Cmd+Enter sends; a press sends once, and what was refused stays typed. */
function MessageBox({ data }: { data: AgentData }) {
  const client = useQueryClient();
  const [text, setText] = useState("");
  const press = usePress();
  const key = `message-${data.id}`;
  const sending = press.pending(key);
  const [said, setSaid] = useState<Exclude<MessageAnswer, { again: true }> | null>(null);
  const send = async () => {
    if (!text.trim()) return;
    setSaid(null);
    // Said in place, beside the box, so it is a quiet press: no toast, and nothing else waits on it.
    const outcome = await press.run(
      key,
      `Message to ${data.account}`,
      async (signal): Promise<Outcome> => {
        let answer: MessageAnswer;
        // Not confirmed either way (#7787): what was typed stays, in case it has to be sent again.
        let keep = false;
        try {
          const response = await postForm(`${AGENTS_AT_WORK_PATH}/${data.id}/message`, { text }, signal);
          answer = ((await response.json().catch(() => null)) as MessageAnswer | null) ?? {
            problem: `The console answered ${response.status}.`,
          };
        } catch {
          // No answer: settled by the press's one-time value (#7787), and said as not sent only once that confirms it.
          const settled = await confirmed(signal);
          keep = settled.ok && settled.unconfirmed === true;
          answer = settled.ok ? { notice: settled.words ?? "Message sent" } : { problem: settled.words };
        }
        // The same press received twice was sent once: the first answer stands.
        if ("again" in answer) answer = { notice: "Message already sent" };
        if ("notice" in answer && !keep) setText("");
        void client.invalidateQueries({ queryKey: agentRead(new URLSearchParams(), `${AGENTS_AT_WORK_PATH}/${data.id}`).key });
        void client.invalidateQueries({ queryKey: SHELL_READ.key });
        return "notice" in answer ? { ok: true, words: answer.notice } : { ok: false, words: answer.problem };
      },
      { quiet: true },
    );
    if (outcome) setSaid(outcome.ok ? { notice: outcome.words ?? "" } : { problem: outcome.words });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };
  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void send();
    }
  };
  return (
    <form className="amf" onSubmit={submit}>
      <textarea
        className="ta"
        rows={3}
        required
        maxLength={data.textMost}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={keys}
        placeholder={`Message ${data.account}`}
        aria-label={`Message ${data.account}`}
      />
      <div className="amb">
        {said ? (
          <span className={`note${"problem" in said ? " bad" : ""}`} role={"problem" in said ? "alert" : "status"}>
            {"problem" in said ? `Not sent. ${said.problem}` : said.notice}
          </span>
        ) : null}
        <span className="fx" />
        <Button type="submit" pending={sending}>
          {sending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}

/**
 * One agent's page (#7402). What it told the console and did: its plan's card while that waits for a yes (answered here,
 * as on Work), one thread of its notes and messages with a box to write to it, its newest calls, its state, what it
 * works on, the sessions before it on the same work, and its details. Its own Claude link opens only for its account, so
 * it is a menu item that says so.
 */
export function AgentPage() {
  const { id = "" } = useParams();
  // Keyed by its agent: moving to another agent's page starts with an empty box, no card draft and no line from the last
  // one, so nothing typed for one agent can be sent to another.
  return <AgentView key={id} id={id} />;
}

function AgentView({ id }: { id: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const read = agentRead(new URLSearchParams(), `${AGENTS_AT_WORK_PATH}/${id}`);
  const { data, error } = useQuery({
    ...queryOf<AgentData>(read),
    refetchInterval: QUIET_CHECK_MS,
  });
  const back = useBack(AGENTS_AT_WORK_PATH);
  const reread = () => Promise.all([client.invalidateQueries({ queryKey: read.key }), client.invalidateQueries({ queryKey: SHELL_READ.key })]);
  const { chosen, refused, answer } = useCardAnswer({ reread });
  const missing = error instanceof ReadFailed && error.status === 404;
  useEffect(() => {
    document.title = `${data ? `${data.account} · ${data.title}` : missing ? "No such agent" : "Agent"} · Frapp Console`;
  }, [data, missing]);

  const header = (
    <PageHeader title={data?.title ?? (missing ? "No such agent" : "")}>
      {data?.number !== null && data?.number !== undefined ? <span className="mono mu">#{data.number}</span> : null}
      <button type="button" className="btn gh" onClick={back}>
        Back
      </button>
      {data ? (
        <Menu
          label="More for this agent"
          items={[
            {
              label: "Its calls in the log",
              onPress: () => void navigate(data.callsHref),
            },
            ...(data.sessionLink
              ? [
                  {
                    label: `Open in Claude, as ${data.account} (new tab)`,
                    onPress: () => window.open(data.sessionLink ?? "", "_blank", "noopener,noreferrer"),
                  },
                ]
              : []),
          ]}
        />
      ) : null}
    </PageHeader>
  );
  if (!data) {
    return (
      <>
        {header}
        <div className="col">
          {error ? (
            <p className="note" role="alert">
              {missing ? "The console knows no agent at this address." : "The console did not answer. Open the page again."}
            </p>
          ) : null}
        </div>
      </>
    );
  }
  return (
    <>
      {header}
      <div className="col">
        <div className="g21">
          <div className="stack">
            {data.card ? (
              <CardView
                key={data.card.id}
                card={data.card}
                pending={chosen.get(data.card.id) ?? null}
                refused={refused.get(data.card.id) ?? null}
                onAnswer={(card, chosen, fields) => void answer(card, chosen, fields)}
              />
            ) : null}
            <section className="st" id="talk" aria-label="Notes and messages">
              <h2 className="sec">
                Notes and messages
                {data.thread.length ? <span className="n">{data.thread.length}</span> : null}
              </h2>
              <div className="grp">
                {data.thread.map((entry) => (
                  <article className="atk" key={entry.key}>
                    <div className="atb">
                      <span className="tt">{entry.by}</span>
                      <span className="chip">{entry.chip}</span>
                      {entry.issue ? (
                        <Link to={entry.issue.href} className="mono mu">
                          #{entry.issue.number}
                        </Link>
                      ) : null}
                      {entry.heard ? <StatusMark symbol={entry.heard.symbol} word={entry.heard.word} /> : null}
                      <time className="fa" dateTime={entry.at}>
                        {entry.when}
                      </time>
                    </div>
                    {/* The console's own Markdown: built from escaped text and a fixed set of tags (src/http/markdown.ts). */}
                    <div className="md" dangerouslySetInnerHTML={{ __html: entry.html }} />
                  </article>
                ))}
                <MessageBox data={data} />
              </div>
            </section>
            <section className="st" aria-label="Calls">
              <h2 className="sec">
                Calls<span className="n">{data.calls.total}</span>
                <Link className="tail" to={data.callsHref}>
                  {data.calls.link}
                </Link>
              </h2>
              <div className="grp">
                {data.calls.rows.length ? (
                  data.calls.rows.map((call) => (
                    <div className="r acl" key={call.id}>
                      <StatusMark symbol={call.symbol} word={call.word} />
                      <span className="mono el">{call.tool}</span>
                      {call.about ? (
                        <Link to={call.about.href} className="mono mu">
                          #{call.about.number}
                        </Link>
                      ) : null}
                      <span className="fx" />
                      <span className="fa">{call.when}</span>
                    </div>
                  ))
                ) : (
                  <div className="r">
                    <span className="mt">No calls yet.</span>
                  </div>
                )}
              </div>
            </section>
          </div>
          <div className="stack">
            <section className="st" aria-label="State">
              <h2 className="sec">State</h2>
              <div className="grp">
                <Row mark={<StatusMark symbol={data.state.symbol} word={data.state.words} />} title={data.state.words} detail={data.state.lastCall} />
              </div>
            </section>
            <section className="st" aria-label="Working on">
              <h2 className="sec">Working on</h2>
              <div className="grp">
                {data.work.map((one) => (
                  <Row key={one.number} to={one.href} mark={<StatusMark symbol={one.symbol} word={one.word} />} title={one.title} end={<span className="mono mu">#{one.number}</span>} />
                ))}
                {data.workEmpty ? (
                  <div className="r">
                    <span className="mt">{data.workEmpty}</span>
                  </div>
                ) : null}
              </div>
            </section>
            {data.earlier.length ? (
              <section className="st" aria-label="Before it on this work">
                <h2 className="sec">
                  Before it on this work
                  <span className="n">{data.earlier.length}</span>
                </h2>
                <div className="grp">
                  {data.earlier.map((one) => (
                    <Row key={one.id} to={one.href} mark={<StatusMark symbol={one.symbol} word={one.words} />} title={one.words} end={<span className="fa">{one.when}</span>} />
                  ))}
                </div>
              </section>
            ) : null}
            <section className="st" aria-label="Details">
              <h2 className="sec">Details</h2>
              <dl className="grp akv">
                {data.details.map((one) => (
                  <div key={one.label}>
                    <dt>{one.label}</dt>
                    <dd className={one.mono ? "mono el" : "el"} title={one.value}>
                      {one.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
