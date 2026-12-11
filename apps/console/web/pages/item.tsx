import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";

import { answerOf, postForm, ReadFailed } from "../api.js";
import { useBack } from "../back.js";
import { Button, LinkButton } from "../kit/button.js";
import { Face } from "../kit/face.js";
import { Failed } from "../kit/failed.js";
import { Icon } from "../kit/icon.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { PressChip } from "../kit/press-chip.js";
import { StatusMark } from "../kit/status-mark.js";
import { useLanded } from "../landed.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import {
  commentsRead,
  issuesHref,
  itemIn,
  itemRead,
  SHELL_READ,
  stallReleasePath,
  WORK_PATH,
  type CommentsData,
  type FixAnswer,
  type ItemAnswer,
  type ItemData,
  type ItemDetail,
  type ItemFix,
  type ItemPress,
  type ItemRow,
  type StartControl,
} from "../routes.js";

/** A line the page says in place: how a press ended, or why it was not done, with where it went when it went somewhere. */
type Said = { bad: boolean; words: string; link?: { href: string; label: string } } | null;

/** A start held back because an agent is live on it (#6950): who, and the same start to send again with `again`. */
type Confirm = { words: string; fields: Readonly<Record<string, string>> } | null;

/** What a press on this page sends, and what the page does with its answer. */
interface Pressing {
  busy: boolean;
  press(path: string, fields?: Record<string, string>, refused?: string): Promise<void>;
  fix(fix: ItemFix): Promise<void>;
  start(fields: Readonly<Record<string, string>>): Promise<void>;
}

/** Said beside its line when a press landed somewhere else: where it went, as a link. */
function SaidLine({ said }: { said: Said }) {
  if (!said) return null;
  return (
    <p className={`note${said.bad ? " bad" : ""}`} role={said.bad ? "alert" : "status"}>
      {said.words}
      {said.link ? (
        <>
          {" "}
          <Link to={said.link.href}>{said.link.label}</Link>
        </>
      ) : null}
    </p>
  );
}

/** One thing at the end of a row, or beside the Now line. Each says what it does or where it leads. */
function Press({ press, item, pressing }: { press: ItemPress; item: ItemData; pressing: Pressing }) {
  const { busy } = pressing;
  switch (press.kind) {
    case "fix":
      return (
        <Button quiet disabled={busy} label={`${press.fix.label}: #${press.fix.pull}`} onPress={() => void pressing.fix(press.fix)}>
          {press.fix.label}
        </Button>
      );
    case "chip": {
      const again = press.again;
      return (
        <>
          <PressChip chip={press.chip} />
          {again ? (
            <Button quiet disabled={busy} label={`${again.label}: #${again.pull}`} onPress={() => void pressing.fix(again)}>
              {again.label}
            </Button>
          ) : null}
        </>
      );
    }
    case "close":
      return (
        <Button quiet disabled={busy} onPress={() => void pressing.press(`${item.href}/close`, { reason: "completed" }, `#${item.number} was not closed.`)}>
          {press.label}
        </Button>
      );
    case "backlog":
      return press.can ? (
        <Button quiet disabled={busy} onPress={() => void pressing.press(`${item.href}/backlog`, {}, `#${item.number} was not moved.`)}>
          Move to Backlog
        </Button>
      ) : (
        <button type="button" className="btn gh" disabled title={press.why} aria-label={`Move to Backlog: ${press.why}`}>
          Move to Backlog
        </button>
      );
    case "release":
      return (
        <Button quiet disabled={busy} label={`Release #${press.issue}`} onPress={() => void pressing.press(stallReleasePath(press.issue), {}, `#${press.issue} was not released.`)}>
          Release it
        </Button>
      );
    case "investigate":
      return (
        <Button quiet disabled={busy} label={`Investigate #${press.issue}`} onPress={() => void pressing.press(`/issues/${press.issue}/investigate`, { back: item.href }, `#${press.issue} was not investigated.`)}>
          Investigate
        </Button>
      );
    case "link":
      // A place on this page (the Agents section) is a plain jump; anything else opens its page.
      return press.href.startsWith("#") ? (
        <a className="btn gh" href={press.href}>
          {press.label}
        </a>
      ) : (
        <LinkButton quiet to={press.href}>
          {press.label}
        </LinkButton>
      );
    case "words":
      return <span className="fa el">{press.words}</span>;
    case "cancel":
      return (
        <Button quiet disabled={busy} label="Cancel this start in line" onPress={() => void pressing.press(`/queue/${press.row}/cancel`, { back: item.href }, "It was not taken out of the line.")}>
          Cancel
        </Button>
      );
    case "session":
      return (
        <Link to={press.href} className="btn gh">
          Open session
        </Link>
      );
  }
}

