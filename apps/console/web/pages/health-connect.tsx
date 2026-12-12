import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";

import { answerOf, postForm, ReadFailed } from "../api.js";
import { Button } from "../kit/button.js";
import { confirmed, usePress } from "../kit/press.js";
import { Dialog, DialogBody, DialogFoot, Refusal } from "../kit/dialog.js";
import { carryLine, useDialogHistory } from "../kit/dialog-history.js";
import { StatusMark } from "../kit/status-mark.js";
import { Steps } from "../kit/steps.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import {
  CONNECT_PATH,
  CONNECT_STEPS,
  CONNECT_TEST_PATH,
  connectHref,
  connectRead,
  connectStepOf,
  DISCONNECT_PATH,
  HEALTH_PATH,
  type ConnectAnswer,
  type ConnectData,
  type ConnectRead,
  type ConnectStep,
} from "../routes.js";
import { HealthPage } from "./health.js";

/** Said on the step that takes a key. */
const KEPT = "Kept sealed, sent only to the provider, never shown again";
/** Asked before the dialog closes with a key typed in it: it is kept nowhere until its test passes. */
const KEY_UNSAVED = "The key typed is kept nowhere until it passes its test. Leave without keeping it?";
/** Every read of Health starts with this key: a key kept or removed changes Overview's lines too. */
const HEALTH_KEY = ["health"];

/**
 * One press of a key dialog (#7647), said in the dialog, so a quiet one: only the dialog's own button waits, the page
 * behind stays live. Answers the server's answer, or, when it was lost, how the press's one-time value settled it (#7787;
 * a failure is led by `nothing`: "Nothing was kept."; done or not confirmed is said in the tray too). Null when the same press is already on its way. Every read of Health is read again in
 * the background.
 */
function useDialogPress() {
  const client = useQueryClient();
  const press = usePress();
  const send = async (key: string, label: string, path: string, fields: Record<string, string>, nothing: string): Promise<ConnectAnswer | null> => {
    const got: { answer?: ConnectAnswer } = {};
    const outcome = await press.run(
      key,
      label,
      async (signal) => {
        let answer: ConnectAnswer;
        try {
          answer = await answerOf<ConnectAnswer>(await postForm(path, fields, signal));
        } catch {
          // No answer: settled by the press's one-time value (#7787), and a refusal only once that confirms one.
          const settled = await confirmed(signal);
          answer = settled.ok ? { notice: settled.words ?? "Saved." } : { problem: `${nothing} ${settled.words}` };
        }
        got.answer = answer;
        void client.invalidateQueries({ queryKey: HEALTH_KEY });
        return "problem" in answer ? { ok: false, words: answer.problem } : { ok: true };
      },
      { quiet: true },
    );
    if (!outcome) return null;
    // A send that threw past its own catch: the layer's own words.
    return got.answer ?? (outcome.ok ? { notice: outcome.words ?? "Saved." } : { problem: `${nothing} ${outcome.words}` });
  };
  return { send, pending: press.pending };
}

/** The dialog's read; while it is not there yet the dialog waits, and a read refused says why (only the owner connects). */
function useConnect() {
  const [search] = useSearchParams();
  const { data: read, error } = useQuery(queryOf<ConnectRead>(connectRead(search)));
  const data = read && !("problem" in read) ? read : undefined;
  // Anyone but the owner is told why (the read's `problem`); a provider the console does not connect is a 404.
  const refused = read && "problem" in read ? read.problem : error instanceof ReadFailed && error.status === 404 ? "The console connects Sentry, PostHog and Vercel." : null;
  return { search, data, refused };
}

function ClosedDialog({ title, words, onClose }: { title: string; words: string; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <DialogBody>
        <p className="dsay">{words}</p>
      </DialogBody>
      <DialogFoot>
        <Button onPress={onClose}>Back to Health</Button>
      </DialogFoot>
    </Dialog>
  );
}

/**
 * Connecting one provider (#7072, #7401, #7405): its own dialog over Health › Overview, one step a screen, the step in
 * the address. Make a key, paste it, test it. A pasted key is never sent back, only its last four.
 */
