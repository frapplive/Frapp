import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";

import { answerOf, postForm } from "../api.js";
import { isOutside, useBack } from "../back.js";
import { Button, LinkButton } from "../kit/button.js";
import { confirmed, usePress, useStillShown, type Outcome } from "../kit/press.js";
import { Chip } from "../kit/chip.js";
import { Failed } from "../kit/failed.js";
import { FilterPanel, useFilterPanel, type FilterGroup } from "../kit/filter-panel.js";
import { Face } from "../kit/face.js";
import { Icon } from "../kit/icon.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { PageHeader } from "../kit/page-header.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import {
  lessonHref,
  lessonRead,
  NEW_LESSON_PATH,
  PLAYBOOK_PATH,
  playbookHref,
  playbookRead,
  playbookView,
  type LessonAct,
  type LessonAnswer,
  type LessonData,
  type LessonFields,
  type LessonLimits,
  type PlaybookData,
  type PlaybookView,
} from "../routes.js";
import { Notice } from "../kit/notice.js";

/** Every read of the playbook starts with this key, so one write refetches the list and the lesson. */
const PLAYBOOK_KEY = ["playbook"];

/** What a write said, carried to the page it lands on: a lesson's page, after its form went back to it. */
const said: { at: string; words: string } | { at: null } = { at: null };
function sayOn(path: string, words: string) {
  Object.assign(said, { at: path, words });
}
/** The line a write left for this page, taken once: it is taken off the history entry too, so a reload or Back does not say it again. */
function useSaid(path: string): string | null {
  const location = useLocation();
  const navigate = useNavigate();
  const carried = (location.state as { notice?: string } | null)?.notice ?? null;
  const [words] = useState(() => {
    const taken = carried ?? (said.at === path ? said.words : null);
    if (said.at === path) Object.assign(said, { at: null });
    return taken;
  });
  useEffect(() => {
    if (carried) void navigate(`${location.pathname}${location.search}`, { replace: true, state: isOutside(location) ? { outside: true } : null });
  }, [carried, location, navigate]);
  return words;
}

/** A JSON write's answer, or the words for none. */


// ── The list ─────────────────────────────────────────────────────────────────

/** The filter panel: the words to look for, then every area and tool as a chip that adds itself, or takes itself off when it is in force. */
function Filters({ view, data, id }: { view: PlaybookView; data: PlaybookData; id: string }) {
  const navigate = useNavigate();
  const [text, setText] = useState(view.text ?? "");
  const look = (event: FormEvent) => {
    event.preventDefault();
    void navigate(playbookHref(view, { q: text.trim() || null }));
  };
  const group = (title: string, key: "area" | "tool", names: readonly string[]): FilterGroup => ({
    title,
    mono: key === "tool",
    choices: names.map((name) => ({ label: name, href: playbookHref(view, { [key]: view[key] === name ? null : name }), on: view[key] === name })),
  });
  return (
    <FilterPanel id={id} label="Filter lessons" groups={[group("Area", "area", data.areas), group("Tool or command", "tool", data.tools)]}>
      <form className="fg" role="search" onSubmit={look}>
        <label className="lb" htmlFor={`${id}-q`}>
          Words
        </label>
        <span className="fld">
          <Icon name="find" />
          <input id={`${id}-q`} type="search" maxLength={120} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} />
        </span>
      </form>
    </FilterPanel>
  );
}

/**
 * The Playbook (#7404): the lessons agents left, by how they stand, narrowed by words, area and tool. Each tab and
 * each filter is an address, so Back undoes it. A row opens the lesson. Every word of a lesson's state is the server's.
 */