function Presses({ presses, item, pressing }: { presses: readonly ItemPress[]; item: ItemData; pressing: Pressing }) {
  if (!presses.length) return null;
  return (
    <span className="ira">
      {presses.map((press, index) => (
        <Press key={`${press.kind}-${index}`} press={press} item={item} pressing={pressing} />
      ))}
    </span>
  );
}

/** One row of the page: its mark, its words, and where it leads or what it ends with. */
function RowView({ row, item, pressing }: { row: ItemRow; item: ItemData; pressing: Pressing }) {
  const id = row.id ?? undefined;
  // A quiet line under the row above it: a fact, and the one press it may carry.
  if (!row.mark) {
    return (
      <div className="r d" id={id}>
        <span className="fx fa">{row.title}</span>
        <Presses presses={row.presses} item={item} pressing={pressing} />
      </div>
    );
  }
  const words = (
    <>
      <span className={`tt${row.detail ? "" : " el"}`}>
        {row.title}
        {row.number !== null ? <span className="mono mu"> #{row.number}</span> : null}
      </span>
      {row.detail ? <span className="mt">{row.detail}</span> : null}
    </>
  );
  const mark = <StatusMark symbol={row.mark.symbol} word={row.mark.word} />;
  if (row.href && !row.presses.length) {
    return (
      <Link to={row.href} className="r" id={id}>
        {mark}
        <span className="bx">{words}</span>
      </Link>
    );
  }
  return (
    <div className="r" id={id}>
      {mark}
      {row.href ? (
        <Link to={row.href} className="bx">
          {words}
        </Link>
      ) : (
        <span className="bx">{words}</span>
      )}
      <Presses presses={row.presses} item={item} pressing={pressing} />
    </div>
  );
}

/** A titled group of rows, with its count and what its header adds. With no rows it says `empty`, or is not drawn. */
function Group({ title, count, tail, rows, empty, item, pressing, id }: { title: string; count?: number | string | null; tail?: ReactNode; rows: readonly ItemRow[]; empty?: string; item: ItemData; pressing: Pressing; id?: string }) {
  if (!rows.length && !empty) return null;
  return (
    <section className="st" aria-label={title} id={id}>
      <h2 className="sec">
        {title}
        {count !== null && count !== undefined ? <span className="n">{count}</span> : null}
        {tail ? <span className="tail">{tail}</span> : null}
      </h2>
      <div className="grp">
        {rows.length ? (
          rows.map((row) => <RowView key={row.key} row={row} item={item} pressing={pressing} />)
        ) : (
          <div className="r">
            <span className="mt">{empty}</span>
          </div>
        )}
      </div>
    </section>
  );
}

/** The Agents section's control: the start menu, the way to set an account up, or what blocks it. */
function StartControlView({ control, pressing }: { control: StartControl; pressing: Pressing }) {
  if (!control) return null;
  if (control.kind === "blocked") {
    return (
      <span className="chip" title={control.all}>
        {control.lead}{" "}
        <Link to={control.first.href} className="mono">
          #{control.first.number}
        </Link>
        {control.rest}
      </span>
    );
  }
  if (control.kind === "setup") {
    return (
      <Link to={control.href} className="btn gh" title={control.why}>
        {control.label}
      </Link>
    );
  }
  return (
    <Menu
      label={control.label}
      text={control.label}
      items={control.choices.map((choice): MenuItem => ({ label: choice.label, disabled: choice.disabled || pressing.busy, onPress: () => void pressing.start(choice.fields) }))}
    />
  );
}

/** One fact in Details. */
function DetailView({ detail, item, pressing }: { detail: ItemDetail; item: ItemData; pressing: Pressing }) {
  switch (detail.kind) {
    case "text":
      return <dd className={detail.faint ? "fa" : undefined}>{detail.value}</dd>;
    case "link":
      return (
        <dd className="el">
          <Link to={detail.href}>{detail.value}</Link>
        </dd>
      );
    case "priority": {
      const priority = item.priority;
      if (!priority) return <dd />;
      return (
        <dd>
          <span className="chip ipk">
            <select
              aria-label={priority.label}
              value={priority.choices.find((choice) => choice.on)?.value ?? ""}
              disabled={pressing.busy}
              onChange={(event) => void pressing.press(`${item.href}/priority`, { priority: event.target.value }, `The priority of #${item.number} was not set.`)}
            >
              {priority.choices.some((choice) => choice.on) ? null : <option value="">{priority.word}</option>}
              {priority.choices.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.word}
                </option>
              ))}
            </select>
          </span>
        </dd>
      );
    }
    case "people":
      return (
        <dd className="mid igap">
          {detail.people.length ? (
            detail.people.map((person) => (
              <span key={person.name} className="mid igap">
                <Face name={person.name} square={person.agent} />
                <span className="el">{person.name}</span>
              </span>
            ))
          ) : (
            <span className="fa">{detail.none}</span>
          )}
        </dd>
      );
    case "mono":
      return (
        <dd className="mono el" title={detail.value}>
          {detail.value}
        </dd>
      );
    case "changes":
      return (
        <dd className="mid igap">
          <span className="mono">
            <span className="add">{detail.added}</span> <span className="del">{detail.removed}</span>
          </span>
          <span className="fa">{detail.files}</span>
        </dd>
      );
    case "chips":
      return (
        <dd className="chips">
          {detail.values.map((value) => (
            <span key={value} className="chip">
              {value}
            </span>
          ))}
        </dd>
      );
  }
}

