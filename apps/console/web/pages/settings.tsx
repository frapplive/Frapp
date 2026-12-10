import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";

import { answerOf, postForm, signOut } from "../api.js";
import { Button } from "../kit/button.js";
import { Face } from "../kit/face.js";
import { Failed } from "../kit/failed.js";
import { Icon } from "../kit/icon.js";
import { PageHeader } from "../kit/page-header.js";
import { useLanded } from "../landed.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { SETTINGS_READ, SHELL_READ, type SettingsAnswer, type SettingsData } from "../routes.js";
import { Notice, type Line } from "../kit/notice.js";



/** One of the owner's forms: its numbers (or a switch), and Save. Everyone else reads the same numbers, and is told only the owner changes them. */
function SettingsForm({ form, owner }: { form: SettingsData["forms"][number]; owner: boolean }) {
  const client = useQueryClient();
  const stored = Object.fromEntries(form.fields.map((field) => [field.name, String(field.value)]));
  const storedKey = JSON.stringify(stored);
  const [values, setValues] = useState(stored);
  // What the fields were last filled from. A value saved elsewhere (another tab, another person) reaches the fields when
  // nothing has been typed over them here, so the page never shows, or saves back, a value no longer in force.
  const [from, setFrom] = useState(storedKey);
  if (from !== storedKey) {
    setFrom(storedKey);
    if (JSON.stringify(values) === from) setValues(stored);
  }
  const [line, setLine] = useState<Line>(null);
  const [busy, setBusy] = useState(false);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setLine(null);
    try {
      const response = await postForm(form.path, values);
      const answer = await answerOf<SettingsAnswer>(response);
      setLine("problem" in answer ? { bad: true, words: answer.problem } : { bad: false, words: answer.notice });
    } catch {
      setLine({ bad: true, words: "Nothing was saved. The console did not answer." });
    }
    await client.invalidateQueries({ queryKey: SETTINGS_READ.key });
    setBusy(false);
  };
  return (
    <section className="st" id={form.id} aria-label={form.title}>
      <h2 className="sec">{form.title}</h2>
      <form className="grp stf" onSubmit={(event) => void save(event)}>
        <Notice line={line} />
        {form.fields.map((field) => (
          <div className="fg" key={field.name}>
            <label className="lb" htmlFor={`settings-${field.name}`}>
              {field.label}
            </label>
            <span className="fld">
              {field.choices ? (
                <select
                  id={`settings-${field.name}`}
                  name={field.name}
                  disabled={!owner}
                  value={values[field.name] ?? ""}
                  onChange={(event) => setValues((was) => ({ ...was, [field.name]: event.target.value }))}
                >
                  {field.choices.map((choice) => (
                    <option key={choice.value} value={String(choice.value)}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`settings-${field.name}`}
                  name={field.name}
                  type="number"
                  inputMode="numeric"
                  min={field.least}
                  max={field.most}
                  step={1}
                  required
                  disabled={!owner}
                  value={values[field.name] ?? ""}
                  onChange={(event) => setValues((was) => ({ ...was, [field.name]: event.target.value }))}
                />
              )}
            </span>
            <p className="note">{field.note}</p>
          </div>
        ))}
        {owner ? (
          <div className="stb">
            <span className="fx" />
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </div>
        ) : (
          <p className="note">{form.readOnly}</p>
        )}
      </form>
    </section>
  );
}

/**
 * Settings (#7405): the session, who can sign in, the agents' two pages, the stuck rule and the start queue (Save for
 * the owner, read-only for everyone else), and Sign out as the page's last row, as on a phone. Signed out, the browser
 * leaves the app with a full load (web/api.ts `signOut`, as the sidebar's menu does).
 */
export function SettingsPage() {
  const { data, isError } = useQuery(queryOf<SettingsData>(SETTINGS_READ));
  const shell = useQuery(queryOf<{ login: string }>(SHELL_READ));
  const landed = useLanded();
  const [stillIn, setStillIn] = useState(false);

  useEffect(() => {
    document.title = "Settings · Frapp Console";
  }, []);

  return (
    <>
      <PageHeader title="Settings" />
      <div className="col stg">
        <Failed failed={isError} />
        {landed ? <Notice line={{ bad: landed.kind === "bad", words: landed.words }} /> : null}
        {data ? (
          <div className="stc">
            <div className="stk">
              <section className="st" aria-label="Session">
                <h2 className="sec">Session</h2>
                <div className="grp">
                  <dl className="stkv">
                    <dt>Signed in as</dt>
                    <dd>{data.session.login}</dd>
                    <dt>Ends</dt>
                    <dd>{data.session.ends}</dd>
                  </dl>
                </div>
              </section>
              <section className="st" aria-label="Who can sign in">
                <h2 className="sec">
                  Who can sign in <span className="n">{data.people.length}</span>
                </h2>
                <div className="grp">
                  {data.people.map((login) => (
                    <div className="r" key={login}>
                      <Face name={login} />
                      <span className="bx">
                        <span className="tt el">{login}</span>
                        <span className="mt">GitHub</span>
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
            <div className="stk">
              <section className="st" aria-label="Agents">
                <h2 className="sec">Agents</h2>
                <div className="grp">
                  {data.agents.map((row) => (
                    <Link key={row.key} to={row.href} className="r">
                      <Icon name={row.key === "gateway" ? "gateway" : "agents"} className="sti" />
                      <span className="bx">
                        <span className="tt">{row.title}</span>
                        <span className="mt el">{row.detail}</span>
                      </span>
                      <Icon name="open" className="sti" />
                    </Link>
                  ))}
                </div>
              </section>
              {data.forms.map((form) => (
                // Keyed by its form alone: a save reads the numbers again, which are the ones typed, and its line stays.
                <SettingsForm key={form.id} form={form} owner={data.owner} />
              ))}
            </div>
          </div>
        ) : null}
        {/* Signing out is rare, so it is the page's last row and no button; it is how a phone signs out too. */}
        <section className="st" aria-label="Sign out">
          <div className="grp">
            <button type="button" className="r sto" onClick={() => void signOut().then((out) => setStillIn(!out))}>
              <Icon name="signout" className="sti" />
              <span className="bx tt">Sign out</span>
              <span className="mt el">{data?.session.login ?? shell.data?.login ?? ""}</span>
            </button>
          </div>
          {stillIn ? (
            <p className="note bad" role="alert">
              You are still signed in: the console did not answer. Sign out again.
            </p>
          ) : null}
        </section>
      </div>
    </>
  );
}