function ConnectDialog({ data, step }: { data: ConnectData; step: ConnectStep }) {
  const history = useDialogHistory(HEALTH_PATH);
  const close = history.close;
  const { stored } = data;
  const done = (at: number) => (stored ? stored.readable === true || at < 3 : at < step);
  const [key, setKey] = useState("");
  const [extra, setExtra] = useState("");
  const [host, setHost] = useState(stored?.host ?? data.fields.hosts?.[0]?.value ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [found, setFound] = useState<string | null>(null);
  const press = useDialogPress();
  const keepKey = `connect-${data.provider}`;
  const testKey = `connect-test-${data.provider}`;

  /** Test and keep: the next step needs the answer, so the dialog waits on it; nothing else does. */
  const keep = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    const answer = await press.send(keepKey, `Test and keep the ${data.name} key`, CONNECT_PATH, { provider: data.provider, key, ...(data.fields.extra ? { extra } : {}), ...(data.fields.hosts ? { host } : {}) }, "Nothing was kept.");
    if (!answer) return;
    // A pasted key is never kept in the page past its press.
    setKey("");
    setExtra("");
    if ("problem" in answer) setProblem(answer.problem);
    else if ("href" in answer) history.next(answer.href);
  };
  const again = async () => {
    setProblem(null);
    setFound(null);
    const answer = await press.send(testKey, `Test the ${data.name} key`, CONNECT_TEST_PATH, { provider: data.provider }, "Nothing was kept.");
    if (!answer) return;
    if ("problem" in answer) setProblem(answer.problem);
    else if ("found" in answer) setFound(answer.found ?? null);
  };
  const back =
    step > 1 ? (
      <Button quiet onPress={() => (!(key || extra) || window.confirm(KEY_UNSAVED)) && history.back(connectHref(data.provider, (step - 1) as ConnectStep))}>
        Back
      </Button>
    ) : null;

  return (
    <Dialog title={`Connect ${data.name}`} onClose={close} unsaved={step === 2 && (key || extra) ? KEY_UNSAVED : null}>
      <Steps names={CONNECT_STEPS} step={step} done={done} hrefOf={(at) => connectHref(data.provider, at as ConnectStep)} state={history.stay} />
      {step === 1 ? (
        <>
          <DialogBody>
            <h3>Make a key in {data.name}</h3>
            <dl className="dkv">
              <dt>Open</dt>
              <dd>
                <Link to={data.make.href}>{data.make.where}</Link>
              </dd>
              <dt>Press</dt>
              <dd>{data.make.press}</dd>
              {data.make.name ? (
                <>
                  <dt>Name it</dt>
                  <dd>{data.make.name}</dd>
                </>
              ) : null}
            </dl>
            <div className="fg">
              <div className="lb">{data.make.scopesLabel}</div>
              <div className="chips">
                {data.make.scopes.map((scope) => (
                  <span className="chip" key={scope}>
                    {scope}
                  </span>
                ))}
              </div>
            </div>
            <p className="note">{data.make.then}</p>
          </DialogBody>
          <DialogFoot>
            <Button onPress={() => history.next(connectHref(data.provider, 2))}>Next</Button>
          </DialogFoot>
        </>
      ) : step === 2 ? (
        <form onSubmit={(event) => void keep(event)}>
          <DialogBody>
            <h3>Paste the key</h3>
            {data.canStore ? null : (
              <p className="dsay wt" role="alert">
                {data.noKey}
              </p>
            )}
            <div className="fg">
              <label className="lb" htmlFor="connect-key">
                {data.fields.key.label}
              </label>
              <span className="fld">
                {/* The step was opened to paste it. */}
                <input id="connect-key" name="key" type="password" required maxLength={420} autoComplete="off" spellCheck={false} placeholder={data.fields.key.placeholder} autoFocus value={key} onChange={(event) => setKey(event.target.value)} />
              </span>
              {stored ? <p className="note">The key ending …{stored.hint} is replaced only once this one passes its test.</p> : null}
            </div>
            {data.fields.extra ? (
              <div className="fg">
                <label className="lb" htmlFor="connect-extra">
                  {data.fields.extra.label} <span className="mu">optional</span>
                </label>
                <span className="fld">
                  <input id="connect-extra" name="extra" type="password" maxLength={100} autoComplete="off" spellCheck={false} placeholder={data.fields.extra.placeholder} value={extra} onChange={(event) => setExtra(event.target.value)} />
                </span>
                <p className="note">{data.fields.extra.note}</p>
              </div>
            ) : null}
            {data.fields.hosts ? (
              <div className="fg">
                <label className="lb" htmlFor="connect-host">
                  Region
                </label>
                <span className="fld">
                  <select id="connect-host" name="host" value={host} onChange={(event) => setHost(event.target.value)}>
                    {data.fields.hosts.map((one) => (
                      <option key={one.value} value={one.value}>
                        {one.words}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
            ) : null}
            <p className="note">The next step makes one read call to {data.name} with it. Nothing is kept unless that call passes.</p>
            <Refusal problem={problem} />
          </DialogBody>
          <DialogFoot said={KEPT}>
            {back}
            <Button type="submit" disabled={!data.canStore} pending={press.pending(keepKey)}>
              Test and keep
            </Button>
          </DialogFoot>
        </form>
      ) : (
        <>
          <DialogBody>
            <h3>Test it</h3>
            {problem ? (
              <Refusal problem={problem} />
            ) : stored?.readable ? (
              <div className="grp">
                <div className="r">
                  <StatusMark symbol="ok" word="Passed" />
                  <span className="bx">
                    <span className="tt">{data.name}</span>
                    <span className="mt">
                      {found ?? `Key …${stored.hint}`}, tested {stored.tested}
                    </span>
                  </span>
                </div>
              </div>
            ) : stored?.readable === null ? (
              <p className="dsay wt">A key is kept, and is opened once the console is connected to GitHub.</p>
            ) : stored ? (
              <p className="dsay bad" role="alert">
                The stored key can no longer be read. Paste it again in step 2.
              </p>
            ) : (
              <p className="dsay">No key is kept yet. Paste one in step 2.</p>
            )}
            {data.next && stored?.readable ? <p className="note">{data.next}</p> : null}
          </DialogBody>
          <DialogFoot>
            {back}
            {stored?.readable ? (
              <Button quiet pending={press.pending(testKey)} onPress={() => void again()}>
                Test again
              </Button>
            ) : null}
            <Button onPress={close}>Done</Button>
          </DialogFoot>
        </>
      )}
    </Dialog>
  );
}

/** Health › Overview with one provider's Connect dialog over it (#7405). Opened with no step, it starts where the provider is: at the test once a key is kept. */
export function HealthConnectPage() {
  const { close } = useDialogHistory(HEALTH_PATH);
  const { search, data, refused } = useConnect();
  const step = connectStepOf(search.get("step")) ?? (data?.stored ? 3 : 1);
  useEffect(() => {
    if (data) document.title = `Connect ${data.name} · Health · Frapp Console`;
  }, [data]);
  return (
    <>
      <HealthPage />
      {data ? (
        <ConnectDialog key={`${data.provider}`} data={data} step={step} />
      ) : refused ? (
        <ClosedDialog title="Connect" words={refused} onClose={close} />
      ) : null}
    </>
  );
}

/** Health › Overview with Disconnect over it: what stops, and one press. */
export function HealthDisconnectPage() {
  const { close } = useDialogHistory(HEALTH_PATH);
  const { data, refused } = useConnect();
  const press = useDialogPress();
  const [problem, setProblem] = useState<string | null>(null);
  if (refused) return (
    <>
      <HealthPage />
      <ClosedDialog title="Disconnect" words={refused} onClose={close} />
    </>
  );
  /** Disconnect: the dialog waits on its answer to close, and Overview behind it stays live. */
  const disconnect = async () => {
    if (!data) return;
    setProblem(null);
    const answer = await press.send(`disconnect-${data.provider}`, `Disconnect ${data.name}`, DISCONNECT_PATH, { provider: data.provider }, "Nothing was removed.");
    if (!answer) return;
    if ("problem" in answer) setProblem(answer.problem);
    else {
      // Overview says how it ended as the dialog steps back to it.
      carryLine(HEALTH_PATH, answer.notice);
      close();
    }
  };
  return (
    <>
      <HealthPage />
      {data ? (
        data.disconnect ? (
          <Dialog title={`Disconnect ${data.name}`} onClose={close}>
            <DialogBody>
              <p>{data.disconnect}</p>
              <Refusal problem={problem} />
            </DialogBody>
            <DialogFoot>
              <Button quiet onPress={close}>
                Cancel
              </Button>
              <Button pending={data ? press.pending(`disconnect-${data.provider}`) : false} onPress={() => void disconnect()}>
                Disconnect {data.name}
              </Button>
            </DialogFoot>
          </Dialog>
        ) : (
          <ClosedDialog title={`Disconnect ${data.name}`} words={`No key for ${data.name} is kept in the console.`} onClose={close} />
        )
      ) : null}
    </>
  );
}