/** The comments GitHub holds, read on their own so the page draws first, and the box to write one. */
function CommentsView({ item, pressing, draft, setDraft }: { item: ItemData; pressing: Pressing; draft: string; setDraft: (text: string) => void }) {
  const read = commentsRead(item.number);
  const { data, isError } = useQuery({ ...queryOf<CommentsData>(read), enabled: item.comments > 0 });
  const send = () => {
    if (pressing.busy || !draft.trim()) return;
    void pressing.press(`${item.href}/comment`, { text: draft }, "The comment was not added.");
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      send();
    }
  };
  const form = item.write.can ? (
    <form className="amf" onSubmit={submit}>
      <textarea className="ta" rows={3} required maxLength={item.textMost} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={keys} placeholder="Comment" aria-label="Comment" />
      <div className="amb">
        <span className="fx" />
        <Button type="submit" disabled={pressing.busy}>
          Comment
        </Button>
      </div>
    </form>
  ) : null;
  if (item.comments === 0 && !form) return null;
  const said = (words: string) => (
    <div className="r">
      <span className="mt">{words}</span>
    </div>
  );
  return (
    <section className="st" id="comments" aria-label="Comments">
      <h2 className="sec">
        Comments
        {item.comments ? <span className="n">{item.comments}</span> : null}
      </h2>
      <div className="grp">
        {item.comments === 0
          ? null
          : !data
            ? said(isError ? "Comments could not be read just now: the console did not answer." : "Loading comments.")
            : data.problem
              ? said(data.problem)
              : data.rows.map((comment) => (
                  <article className="atk" key={comment.key}>
                    <div className="atb">
                      <Face name={comment.author} />
                      <span className="tt">{comment.author}</span>
                      <time className="fa" title={comment.at}>
                        {comment.when}
                      </time>
                    </div>
                    {/* The console's own Markdown: built from escaped text and a fixed set of tags (src/http/markdown.ts). */}
                    <div className="md" dangerouslySetInnerHTML={{ __html: comment.html }} />
                  </article>
                ))}
        {data?.more ? said(data.more) : null}
        {form}
      </div>
    </section>
  );
}

/** The earliest moment a running mark on the page stops being true, when nothing else happens: the page reads again then. */
function nextLapse(data: ItemData | undefined): number | null {
  if (!data) return null;
  const rows = [...(data.agents?.rows ?? []), ...data.state, ...(data.pulls?.rows ?? [])];
  const times = [data.now?.until, ...rows.map((row) => row.until)].flatMap((until) => (until ? [new Date(until).getTime()] : []));
  return times.length ? Math.min(...times) : null;
}

