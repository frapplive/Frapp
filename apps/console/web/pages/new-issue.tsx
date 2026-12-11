import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";

import { answerOf, getJson, postForm } from "../api.js";
import { isOutside, useBack } from "../back.js";
import { Button } from "../kit/button.js";
import { Face } from "../kit/face.js";
import { Failed } from "../kit/failed.js";
import { Icon } from "../kit/icon.js";
import { Notice } from "../kit/notice.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { issuesHref, NEW_ISSUE_PATH, NEW_ISSUE_READ, type ItemAnswer, type NewIssueData } from "../routes.js";

/** What the form holds, as typed: kept as it is when the console refuses it. */
interface Typed {
  title: string;
  text: string;
  where: string;
  priority: string;
  epic: string;
  area: string;
  kind: string;
}

/** A new issue waits in triage unless it is sent on: the backlog expects a priority, and triage is where one is given. */
const EMPTY: Typed = { title: "", text: "", where: "triage", priority: "", epic: "", area: "", kind: "" };

/** How long the title rests before the issues that look related are asked for. */
const RELATED_WAIT_MS = 300;

/** The issues whose title is like the one being typed, so a duplicate is caught before it is filed. */
function useRelated(title: string) {
  const [related, setRelated] = useState<{ title: string; rows: readonly { number: number; title: string; href: string }[] }>({ title: "", rows: [] });
  const words = title.trim();
  useEffect(() => {
    if (words.length < 4) return;
    const asked = new AbortController();
    const timer = setTimeout(() => {
      void getJson<{ results: { number: number; title: string; href: string }[] }>(`/issues/related.json?${new URLSearchParams({ title: words }).toString()}`, asked.signal)
        .then((body) => setRelated({ title: words, rows: body.results.slice(0, 3) }))
        .catch(() => null);
    }, RELATED_WAIT_MS);
    return () => {
      clearTimeout(timer);
      asked.abort();
    };
  }, [words]);
  // Only what was found for the title as it is now: a shorter or changed title shows nothing until its own answer lands.
  return related.title === words && words.length >= 4 ? related.rows : [];
}

/**
 * New issue (#7400; the IssueNew board): a title, what it is about, and where it goes, filed on GitHub by the console
 * with the reader as who asked. Filed, it gives way to the issue it made; Cancel and Back go where it was opened from.
 */
export function NewIssuePage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { data, isError } = useQuery(queryOf<NewIssueData>(NEW_ISSUE_READ));
  const back = useBack(issuesHref({}));
  const id = useId();
  const [typed, setTyped] = useState<Typed>(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const related = useRelated(typed.title);

  useEffect(() => {
    document.title = "New issue · Frapp Console";
  }, []);

  const set = (name: keyof Typed) => (event: { target: { value: string } }) => setTyped((was) => ({ ...was, [name]: event.target.value }));
  const file = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const answer = await answerOf<ItemAnswer>(await postForm(NEW_ISSUE_PATH, { ...typed }));
      if ("problem" in answer) setProblem(answer.problem);
      else if ("href" in answer) {
        await client.invalidateQueries({ queryKey: ["roadmap"] });
        // The form gives way to the issue it filed: Back from the issue goes where the form was opened from.
        void navigate(answer.href, { replace: true, state: { notice: "notice" in answer ? answer.notice : null, outside: isOutside(location) } });
      } else setProblem("The console said nothing of where the issue is. Look on All issues before filing it again.");
    } catch {
      setProblem("Nothing was filed. The console did not answer.");
    }
    setBusy(false);
  };

  const pick = (name: keyof Typed, label: string, choices: readonly { value: string; word: string }[]) => (
    <div className="fg">
      <label className="lb" htmlFor={`${id}-${name}`}>
        {label}
      </label>
      <span className="fld">
        <select id={`${id}-${name}`} value={typed[name]} onChange={set(name)}>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.word}
            </option>
          ))}
        </select>
      </span>
    </div>
  );

  return (
    <>
      <header className="hd">
        <button type="button" className="ib" onClick={back} aria-label="Back" title="Back">
          <Icon name="back" />
        </button>
        <h1>New issue</h1>
      </header>
      <div className="col pbk">
        <Failed failed={isError} />
        {data && !data.can ? (
          <p className="note">
            {data.why}, so no issue can be filed from here now. <Link to={data.home}>Open All issues</Link>
          </p>
        ) : null}
        {data?.can ? (
          <form className="grp pbn" onSubmit={(event) => void file(event)}>
            <Notice line={problem ? { bad: true, words: `Not filed. ${problem}` } : null} />
            <div className="fg">
              <label className="lb" htmlFor={`${id}-title`}>
                Title
              </label>
              <span className="fld">
                {/* The page was opened to do this. */}
                <input id={`${id}-title`} required maxLength={data.titleMost} autoComplete="off" autoFocus value={typed.title} onChange={set("title")} />
              </span>
            </div>
            {related.length ? (
              <div className="fg">
                <span className="lb">Looks related</span>
                <span className="chips">
                  {related.map((one) => (
                    <Link key={one.number} to={one.href} className="chip" title={one.title}>
                      <span className="mono">#{one.number}</span> <span className="el">{one.title}</span>
                    </Link>
                  ))}
                </span>
              </div>
            ) : null}
            <div className="fg">
              <label className="lb" htmlFor={`${id}-text`}>
                Description
              </label>
              <textarea className="ta" id={`${id}-text`} rows={7} maxLength={data.textMost} value={typed.text} onChange={set("text")} />
            </div>
            <div className="nis">
              {pick("where", "Where it goes", data.where)}
              {pick("priority", "Priority", data.priorities)}
              {pick("epic", "Epic", data.epics)}
              {pick("area", "Area", data.areas)}
              {pick("kind", "Kind", data.kinds)}
            </div>
            <p className="mid igap">
              <span className="lb">Asked by</span>
              <Face name={data.asker} />
              <span>{data.asker}</span>
            </p>
            <div className="pbb">
              <span className="fx fa">Filed on GitHub by the console</span>
              <Button quiet onPress={back}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Create issue
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    </>
  );
}