export function PlaybookPage() {
  const [search] = useSearchParams();
  const view = playbookView(search);
  const { data, isError } = useQuery(queryOf<PlaybookData>(playbookRead(search)));
  const filtered = Boolean(view.text || view.area || view.tool);
  const filter = useFilterPanel();

  useEffect(() => {
    document.title = `${data && view.shelf !== "in_use" ? `${data.title} · ` : ""}Playbook · Frapp Console`;
  }, [data, view.shelf]);

  const off = (key: "q" | "area" | "tool", label: string) => (
    <Link key={key} to={playbookHref(view, { [key]: null })} className="chip on" aria-label={`Remove the filter ${label}`}>
      {label}
      <span aria-hidden="true">×</span>
    </Link>
  );

  return (
    <>
      <PageHeader title="Playbook" current={playbookHref({ shelf: view.shelf })} tabs={(data?.tabs ?? []).map((tab) => ({ label: tab.label, to: playbookHref({ shelf: tab.shelf }), count: tab.count }))}>
        <span className="ivb">
          <LinkButton to={NEW_LESSON_PATH} quiet>
            <Icon name="plus" />
            New lesson
          </LinkButton>
          {data ? (
            <button type="button" className={`btn gh${filter.open ? " on" : ""}`} aria-expanded={filter.open} aria-controls={filter.id} onClick={filter.toggle}>
              <Icon name="filter" />
              Filter
            </button>
          ) : null}
        </span>
      </PageHeader>
      <div className="col pbk">
        <Failed failed={isError} />
        {filter.open && data ? <Filters key={view.text ?? ""} view={view} data={data} id={filter.id} /> : null}
        {filtered ? (
          <div className="ivc">
            {view.text ? off("q", view.text) : null}
            {view.area ? off("area", view.area) : null}
            {view.tool ? off("tool", view.tool) : null}
            <span className="fx" />
            <Link to={playbookHref({ shelf: view.shelf })}>Clear filters</Link>
          </div>
        ) : null}
        {data ? (
          <section className="st" aria-label={data.title}>
            <h2 className="sec">
              {data.title} <span className="n">{data.count}</span>
              {data.tail ? <span className="fa sm tail">{data.tail}</span> : null}
            </h2>
            <div className="grp">
              {data.rows.length ? (
                data.rows.map((row) => (
                  <Link key={row.id} to={lessonHref(row.id)} className="r">
                    <StatusMark symbol={row.standing.symbol} word={row.standing.word} />
                    <span className="bx">
                      <span className="tt el">{row.doNext}</span>
                      <span className="mt el">{row.detail}</span>
                    </span>
                    {row.area || row.tool ? (
                      <span className="pba">
                        {row.area ? <span className="chip">{row.area}</span> : null}
                        {row.tool ? <span className="chip mono">{row.tool}</span> : null}
                      </span>
                    ) : null}
                  </Link>
                ))
              ) : (
                <div className="r">
                  <span className="mt">{data.empty}</span>
                </div>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}

// ── One lesson ───────────────────────────────────────────────────────────────

/** The words each press on a lesson says, and where it posts. Rewrite and Mark as moved open a form instead. */
const PRESS: Record<Exclude<LessonAct, "rewrite" | "mark-moved">, string> = { retire: "Retire", "bring-back": "Bring it back", "not-moved": "Not in the repo after all" };

function TextBox({ title, text }: { title: string; text: string }) {
  return (
    <section className="st" aria-label={title}>
      <h2 className="sec">{title}</h2>
      <div className="grp pbt">
        <p>{text}</p>
      </div>
    </section>
  );
}

/**
 * The one step a ready lesson waits on: a person saying where in the repository it now is. A refusal is said under it
 * and keeps what was typed; only its own button waits on its press (#7647).
 */
function MovedForm({ limit, open, pending, onMoved }: { limit: number; open: boolean; pending: boolean; onMoved: (where: string) => Promise<Outcome | null> }) {
  const [where, setWhere] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  return (
    <form
      className="pbm"
      onSubmit={(event) => {
        event.preventDefault();
        setProblem(null);
        void onMoved(where).then((outcome) => {
          if (outcome && !outcome.ok) setProblem(outcome.words);
        });
      }}
    >
      <label className="lb" htmlFor={id}>
        Where it is in the repo
      </label>
      <span className="mid">
        <span className="fld fx">
          {/* Opened from the menu, it takes the focus: the person asked for it. */}
          <input id={id} required maxLength={limit} autoComplete="off" autoFocus={open} value={where} onChange={(event) => setWhere(event.target.value)} />
        </span>
        <Button type="submit" quiet pending={pending}>
          Mark as moved
        </Button>
      </span>
      <Notice line={problem ? { bad: true, words: problem } : null} />
    </form>
  );
}

/**
 * One lesson (#7404): Next time and What happened, what agents found when they tried it, its state and details. Rare
 * changes live in the ⋮ menu; a disputed lesson's Retire and a ready lesson's "Mark as moved" are in its State box,
 * since that is what it waits on. Back returns to where the person came from.
 */
export function LessonPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;
  const [search] = useSearchParams();
  const read = lessonRead(pathname);
  const { data, isError, error } = useQuery(queryOf<LessonData>(read));
  const back = useBack(PLAYBOOK_PATH);
  const carried = useSaid(pathname);
  // What a form that landed here said: a rewrite's, or "Mark as moved"'s. The menu's presses say theirs in their toast.
  const [line, setLine] = useState<{ bad: boolean; words: string } | null>(carried ? { bad: false, words: carried } : null);
  const presses = usePress();
  // A press outlives its page: once the reader has gone elsewhere, a save no longer steps Back from where they are.
  const shown = useStillShown();
  const moving = search.get("move") === "1";
  const id = useParams().id ?? "";
  const keyOf = (what: string) => `lesson-${id}-${what}`;

  useEffect(() => {
    document.title = `Lesson ${id} · Frapp Console`;
  }, [id]);

  /** Posts one change to the lesson and answers how it ended; the lesson and the list are read again in the background. */
  const post = async (what: string, fields: Record<string, string>, signal: AbortSignal): Promise<Outcome> => {
    let outcome: Outcome;
    try {
      const answer = await answerOf<LessonAnswer>(await postForm(`${lessonHref(Number(id))}/${what}`, fields, signal));
      outcome = "problem" in answer ? { ok: false, words: answer.problem } : { ok: true, words: "notice" in answer ? answer.notice : null };
    } catch {
      const settled = await confirmed(signal);
      outcome = settled.ok ? settled : { ok: false, words: `Nothing was changed. ${settled.words}` };
    }
    void client.invalidateQueries({ queryKey: PLAYBOOK_KEY });
    return outcome;
  };

  /** A press from the menu or the State box (Retire, Bring it back, Not in the repo): its own press, said in its toast (#7647). */
  const press = (what: Exclude<LessonAct, "rewrite" | "mark-moved">) => void presses.run(keyOf(what), `${PRESS[what]}: lesson ${id}`, (signal) => post(what, {}, signal));

  /**
   * "Mark as moved": the form's own press, said beside it when refused, so a quiet one. Done, the lesson says so, and the
   * form has done its work: Back steps off it to the lesson it was opened over, or, opened from outside, its address
   * gives way to the lesson's, so Back does not open it again.
   */
  const moved = (where: string) =>
    presses.run(
      keyOf("moved"),
      `Mark lesson ${id} as moved`,
      async (signal) => {
        const outcome = await post("moved", { where }, signal);
        if (outcome.ok) {
          setLine(outcome.words ? { bad: false, words: outcome.words } : null);
          if (moving && shown.current) void (isOutside(location) ? navigate(pathname, { replace: true, state: { outside: true } }) : navigate(-1));
        }
        return outcome;
      },
      { quiet: true },
    );

  const header = (
    <header className="hd">
      <button type="button" className="ib" onClick={back} aria-label="Back" title="Back">
        <Icon name="back" />
      </button>
      <h1>Lesson {id}</h1>
      <span className="fx" />
      {data ? (
        <Menu
          label={`More for lesson ${data.id}`}
          items={data.acts.map(
            (act): MenuItem =>
              act === "rewrite"
                ? { label: "Rewrite", onPress: () => void navigate(`${lessonHref(data.id)}/edit`) }
                : act === "mark-moved"
                  ? { label: "Mark as moved to the repo", onPress: () => void navigate(`${lessonHref(data.id)}?move=1`) }
                  : { label: PRESS[act], onPress: () => press(act), disabled: presses.pending(keyOf(act)) },
          )}
        />
      ) : null}
    </header>
  );

  if (!data) {
    const missing = isError && error.message.includes("404");
    return (
      <>
        {header}
        <div className="col">
          {missing ? (
            <p className="note">
              The playbook has no lesson {id}. <Link to={PLAYBOOK_PATH}>Open the Playbook</Link>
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
      <div className="col pbk">
        <Failed failed={isError} />
        <Notice line={line?.words ? line : null} />
        <div className="pbg">
          <div className="pbs">
            <p className="pbw">
              <Face name={data.writer.name} square={data.writer.agent} />
              <span className="tt">{data.writer.name}</span>
              <span className="mu el">{data.writer.said}</span>
            </p>
            <TextBox title="Next time" text={data.doNext} />
            <TextBox title="What happened" text={data.whatHappened} />
            <section className="st" aria-label="What agents found">
              <h2 className="sec">
                What agents found <span className="n">{data.found}</span>
              </h2>
              <div className="grp">
                {data.verdicts.length ? (
                  data.verdicts.map((verdict, index) => (
                    <div className="r pbv" key={index}>
                      <StatusMark symbol={verdict.standing.symbol} word={verdict.standing.word} />
                      <span className="bx">
                        <span className="pbx">{verdict.why}</span>
                        <span className="mt" title={verdict.at}>
                          {verdict.detail}
                        </span>
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="r">
                    <span className="mt">No agent has tested it yet.</span>
                  </div>
                )}
              </div>
            </section>
          </div>
          <div className="pbs">
            <section className="st" aria-label="State">
              <h2 className="sec">State</h2>
              <div className="grp">
                <div className="r">
                  <StatusMark symbol={data.standing.symbol} word={data.standing.word} />
                  <span className="bx">
                    <span className="tt">{data.state.word}</span>
                    {data.state.detail ? <span className="mt">{data.state.detail}</span> : null}
                  </span>
                  {data.waitsOn === "retire" ? (
                    <Button quiet pending={presses.pending(keyOf("retire"))} onPress={() => press("retire")}>
                      Retire
                    </Button>
                  ) : null}
                </div>
                {data.waitsOn === "moved" || (moving && data.acts.includes("mark-moved")) ? <MovedForm limit={data.limits.where} open={moving} pending={presses.pending(keyOf("moved"))} onMoved={moved} /> : null}
              </div>
            </section>
            <section className="st" aria-label="Details">
              <h2 className="sec">Details</h2>
              <div className="grp pbt">
                <dl className="pbd">
                  {data.details.map((detail) => (
                    <Detail key={detail.label} label={detail.label}>
                      {detail.filter ? (
                        <Chip to={playbookHref({ shelf: "in_use" }, { [detail.filter.key]: detail.value })}>{detail.filter.mono ? <span className="mono">{detail.value}</span> : detail.value}</Chip>
                      ) : (
                        detail.value
                      )}
                    </Detail>
                  ))}
                  {data.from ? (
                    <Detail label="From">
                      <Link to={data.from.href} className="el">
                        {data.from.title ?? `#${data.from.number}`}
                      </Link>
                      {data.from.title ? <span className="mono mu">#{data.from.number}</span> : null}
                    </Detail>
                  ) : null}
                </dl>
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

// ── Adding and rewriting ─────────────────────────────────────────────────────

const EMPTY: LessonFields = { doNext: "", whatHappened: "", area: "", tool: "", issue: "" };

/**
 * The form a person adds or rewrites a lesson with. Ctrl+Enter or Cmd+Enter in a text box saves, as in every box that
 * sends. What was typed stays when the console refuses it, with the one line saying why. Its save is a quiet press
 * (#7647), keyed `pressKey`: said in place, and only its own button waits. One whose answer is lost is settled by its
 * one-time value (#7787), and the tray says how it ended, since the form has no answer to say in place.
 */
function LessonForm({ start, limits, areas, tools, save, pressKey, label, onSave, onCancel }: {
  start: LessonFields;
  limits: LessonLimits;
  areas: readonly string[];
  tools: readonly string[];
  save: string;
  pressKey: string;
  label: string;
  onSave: (fields: LessonFields, signal: AbortSignal) => Promise<Outcome>;
  onCancel: () => void;
}) {
  const [fields, setFields] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);
  const press = usePress();
  const id = useId();
  const set = (name: keyof LessonFields) => (event: { target: { value: string } }) => setFields((was) => ({ ...was, [name]: event.target.value }));
  const send = async () => {
    setProblem(null);
    const outcome = await press.run(pressKey, label, (signal) => onSave(fields, signal), { quiet: true });
    if (outcome && !outcome.ok) setProblem(outcome.words);
  };
  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };
  const text = (name: "doNext" | "whatHappened", label: string, first = false) => (
    <div className="fg">
      <label className="lb" htmlFor={`${id}-${name}`}>
        {label}
      </label>
      {/* The form was opened to be written in. */}
      <textarea className="ta" id={`${id}-${name}`} rows={3} required maxLength={limits.text} autoFocus={first} value={fields[name]} onChange={set(name)} onKeyDown={keys} />
    </div>
  );
  const line = (name: "area" | "tool" | "issue", label: string, most: number, list?: readonly string[]) => (
    <div className="fg">
      <label className="lb" htmlFor={`${id}-${name}`}>
        {label}
      </label>
      <span className="fld">
        <input
          id={`${id}-${name}`}
          autoComplete="off"
          spellCheck={false}
          maxLength={most}
          value={fields[name]}
          onChange={set(name)}
          {...(name === "issue" ? { inputMode: "numeric" as const, pattern: "#?[0-9]{1,9}" } : {})}
          {...(list?.length ? { list: `${id}-${name}-list` } : {})}
        />
      </span>
      {list?.length ? (
        <datalist id={`${id}-${name}-list`}>
          {list.map((one) => (
            <option key={one} value={one} />
          ))}
        </datalist>
      ) : null}
    </div>
  );
  return (
    <form
      className="grp pbn"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Notice line={problem ? { bad: true, words: problem } : null} />
      {text("doNext", "Next time", true)}
      {text("whatHappened", "What happened")}
      <div className="pb3">
        {line("area", "Area", limits.area, areas)}
        {line("tool", "Tool or command", limits.tool, tools)}
        {line("issue", "From issue", 10)}
      </div>
      <div className="pbb">
        <span className="fx" />
        <Button quiet onPress={onCancel}>
          Cancel
        </Button>
        <Button type="submit" pending={press.pending(pressKey)}>
          {save}
        </Button>
      </div>
    </form>
  );
}

/** New lesson (#7404): the form, with the areas and tools lessons already name as suggestions. Saved, it opens the lesson. */
export function NewLessonPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { data, isError } = useQuery(queryOf<PlaybookData>(playbookRead(new URLSearchParams())));
  const back = useBack(PLAYBOOK_PATH);
  const shown = useStillShown();

  useEffect(() => {
    document.title = "New lesson · Playbook · Frapp Console";
  }, []);

  const save = async (fields: LessonFields, signal: AbortSignal): Promise<Outcome> => {
    try {
      const answer = await answerOf<LessonAnswer>(await postForm(NEW_LESSON_PATH, { ...fields }, signal));
      if ("problem" in answer) return { ok: false, words: answer.problem };
      if (!("href" in answer)) return { ok: false, words: "The lesson was not added. The console said nothing of where it is." };
      void client.invalidateQueries({ queryKey: PLAYBOOK_KEY });
      // The form gives way to the lesson it made: Back from the lesson goes where the form was opened from. A reader who
      // has left the form meanwhile stays where they went, and its toast says where the lesson is.
      if (!shown.current) return { ok: true, words: `Added: ${answer.href}` };
      void navigate(answer.href, { replace: true, state: { notice: "notice" in answer ? answer.notice : null, outside: isOutside(location) } });
      return { ok: true };
    } catch {
      // No answer: settled by the press's one-time value (#7787). Done, it was added, but the console did not say where.
      const settled = await confirmed(signal);
      void client.invalidateQueries({ queryKey: PLAYBOOK_KEY });
      if (!settled.ok) return { ok: false, words: `Nothing was added. ${settled.words}` };
      return settled.unconfirmed ? settled : { ok: true, words: "The lesson was added. It is on the Playbook." };
    }
  };

  return (
    <>
      <header className="hd">
        <button type="button" className="ib" onClick={back} aria-label="Back" title="Back">
          <Icon name="back" />
        </button>
        <h1>New lesson</h1>
      </header>
      <div className="col pbk">
        <Failed failed={isError} />
        {data ? <LessonForm start={EMPTY} limits={data.limits} areas={data.areas} tools={data.tools} save="Add lesson" pressKey="lesson-new" label="Add lesson" onSave={save} onCancel={back} /> : null}
      </div>
    </>
  );
}

/** Rewrite (#7404): the lesson's own form. Saved or cancelled, it goes back to the lesson. */
export function LessonEditPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { data, isError } = useQuery(queryOf<LessonData>(lessonRead(location.pathname)));
  const id = useParams().id ?? "";
  const page = lessonHref(Number(id));
  const back = useBack(page);
  const shown = useStillShown();

  useEffect(() => {
    document.title = `Rewrite lesson ${id} · Frapp Console`;
  }, [id]);

  const save = async (fields: LessonFields, signal: AbortSignal): Promise<Outcome> => {
    try {
      const answer = await answerOf<LessonAnswer>(await postForm(`${page}/edit`, { ...fields }, signal));
      if ("problem" in answer) return { ok: false, words: answer.problem };
      void client.invalidateQueries({ queryKey: PLAYBOOK_KEY });
      const words = "notice" in answer ? answer.notice : null;
      // A reader who has left the form meanwhile stays where they went.
      if (!shown.current) return { ok: true, words };
      // Opened from the lesson, the form steps back to it; opened from outside, it gives way to it.
      if (isOutside(location)) void navigate(page, { replace: true, state: { notice: words, outside: true } });
      else {
        if (words) sayOn(page, words);
        void navigate(-1);
      }
      return { ok: true };
    } catch {
      const settled = await confirmed(signal);
      void client.invalidateQueries({ queryKey: PLAYBOOK_KEY });
      return settled.ok ? settled : { ok: false, words: `Nothing was saved. ${settled.words}` };
    }
  };

  return (
    <>
      <header className="hd">
        <button type="button" className="ib" onClick={back} aria-label="Back" title="Back">
          <Icon name="back" />
        </button>
        <h1>Rewrite lesson {id}</h1>
      </header>
      <div className="col pbk">
        {isError ? (
          <p className="note">
            The playbook has no lesson {id}, or the console did not answer. <Link to={PLAYBOOK_PATH}>Open the Playbook</Link>
          </p>
        ) : null}
        {data ? <LessonForm key={data.id} start={data.fields} limits={data.limits} areas={[]} tools={[]} save="Save" pressKey={`lesson-${id}-edit`} label={`Save lesson ${id}`} onSave={save} onCancel={back} /> : null}
      </div>
    </>
  );
}
