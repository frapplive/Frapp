import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

import { answerOf, postForm, ReadFailed } from "../api.js";
import { useBack } from "../back.js";
import { CopyButton } from "../kit/copy.js";
import { Face } from "../kit/face.js";
import { Failed } from "../kit/failed.js";
import { FilterPanel, useFilterPanel } from "../kit/filter-panel.js";
import { Icon } from "../kit/icon.js";
import { Menu } from "../kit/menu.js";
import { NO_ANSWER, TIMED_OUT, usePress, type Outcome } from "../kit/press.js";
import { StatusMark } from "../kit/status-mark.js";
import { useLanded } from "../landed.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import {
  callIn,
  callPageHref,
  callQuery,
  callRead,
  CALLS_HREF,
  gatewayHref,
  gatewayRead,
  type CallData,
  type CallLine,
  type CallQuery,
  type CallRow,
  type GatewayAnswer,
  type GatewayData,
} from "../routes.js";
import { Notice } from "../kit/notice.js";

/** Every read of the gateway starts with this key, so ending a connection refetches the page and any call opened on it. */
const GATEWAY_KEY = ["gateway"];


// ── The gateway ──────────────────────────────────────────────────────────────

/** The filter panel: a number to narrow by, then a chip for each person, connection, tool and outcome the log can hold. */
function Filters({ query, data, id }: { query: CallQuery; data: GatewayData; id: string }) {
  const navigate = useNavigate();
  const [issue, setIssue] = useState(data.issue);
  const show = (event: FormEvent) => {
    event.preventDefault();
    void navigate(gatewayHref(query, { issue: issue.replace(/^#/, "").trim() || null }));
  };
  return (
    <FilterPanel id={id} label="Filter calls" groups={data.filters}>
      <form className="fg" onSubmit={show}>
        <label className="lb" htmlFor={`${id}-issue`}>
          Issue or pull request
        </label>
        <span className="gwi">
          <span className="fld">
            <input id={`${id}-issue`} inputMode="numeric" pattern="#?[0-9]{1,9}" placeholder="Number" autoComplete="off" value={issue} onChange={(event) => setIssue(event.target.value)} />
          </span>
          <button type="submit" className="btn gh">
            Show
          </button>
        </span>
      </form>
    </FilterPanel>
  );
}

/** One call in the log: closed, its line; opened, everything recorded about it, read the first time it opens. */
function CallRowView({ row }: { row: CallRow }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="gwc" id={`call-${row.id}`} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="gwl">
        <span className="mu num el">{row.when}</span>
        {row.who ? (
          <span className="gww" title={row.who.title}>
            <Face name={row.who.label} square />
            <span className="el">{row.who.label}</span>
          </span>
        ) : (
          <span className="mu el">Not signed in</span>
        )}
        <span className={`mono el${row.tool ? "" : " mu"}`}>{row.what}</span>
        {row.about ? (
          <span className={`mono el gwa${row.about.working ? " mu" : ""}`} title={row.about.working ? "The issue it was working on" : undefined}>
            #{row.about.number}
          </span>
        ) : (
          <span className="mu gwa">None</span>
        )}
        <span className="gwo">
          <StatusMark symbol={row.symbol} word={row.word} />
          <span className={`el${row.ok ? " mu" : ""}`}>{row.word}</span>
        </span>
        <span className="mu num gwm">{row.ms}</span>
      </summary>
      {open ? <CallOpened id={row.id} /> : null}
    </details>
  );
}

/** What a row opens to. While it is read the row says so; a failed read leaves the link to the call's own page. */
function CallOpened({ id }: { id: number }) {
  const { data, isError } = useQuery(queryOf<CallData>(callRead(callPageHref(id))));
  return (
    <div className="gwd">
      {data ? (
        <CallFacts data={data} own={false} />
      ) : (
        <p className="note">
          {isError ? "The console did not answer. " : "Reading what was recorded… "}
          <Link to={callPageHref(id)}>Everything recorded for this call</Link>
        </p>
      )}
    </div>
  );
}

/**
 * The MCP gateway (#7403): the address a Claude account is given, today's counts, the tools, the accounts connected,
 * and the log of every call. Each filter is an address, so Back undoes it. The newest page follows the log as calls are
 * made (the `calls` fact, at most once a second); a row opens in place.
 */
export function GatewayPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const query = callQuery(search);
  const { data, isError } = useQuery(queryOf<GatewayData>(gatewayRead(search)));
  const filter = useFilterPanel();
  // Ending a connection is a press of its own (kit/press.tsx, #7647): its toast says how it ended, and the rest of the page stays live.
  const press = usePress();
  const endKey = (id: number) => `end-connection-${id}`;
  // A form sent without the app (End this connection) lands here with its line.
  const landed = useLanded();
  // Pause holds the newest page's rows still while a busy log keeps moving (#7403); Resume shows the newest again. A new
  // filter or page lets go of what was held.
  const [held, setHeld] = useState<{ at: string; rows: GatewayData["calls"]["rows"] } | null>(null);
  const at = search.toString();
  const holding = held?.at === at ? held : null;
  // How many calls came in since the rows were held: those on the newest page above the first one held.
  const fresh = holding && data ? data.calls.rows.filter((row) => row.id > (holding.rows[0]?.id ?? 0)).length : 0;

  useEffect(() => {
    document.title = "MCP gateway · Frapp Console";
  }, []);

  /** End this connection: sent at once, the page read again behind it, and the server's notice or problem said in its toast. */
  const end = (id: number, label: string) =>
    void press.run(endKey(id), `End the connection of ${label}`, async (signal): Promise<Outcome> => {
      try {
        const answer = await answerOf<GatewayAnswer>(await postForm(`/settings/connections/${id}/end`, {}, signal));
        return "problem" in answer ? { ok: false, words: answer.problem } : { ok: true, words: answer.notice };
      } catch {
        return { ok: false, words: signal.aborted ? TIMED_OUT : NO_ANSWER };
      } finally {
        void client.invalidateQueries({ queryKey: GATEWAY_KEY });
      }
    });

  return (
    <>
      <header className="hd">
        <h1>MCP gateway</h1>
        {data ? (
          <span className="gwh">
            <span className="chip mono el" title="The address a Claude account is given">
              {data.address.replace(/^https?:\/\//, "")}
            </span>
            <CopyButton text={data.address} label="Copy the address" />
          </span>
        ) : null}
        <span className="fx" />
      </header>
      <div className="col gw">
        <Failed failed={isError} />
        <Notice line={landed ? { bad: landed.kind === "bad", words: landed.words } : null} />
        {data ? (
          <>
            <div className="gwt">
              {data.tiles.map((tile) => (
                <div className="gwtile" key={tile.label}>
                  <div className="mt">{tile.label}</div>
                  <div className="big num">{tile.value}</div>
                </div>
              ))}
            </div>
            <div className="gwg">
              <section className="st" aria-label="Tools">
                <h2 className="sec">
                  Tools <span className="n">{data.tools.length}</span>
                  <span className="fa sm tail">Calls today</span>
                </h2>
                <div className="grp">
                  {data.tools.map((tool) => (
                    <Link key={tool.name} to={tool.href} className="gwtl" aria-label={`${tool.name}: its calls`}>
                      <span className="mono el">{tool.name}</span>
                      <span className="mu el gwtw">{tool.title}</span>
                      <span className="fa gwtk">{tool.kind}</span>
                      <span className="num">{tool.today}</span>
                    </Link>
                  ))}
                </div>
              </section>
              <section className="st" aria-label="Claude accounts">
                <h2 className="sec">
                  Claude accounts <span className="n">{data.connections.length}</span>
                </h2>
                <div className="grp">
                  {data.connections.length ? (
                    data.connections.map((connection) => (
                      <div className="r" key={connection.id}>
                        <Face name={connection.label} square />
                        <span className="bx">
                          <span className="tt el">{connection.label}</span>
                          <span className="mt el">{connection.detail}</span>
                        </span>
                        <Menu
                          label={`More for ${connection.label}`}
                          items={[
                            { label: "Its calls", onPress: () => void navigate(connection.callsHref) },
                            ...(connection.mayEnd ? [{ label: "End this connection", onPress: () => end(connection.id, connection.label), disabled: press.pending(endKey(connection.id)) }] : []),
                          ]}
                        />
                      </div>
                    ))
                  ) : (
                    <div className="r">
                      <span className="mt">No Claude account is connected.</span>
                    </div>
                  )}
                </div>
              </section>
            </div>
            <section className="st" id="calls" aria-label={data.calls.title}>
              <h2 className="sec">
                {data.calls.title} <span className="n">{data.calls.total}</span>
                <span className="tail gwst">
                  {data.calls.tail ? <span className="fa sm">{data.calls.tail}</span> : null}
                  {data.calls.newestHref ? <Link to={data.calls.newestHref}>Newest</Link> : null}
                  {data.calls.newestHref ? null : holding ? (
                    <button type="button" className="btn gh" onClick={() => setHeld(null)}>
                      {fresh ? `Resume · ${fresh === data.calls.rows.length ? `${fresh}+` : fresh} new` : "Resume"}
                    </button>
                  ) : (
                    <button type="button" className="btn gh" onClick={() => setHeld({ at, rows: data.calls.rows })}>
                      Pause
                    </button>
                  )}
                  <button type="button" className={`btn gh${filter.open ? " on" : ""}`} aria-expanded={filter.open} aria-controls={filter.id} onClick={filter.toggle}>
                    <Icon name="filter" />
                    Filter
                  </button>
                </span>
              </h2>
              {filter.open ? <Filters key={data.issue} query={query} data={data} id={filter.id} /> : null}
              {data.chips.length ? (
                <div className="ivc">
                  {data.chips.map((chip) => (
                    <Link key={chip.href} to={chip.href} className="chip on" aria-label={`Remove the filter ${chip.label}`}>
                      {chip.label}
                      <span aria-hidden="true">×</span>
                    </Link>
                  ))}
                  <span className="fx" />
                  {data.clearHref ? <Link to={data.clearHref}>Clear filters</Link> : null}
                </div>
              ) : null}
              <div className="gwlog">
                <div className="gwl gwth" aria-hidden="true">
                  <span>When</span>
                  <span>Connection</span>
                  <span>{data.calls.title === "Requests" ? "Request" : "Tool"}</span>
                  <span className="gwa">About</span>
                  <span className="gwo">Outcome</span>
                  <span className="gwm">Took</span>
                </div>
                <div className="grp">
                  {(holding?.rows ?? data.calls.rows).length ? (
                    (holding?.rows ?? data.calls.rows).map((row) => <CallRowView key={row.id} row={row} />)
                  ) : (
                    <div className="r">
                      <span className="mt">{data.calls.empty}</span>
                    </div>
                  )}
                </div>
              </div>
              {data.calls.olderHref ? (
                <div className="gwmore">
                  <Link to={data.calls.olderHref} className="btn gh">
                    Older
                  </Link>
                </div>
              ) : null}
            </section>
            <p className="note">{data.note}</p>
          </>
        ) : null}
      </div>
    </>
  );
}

// ── One call ─────────────────────────────────────────────────────────────────

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

/** A call as a line among its session's: on its own page the call itself is marked, not a link. */
function Neighbour({ call, here = false }: { call: CallLine; here?: boolean }) {
  const inner = (
    <>
      <span className="mu num el">{call.when}</span>
      <span className={`mono el${call.tool ? "" : " mu"}`}>{call.what}</span>
      <StatusMark symbol={call.symbol} word={call.word} />
      <span className="mu num gwm">{call.ms}</span>
    </>
  );
  return here ? (
    <div className="gwn on" aria-current="true">
      {inner}
    </div>
  ) : (
    <Link to={call.href} className="gwn">
      {inner}
    </Link>
  );
}

/**
 * Everything recorded about one call: its facts with a link to each list it is part of, what it sent and was answered,
 * and the calls around it in its session. The same under an opened row and on the call's own page (`own`).
 */
function CallFacts({ data, own }: { data: CallData; own: boolean }) {
  return (
    <div className="gwf">
      <div className="gws">
        <dl className="gwkv">
          <Fact label="When">{data.at}</Fact>
          <Fact label="Connection">
            {data.connection ? (
              <>
                <span className="gww">
                  <Face name={data.connection.label} square />
                  <span>{data.connection.label}</span>
                </span>
                <span className="mu">for {data.connection.login}</span>
                {data.connection.callsHref ? <Link to={data.connection.callsHref}>Its calls</Link> : null}
              </>
            ) : (
              <span className="mu">Not signed in</span>
            )}
          </Fact>
          {data.session ? (
            <Fact label="Session">
              <span>{data.session.client}</span>
              {data.session.protocol ? <span className="mu">{data.session.protocol}</span> : null}
              {data.session.began ? <span className="mu">{data.session.began}</span> : null}
              <Link to={data.session.callsHref}>{"This session's calls"}</Link>
            </Fact>
          ) : null}
          <Fact label="Request">
            <span className="mono">{data.request.method}</span>
            {data.request.tool ? (
              <Link to={data.request.tool.href} className="mono" aria-label={`${data.request.tool.name}: its calls`}>
                {data.request.tool.name}
              </Link>
            ) : null}
            {data.request.rpcId ? <span className="mu">{data.request.rpcId}</span> : null}
          </Fact>
          {data.about || data.workingOn ? (
            <Fact label="About">
              {data.about ? (
                <Link to={data.about.href} className="mono">
                  #{data.about.number}
                </Link>
              ) : null}
              {data.workingOn ? (
                <span className="mu">
                  while working on{" "}
                  <Link to={data.workingOn.href} className="mono">
                    #{data.workingOn.number}
                  </Link>
                </span>
              ) : null}
            </Fact>
          ) : null}
          <Fact label="Outcome">
            <span className="gwo">
              <StatusMark symbol={data.symbol} word={data.word} />
              <span>{data.word}</span>
            </span>
            {data.status ? <span className="mu">{data.status}</span> : null}
          </Fact>
          {data.error ? (
            <Fact label="Error">
              <span className="mono gwwr">{data.error}</span>
            </Fact>
          ) : null}
          <Fact label="Took">
            <span>{data.ms}</span>
            {data.parts.map((part) => (
              <span className="mu" key={part}>
                {part}
              </span>
            ))}
          </Fact>
          {data.sizes.length ? (
            <Fact label="Size">
              {data.sizes.map((size) => (
                <span key={size}>{size}</span>
              ))}
            </Fact>
          ) : null}
          {data.source || data.userAgent ? (
            <Fact label="From">
              {data.source ? <span className="mono">{data.source}</span> : null}
              {data.userAgent ? <span className="mu gwwr">{data.userAgent}</span> : null}
            </Fact>
          ) : null}
          {own ? null : (
            <Fact label="Call">
              <Link to={data.href} className="mono" aria-label={`Call ${data.number} on its own page`}>
                {data.number}
              </Link>
            </Fact>
          )}
        </dl>
        {data.before.length + data.after.length ? (
          <section className="st" aria-label="Around it in this session">
            <h3 className="sec">Around it in this session</h3>
            <div className="grp">
              {data.before.map((call) => (
                <Neighbour key={call.id} call={call} />
              ))}
              <Neighbour call={data} here />
              {data.after.map((call) => (
                <Neighbour key={call.id} call={call} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
      <div className="gws">
        {data.payloads.map((payload) => (
          <section className="st" key={payload.title} aria-label={payload.title}>
            <h3 className="sec">
              {payload.title}
              {payload.size ? <span className="n">{payload.size}</span> : null}
              {payload.cut ? <span className="n">{payload.cut}</span> : null}
              <span className="tail">
                <CopyButton text={payload.text} label={`Copy what it ${payload.title === "Sent" ? "sent" : "was answered"}`} />
              </span>
            </h3>
            <pre className="gwp" tabIndex={0}>
              {payload.text}
            </pre>
          </section>
        ))}
        {data.gone ? <p className="note">{data.gone}</p> : null}
      </div>
    </div>
  );
}

/**
 * One call on a page of its own (#7403): the address an agent's `get_call` answer and a neighbour's line lead to. Back
 * returns to where the person came from, or to the log when they opened it from outside.
 */
export function CallPage() {
  const { pathname } = useLocation();
  const id = callIn(pathname) ?? 0;
  const { data, isError, error } = useQuery(queryOf<CallData>(callRead(callPageHref(id))));
  const back = useBack(CALLS_HREF);
  const missing = error instanceof ReadFailed && error.status === 404;

  useEffect(() => {
    document.title = `Call ${data?.number ?? id} · Frapp Console`;
  }, [data, id]);

  return (
    <>
      <header className="hd">
        <button type="button" className="ib" onClick={back} aria-label="Back" title="Back">
          <Icon name="back" />
        </button>
        <h1 className={data?.tool ? "mono" : undefined}>{data ? data.title : missing ? "No such call" : `Call ${id}`}</h1>
        {data ? (
          <span className="chip mono" title="This call's number in the log">
            {data.number}
          </span>
        ) : null}
        <span className="fx" />
      </header>
      <div className="col gw">
        {missing ? (
          <p className="note">
            The log has no call {id}. <Link to={CALLS_HREF}>Open the log</Link>
          </p>
        ) : (
          <Failed failed={isError} />
        )}
        {data ? (
          <div className="grp gwd">
            <CallFacts data={data} own />
          </div>
        ) : null}
      </div>
    </>
  );
}