/**
 * One issue or pull request (#7400; the Item board on the concept canvas): what is happening on it now, its pull
 * requests, its issues, what was written, the agents and their notes, and its comments; beside them its state, its way
 * to a merge, its Agents section and its details. Every word comes from the server (src/http/item-data.ts).
 */
export function ItemPage() {
  const { pathname } = useLocation();
  // Keyed by its address: another item's page starts with an empty comment box and no line from this one.
  return <ItemView key={pathname} path={pathname} />;
}

function ItemView({ path }: { path: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const asked = itemIn(path) ?? { pull: false, number: 0 };
  const read = itemRead(path);
  const { data, error, isError } = useQuery(queryOf<ItemData>(read));
  const back = useBack(asked.pull ? WORK_PATH : issuesHref({}));
  const landed = useLanded();
  const [said, setSaid] = useState<Said>(() => {
    // What New issue said when it gave way to the issue it filed.
    const carried = (location.state as { notice?: string } | null)?.notice;
    return carried ? { bad: false, words: carried } : null;
  });
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const missing = error instanceof ReadFailed && error.status === 404;

  useEffect(() => {
    document.title = `${data ? `#${data.number} ${data.title}` : missing ? "Not found" : `#${asked.number}`} · Frapp Console`;
  }, [data, missing, asked.number]);
  // A link of the other kind ("#6506" names an issue, and it is a pull request) is put right in place.
  useEffect(() => {
    if (data && data.href !== path) void navigate(data.href + location.search, { replace: true, state: location.state });
  }, [data, path, navigate, location.search, location.state]);
  // A running mark lapses with the clock alone, and nothing is announced when an agent goes quiet: read again then.
  const lapse = nextLapse(data);
  useEffect(() => {
    if (lapse === null) return;
    const timer = setTimeout(() => void client.invalidateQueries({ queryKey: read.key }), Math.max(1_000, lapse - Date.now() + 1_000));
    return () => clearTimeout(timer);
  }, [lapse, client, read.key]);

  const reread = () => Promise.all([client.invalidateQueries({ queryKey: read.key }), client.invalidateQueries({ queryKey: SHELL_READ.key })]);
  const pressing: Pressing = {
    busy,
    async press(to, fields = {}, refused = "Not done.") {
      if (busy) return;
      setBusy(true);
      setSaid(null);
      try {
        const answer = await answerOf<ItemAnswer | { ok: true; notice?: string }>(await postForm(to, fields));
        if ("problem" in answer) {
          setSaid({ bad: true, words: `${refused} ${answer.problem}` });
          if ("draft" in answer && answer.draft !== undefined) setDraft(answer.draft);
        } else if ("again" in answer) setSaid({ bad: false, words: "That was already done." });
        else {
          setSaid("notice" in answer && answer.notice ? { bad: false, words: answer.notice } : to.endsWith("/cancel") ? { bad: false, words: "Taken out of the line" } : null);
          if (to.endsWith("/comment")) setDraft("");
        }
      } catch {
        setSaid({ bad: true, words: `${refused} The console did not answer.` });
      }
      await reread();
      setBusy(false);
    },
    async fix(fix) {
      if (busy) return;
      setBusy(true);
      setSaid(null);
      try {
        const answer = await answerOf<FixAnswer | { again: true; href: string }>(await postForm(`/pulls/${fix.pull}/fix`, { back: data?.href ?? path }));
        if ("problem" in answer) setSaid({ bad: true, words: `${fix.label} was not started. ${answer.problem}` });
        else if ("again" in answer || answer.already) setSaid({ bad: false, words: `A fix of #${fix.pull} was already under way, so no second agent was started.`, link: { href: answer.href, label: "Open its row on Work" } });
        else setSaid({ bad: false, words: answer.press?.words ?? `${fix.label} started on #${fix.pull}.`, link: { href: answer.href, label: "Open its row on Work" } });
      } catch {
        setSaid({ bad: true, words: `${fix.label} was not started. The console did not answer.` });
      }
      await reread();
      setBusy(false);
    },
    async start(fields) {
      if (busy || !data) return;
      setBusy(true);
      setSaid(null);
      setConfirm(null);
      try {
        // `ask`: this page can ask first when an agent is live on it, and sends the same start again with `again`.
        const answer = await answerOf<ItemAnswer>(await postForm(`/issues/${data.number}/start`, { ...fields, ask: "1" }));
        if ("confirm" in answer) setConfirm(answer.confirm);
        else if ("problem" in answer) setSaid({ bad: true, words: `Nothing was started. ${answer.problem}` });
        else if ("again" in answer) setSaid({ bad: false, words: "That start was already sent.", link: { href: answer.href, label: "Open its row on Work" } });
        else setSaid({ bad: false, words: answer.notice, ...("href" in answer ? { link: { href: answer.href, label: "Open its row on Work" } } : {}) });
      } catch {
        setSaid({ bad: true, words: "Nothing was started. The console did not answer." });
      }
      await reread();
      setBusy(false);
    },
  };

  const kindMark = data?.kind ?? (asked.pull ? "Pull request" : "Issue");
  const ending: MenuItem[] = data
    ? [
        ...(data.ending.close
          ? [
              { label: "Close as done", disabled: busy, onPress: () => void pressing.press(`${data.href}/close`, { reason: "completed" }, `#${data.number} was not closed.`) },
              { label: "Close as not planned", disabled: busy, onPress: () => void pressing.press(`${data.href}/close`, { reason: "not_planned" }, `#${data.number} was not closed.`) },
            ]
          : []),
        ...(data.ending.reopen ? [{ label: "Open it again", disabled: busy, onPress: () => void pressing.press(`${data.href}/reopen`, {}, `#${data.number} was not opened again.`) }] : []),
        { label: "Open on GitHub", leaves: true, onPress: () => window.open(data.githubHref, "_blank", "noopener,noreferrer") },
      ]
    : [];
  const header = (
    <header className="hd">
      <button type="button" className="ib" onClick={back} aria-label="Back" title="Back">
        <Icon name="back" />
      </button>
      <span className="ikm">
        <Icon name={asked.pull ? "pulls" : data?.kind === "Epic" ? "roadmap" : "plan"} />
        {kindMark} <span className="mono">#{asked.number}</span>
      </span>
      <h1 className="el" title={data?.title}>
        {data?.title ?? ""}
      </h1>
      <span className="fx" />
      {data ? <Menu label={`More for this ${data.pull ? "pull request" : "issue"}`} items={ending} /> : null}
    </header>
  );

  if (!data) {
    return (
      <>
        {header}
        <div className="col">
          {missing ? (
            <p className="note">
              {"The console's copy of GitHub has no such issue or pull request."} <Link to={asked.pull ? WORK_PATH : issuesHref({})}>{asked.pull ? "Open Work" : "Open All issues"}</Link>
            </p>
          ) : (
            <Failed failed={isError} />
          )}
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="col itm">
        <Failed failed={isError} />
        <SaidLine said={landed ? { bad: landed.kind === "bad", words: landed.words } : null} />
        <SaidLine said={said} />
        {confirm ? (
          <div className="grp">
            <div className="r" role="alert">
              <StatusMark symbol="wt" word="Asks first" />
              <span className="fx">{confirm.words}. Start another?</span>
              <span className="ira">
                <Button quiet onPress={() => setConfirm(null)}>
                  Cancel
                </Button>
                <Button disabled={busy} onPress={() => void pressing.start({ ...confirm.fields, again: "1" })}>
                  Start another
                </Button>
              </span>
            </div>
          </div>
        ) : null}
        {data.now ? (
          <div className="grp">
            <div className="r" role="status">
              <StatusMark symbol={data.now.mark.symbol} word={data.now.mark.word} />
              <span className="fx">
                <span className="tt">{data.now.words}</span>
                {data.now.who ? <span className="fa"> {data.now.who}</span> : null}
              </span>
              <Presses presses={data.now.presses} item={data} pressing={pressing} />
            </div>
          </div>
        ) : null}
        <div className="g21">
          <div className="stack">
            {data.pulls ? <Group title={data.pulls.title} count={data.pulls.count} rows={data.pulls.rows} item={data} pressing={pressing} /> : null}
            <p className="mid igap iby">
              <Face name={data.byline.author} />
              <span className="tt">{data.byline.author}</span>
              <span className="mu el">{data.byline.words}</span>
            </p>
            {data.children ? (
              <section className="st" aria-label={data.children.title}>
                <h2 className="sec">
                  {data.children.title}
                  <span className="n">{data.children.count}</span>
                </h2>
                <div className="grp">
                  {data.children.open.length ? (
                    data.children.open.map((row) => <RowView key={row.key} row={row} item={data} pressing={pressing} />)
                  ) : (
                    <div className="r">
                      <span className="mt">{data.children.empty}</span>
                    </div>
                  )}
                  {data.children.finished ? (
                    <details className="ifin">
                      <summary className="r">
                        <span className="fx mt">{data.children.finished.words}</span>
                        <Icon name="open" />
                      </summary>
                      {data.children.finished.rows.map((row) => (
                        <RowView key={row.key} row={row} item={data} pressing={pressing} />
                      ))}
                    </details>
                  ) : null}
                </div>
              </section>
            ) : null}
            <section className="st" aria-label={data.description.title}>
              <h2 className="sec">{data.description.title}</h2>
              <div className="grp ipad">
                {/* The console's own Markdown: built from escaped text and a fixed set of tags (src/http/markdown.ts). */}
                {data.description.html ? <div className="md" dangerouslySetInnerHTML={{ __html: data.description.html }} /> : <p className="mu">{data.description.empty}</p>}
              </div>
            </section>
            {data.notes.length ? (
              <section className="st" id="notes" aria-label="Notes from agents">
                <h2 className="sec">
                  Notes from agents<span className="n">{data.notes.length}</span>
                </h2>
                <div className="grp">
                  {data.notes.map((note) => (
                    <article className="atk" key={note.key}>
                      <div className="atb">
                        <Face name={note.by} square={note.agent} />
                        <span className="tt">{note.by}</span>
                        <span className="chip">{note.chip}</span>
                        {note.issue ? (
                          <Link to={note.issue.href} className="mono mu">
                            #{note.issue.number}
                          </Link>
                        ) : null}
                        <time className="fa" title={note.at}>
                          {note.when}
                        </time>
                      </div>
                      <div className="md" dangerouslySetInnerHTML={{ __html: note.html }} />
                    </article>
                  ))}
                </div>
              </section>
            ) : null}
            <CommentsView item={data} pressing={pressing} draft={draft} setDraft={setDraft} />
          </div>
          <div className="stack">
            <Group title="State" rows={data.state} item={data} pressing={pressing} />
            {data.merge ? (
              <section className="st" aria-label={data.merge.title}>
                <h2 className="sec">{data.merge.title}</h2>
                <div className="grp">
                  {data.merge.rows.map((row) => (
                    <RowView key={row.key} row={row} item={data} pressing={pressing} />
                  ))}
                  {data.merge.read ? (
                    <div className="r d">
                      <span className="fa">{data.merge.read}</span>
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}
            {data.agents ? (
              <section className="st" id="agents" aria-label="Agents">
                <h2 className="sec">
                  Agents
                  {data.agents.count ? <span className="n">{data.agents.count}</span> : null}
                  <span className="tail">
                    <StartControlView control={data.agents.control} pressing={pressing} />
                  </span>
                </h2>
                {data.agents.warnings.length ? (
                  <div className="grp">
                    {data.agents.warnings.map((warning) => (
                      <Link key={warning.words} to={warning.href} className="r">
                        <StatusMark symbol="wt" word="Before you start" />
                        <span className="fx">{warning.words}</span>
                      </Link>
                    ))}
                  </div>
                ) : null}
                <div className="grp">
                  {data.agents.rows.length ? (
                    data.agents.rows.map((row) => <RowView key={row.key} row={row} item={data} pressing={pressing} />)
                  ) : (
                    <div className="r">
                      <span className="mt">{data.agents.empty}</span>
                    </div>
                  )}
                </div>
              </section>
            ) : null}
            <Group title={data.linked.title} count={data.linked.count} rows={data.linked.rows} empty={data.linked.empty} item={data} pressing={pressing} />
            <section className="st" aria-label="Details">
              <h2 className="sec">Details</h2>
              <dl className="grp akv">
                {data.details.map((detail) => (
                  <div key={detail.label}>
                    <dt>{detail.label}</dt>
                    <DetailView detail={detail} item={data} pressing={pressing} />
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
