import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { answerOf, postForm } from "../api.js";
import { useBack } from "../back.js";
import { Button } from "../kit/button.js";
import { CopyButton } from "../kit/copy.js";
import { Dialog, DialogBody, DialogFoot, Refusal } from "../kit/dialog.js";
import { carryLine, takeLine, useDialogHistory } from "../kit/dialog-history.js";
import { Face } from "../kit/face.js";
import { Failed } from "../kit/failed.js";
import { Icon } from "../kit/icon.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { confirmed, usePress, type Outcome } from "../kit/press.js";
import { StatusMark } from "../kit/status-mark.js";
import { Steps } from "../kit/steps.js";
import { useLanded } from "../landed.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import {
  ACCOUNTS_ADDRESS_PATH,
  ACCOUNTS_PATH,
  ACCOUNTS_READ,
  ACCOUNTS_REMOVE_PATH,
  ACCOUNTS_TEST_PATH,
  depthOf,
  GATEWAY_PATH,
  LIMIT_CLEAR_PATH,
  LIMIT_PATH,
  removeHref,
  replaceHref,
  SETTINGS_PATH,
  SETUP_STEPS,
  setupHref,
  setupStepOf,
  type AccountRow,
  type AccountsAnswer,
  type AccountsData,
  type SetupStep,
  type StartLine,
  type TaskDepth,
} from "../routes.js";
import { Notice, type Line } from "../kit/notice.js";


/** Sent with a token, said on every form that holds one. */
const SEALED = "Kept sealed, sent only to Anthropic, never shown again";
/** Asked before a dialog with a token typed in it closes: the token is kept nowhere, and Claude shows it once. */
const TOKEN_UNSAVED = "The token typed is kept nowhere, and Claude shows it only once. Leave without saving it?";
const mayLeave = (token: string) => !token || window.confirm(TOKEN_UNSAVED);

/**
 * One write on Starting agents, sent with its press's signal (kit/press.tsx, #7647). `then` acts on the answer first (a
 * dialog closes, carrying its line), and only then is the page read again, in the background: a read that takes away
 * what a dialog is open on closes it, and a dialog gone can no longer say where to go. A refusal is the answer's `problem`.
 */
function useAccountsSend() {
  const client = useQueryClient();
  return async (path: string, fields: Record<string, string>, signal: AbortSignal, then?: (answer: AccountsAnswer) => void): Promise<AccountsAnswer> => {
    let answer: AccountsAnswer;
    try {
      answer = await answerOf<AccountsAnswer>(await postForm(path, fields, signal));
    } catch {
      // No answer: settled by the press's one-time value (#7787), and a refusal only once that confirms one.
      const settled = await confirmed(signal);
      answer = settled.ok ? { notice: settled.words ?? "Saved." } : { problem: settled.words };
    }
    then?.(answer);
    void client.invalidateQueries({ queryKey: ACCOUNTS_READ.key });
    return answer;
  };
}

/** An answer as a press's outcome. A notice the server marks bad (a test agent that did not start) is not done, so its toast offers Retry. */
const accountOutcome = (answer: AccountsAnswer): Outcome => ("problem" in answer ? { ok: false, words: answer.problem } : answer.bad ? { ok: false, words: answer.notice } : { ok: true, words: answer.notice || null });
/** The words a quiet press left, for a dialog's own Refusal. */
const refusalOf = (outcome: Outcome | null) => (outcome && !outcome.ok ? outcome.words : null);

/** The keys of the presses on one account, so a press made from its row and from its setup is the same press, sent once. */
const keys = {
  test: (label: string, depth: TaskDepth) => `test-${depth}-${label}`,
  address: (label: string, depth: TaskDepth) => `address-${depth}-${label}`,
  remove: (label: string, depth: TaskDepth) => `remove-${depth}-${label}`,
  limit: (label: string) => `limit-${label}`,
};

/** One start as a row. Its session's own page is offered only to the account's person, whose Claude it opens in. */
function StartRowView({ start }: { start: StartLine }) {
  return (
    <div className="r acs">
      <StatusMark symbol={start.symbol} word={start.word} />
      <span className="bx">
        <span className="tt el">
          {start.issue ? (
            <>
              <Link to={start.issue.href}>{start.title}</Link> <span className="mono mu">#{start.issue.number}</span>
            </>
          ) : (
            start.title
          )}
        </span>
        <span className="mt">{start.detail}</span>
      </span>
      {start.sessionHref ? (
        <Link to={start.sessionHref} className="btn gh">
          Open session
        </Link>
      ) : null}
    </div>
  );
}

/** The seven days' tool calls as small bars, oldest on the left: a day with none is a short grey tick. */
function DayBars({ days, words }: { days: NonNullable<AccountRow["days"]>; words: string }) {
  const width = 8;
  const gap = 4;
  const tall = 28;
  const top = Math.max(1, ...days.map((day) => day.calls));
  const wide = Math.max(1, days.length * (width + gap) - gap);
  return (
    <svg className="acb" width={wide} height={tall} viewBox={`0 0 ${wide} ${tall}`} role="img" aria-label={words}>
      {days.map((day, index) => {
        const x = index * (width + gap);
        if (day.calls <= 0) return <rect key={day.day} className="z" x={x} y={tall - 2} width={width} height={2} rx={1} />;
        const high = Math.max(3, Math.round((day.calls / top) * tall));
        return (
          <rect key={day.day} x={x} y={tall - high} width={width} height={high} rx={2}>
            <title>{day.said}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/** Marking one's own account at its limit for a while, or saying the limit has lifted. Each is a press of its own, said in its toast. */
function LimitControl({ account, data }: { account: AccountRow; data: AccountsData }) {
  const [hours, setHours] = useState(String(data.limitDefault));
  const press = usePress();
  const send = useAccountsSend();
  const key = keys.limit(account.label);
  if (account.presses.includes("clear_limit"))
    return (
      <span className="alim">
        <Button quiet pending={press.pending(key)} onPress={() => void press.run(key, `${account.label}: its limit has lifted`, async (signal) => accountOutcome(await send(LIMIT_CLEAR_PATH, { label: account.label }, signal)))}>
          Its limit has lifted
        </Button>
      </span>
    );
  if (!account.presses.includes("mark_limit")) return null;
  return (
    <form
      className="alim"
      onSubmit={(event) => {
        event.preventDefault();
        void press.run(key, `Mark ${account.label} at its limit`, async (signal) => accountOutcome(await send(LIMIT_PATH, { label: account.label, hours }, signal)));
      }}
    >
      <label className="mu">
        At its limit for{" "}
        <select value={hours} onChange={(event) => setHours(event.target.value)} aria-label={`How long ${account.label} is at its limit`}>
          {data.limitHours.map((one) => (
            <option key={one.value} value={one.value}>
              {one.words}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" quiet pending={press.pending(key)}>
        Mark
      </Button>
    </form>
  );
}

/** One account's row. Its presses each run on their own and are said in their toasts; the setup, Replace and Remove open as dialogs. */
function AccountRowView({ account, data }: { account: AccountRow; data: AccountsData }) {
  const dialog = useDialogHistory(ACCOUNTS_PATH);
  const press = usePress();
  const send = useAccountsSend();
  const test = (depth: TaskDepth) => {
    const key = keys.test(account.label, depth);
    return {
      onPress: () =>
        void press.run(key, depth === "deep" ? `Test the deep task of ${account.label}` : `Start a test agent in ${account.label}`, async (signal) =>
          accountOutcome(await send(ACCOUNTS_TEST_PATH, { label: account.label, ...(depth === "deep" ? { depth } : {}) }, signal)),
        ),
      disabled: press.pending(key),
    };
  };
  const items: MenuItem[] = [
    ...(account.presses.includes("test") ? [{ label: "Start a test agent", ...test("standard") }] : []),
    // The deep task (#7010): a second saved task on a stronger model, set up the same step by step.
    ...(account.presses.includes("add_deep") ? [{ label: "Add a deep task", onPress: () => dialog.open(setupHref(account.label, undefined, "deep")) }] : []),
    ...(account.presses.includes("test_deep") ? [{ label: "Test the deep task", ...test("deep") }] : []),
    ...(account.presses.includes("replace_deep") ? [{ label: "Replace the deep task", onPress: () => dialog.open(setupHref(account.label, 3, "deep")) }] : []),
    ...(account.presses.includes("remove_deep") ? [{ label: "Remove the deep task", onPress: () => dialog.open(removeHref(account.label, "deep")) }] : []),
    ...(account.presses.includes("remove") ? [{ label: "Remove the start address", onPress: () => dialog.open(removeHref(account.label)) }] : []),
  ];
  return (
    <div className="r acr" id={account.anchor}>
      <Face name={account.label} square />
      <span className="bx">
        <span className="tt el">{account.label}</span>
        {account.lines.map((line, index) => (
          <span key={index} className={`mt${line.warn ? " acw" : ""}`}>
            {line.href ? <Link to={line.href}>{line.text}</Link> : line.text}
          </span>
        ))}
        {account.own ? <LimitControl account={account} data={data} /> : null}
      </span>
      {account.days ? <DayBars days={account.days} words={account.daysWords} /> : null}
      <StatusMark symbol={account.symbol} word={account.word} />
      <span className="aca">
        {account.stale ? <CopyButton text={data.prompt.text} label="Copy the prompt" /> : null}
        {account.presses.includes("set_up") ? (
          <Button quiet onPress={() => dialog.open(setupHref(account.label))}>
            Set up
          </Button>
        ) : null}
        {account.presses.includes("replace") ? (
          <Button quiet onPress={() => dialog.open(replaceHref(account.label))}>
            Replace
          </Button>
        ) : null}
        <Menu label={`More for ${account.label}`} items={items} />
      </span>
    </div>
  );
}

/** The token and the address Claude hands back, the token first because Claude shows it first and only once. The address typed is kept after a refusal; the token never is. */
function AddressFields({ replacing, url, setUrl, token, setToken }: { replacing: boolean; url: string; setUrl: (url: string) => void; token: string; setToken: (token: string) => void }) {
  return (
    <>
      <div className="fg">
        <label className="lb" htmlFor="acc-token">
          Token
        </label>
        <span className="fld">
          {/* The dialog was opened to paste it. */}
          <input id="acc-token" name="token" type="password" required maxLength={420} autoComplete="off" spellCheck={false} placeholder="sk-ant-oat01-…" autoFocus value={token} onChange={(event) => setToken(event.target.value)} />
        </span>
        <p className="note">{replacing ? "Regenerate, in the task's Edit dialog, makes a new one. The one stored here then stops working." : "Shown once, in the API token dialog, as soon as the task is created."}</p>
      </div>
      <div className="fg">
        <label className="lb" htmlFor="acc-url">
          Address
        </label>
        <span className="fld">
          <input id="acc-url" name="url" type="url" required maxLength={200} autoComplete="off" spellCheck={false} placeholder="https://api.anthropic.com/v1/claude_code/routines/…/fire" value={url} onChange={(event) => setUrl(event.target.value)} />
        </span>
        <p className="note">{"The Fire URL, in the task's Edit dialog under its API trigger."}</p>
      </div>
    </>
  );
}

/**
 * A start address stored for one account: the setup's third step, and Replace. Saved, it goes where the server says. A
 * quiet press (kit/press.tsx): its refusal is said in the dialog, which keeps the address typed; its Save alone waits.
 */
function useAddressForm(label: string, from: "setup" | "replace", onSaved: (answer: Extract<AccountsAnswer, { href: string }>) => void, depth: TaskDepth = "standard") {
  const press = usePress();
  const send = useAccountsSend();
  const key = keys.address(label, depth);
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (press.pending(key)) return;
    setProblem(null);
    const fields = { label, url, token, ...(from === "replace" ? { from } : {}), ...(depth === "deep" ? { depth } : {}) };
    // The token is never kept in the page past a press, saved or not.
    setToken("");
    const outcome = await press.run(
      key,
      `Save the start address of ${label}`,
      async (signal) =>
        accountOutcome(
          await send(ACCOUNTS_ADDRESS_PATH, fields, signal, (said) => {
            if ("href" in said) onSaved(said);
          }),
        ),
      { quiet: true },
    );
    setProblem(refusalOf(outcome));
  };
  return { pending: press.pending(key), url, setUrl, token, setToken, problem, save };
}

function Fact({ label, value, more }: { label: string; value: ReactNode; more?: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>
        <span>{value}</span>
        {more ? <span className="fa">{more}</span> : null}
      </dd>
    </>
  );
}

/** The task's prompt, with its copy button. */
function PromptBlock({ data, title }: { data: AccountsData; title: string }) {
  return (
    <section className="st" aria-label={title}>
      <h3 className="sec">
        {title}
        <span className="tail">
          <CopyButton text={data.prompt.text} label="Copy the prompt" />
        </span>
      </h3>
      <pre className="dpr" tabIndex={0}>
        {data.prompt.text}
      </pre>
    </section>
  );
}

/**
 * Setting an account up, as a dialog over Starting agents (Paul 12-04, #6857): one step a screen, each with Back and
 * Next, and the step in the address, so the browser's Back steps back. The first two steps happen on Claude, where the
 * console cannot see, so they only say what to pick there. The third takes the two values Claude hands back; the
 * fourth starts a test agent and shows what came of it.
 */
function SetupDialog({ account, data, step, depth, onLine }: { account: AccountRow; data: AccountsData; step: SetupStep; depth: TaskDepth; onLine: (line: Line) => void }) {
  const history = useDialogHistory(ACCOUNTS_PATH);
  const label = account.label;
  const close = history.close;
  // The deep task (#7010) is set up the same way, as a second task: what is stored and tested is its own.
  const deep = depth === "deep";
  const ready = deep ? account.deep.ready : account.ready;
  const lastTest = deep ? account.deep.lastTest : account.lastTest;
  const tested = lastTest?.symbol === "ok";
  const hrefAt = (at: SetupStep) => setupHref(label, at, depth);
  // A step on Claude counts as done once the setup has moved past it; the two the console can see, when it sees them.
  const done = (at: number) => (at === 4 ? tested : at === 3 ? ready : ready || at < step);
  const address = useAddressForm(
    label,
    "setup",
    (answer) => {
      onLine({ bad: false, words: answer.notice });
      history.next(answer.href);
    },
    depth,
  );
  // The test waits inside the dialog, its button alone pending: what came of it is the start drawn above it once the page is read again.
  const press = usePress();
  const send = useAccountsSend();
  const testKey = keys.test(label, depth);
  const testing = press.pending(testKey);
  const [testProblem, setTestProblem] = useState<string | null>(null);
  const startTest = async () => {
    setTestProblem(null);
    const outcome = await press.run(testKey, `Start a test agent in ${label}`, async (signal) => accountOutcome(await send(ACCOUNTS_TEST_PATH, { label, from: "setup", ...(deep ? { depth } : {}) }, signal)), { quiet: true });
    setTestProblem(refusalOf(outcome));
    if (outcome?.ok && outcome.words) onLine({ bad: false, words: outcome.words });
  };
  const back =
    step > 1 ? (
      <Button quiet onPress={() => mayLeave(address.token) && history.back(hrefAt((step - 1) as SetupStep))}>
        Back
      </Button>
    ) : null;
  const next = <Button onPress={() => history.next(hrefAt((step + 1) as SetupStep))}>Next</Button>;

  return (
    <Dialog title={deep ? `Add a deep task to ${label}` : `Set up ${label}`} onClose={close} unsaved={step === 3 && address.token ? TOKEN_UNSAVED : null}>
      <Steps names={SETUP_STEPS} step={step} done={done} hrefOf={(at) => hrefAt(at as SetupStep)} state={history.stay} />
      {step === 1 ? (
        <>
          <DialogBody>
            <h3>{deep ? "Make a second scheduled task" : "Make a scheduled task"}</h3>
            <dl className="dkv">
              <Fact label="On Claude" value={<Link to={data.tasks.href}>{data.tasks.label}</Link>} more={`signed in to ${label}`} />
              <Fact label="Press" value="New task" more="then Set up manually, if a menu opens" />
              {deep ? <Fact label="Model" value={data.deepModel.value} more={data.deepModel.more} /> : null}
              <Fact label="Prompt" value={data.prompt.version} more="not expected to change again" />
            </dl>
            <PromptBlock data={data} title="Its prompt" />
          </DialogBody>
          <DialogFoot>{next}</DialogFoot>
        </>
      ) : step === 2 ? (
        <>
          <DialogBody>
            <h3>Give it a repository and an API trigger</h3>
            <dl className="dkv">
              <Fact label="Repository" value={data.tasks.repository} />
              <Fact label="Trigger" value="API" />
              <Fact label="Connectors" value="The console's connector stays on" more="under Advanced settings" />
              <Fact label="Then" value="Create" />
            </dl>
          </DialogBody>
          <DialogFoot>
            {back}
            {next}
          </DialogFoot>
        </>
      ) : step === 3 ? (
        <form onSubmit={(event) => void address.save(event)}>
          <DialogBody>
            <h3>Paste what Claude hands back</h3>
            {data.canStore ? null : (
              <p className="dsay wt" role="alert">
                {data.noKey}
              </p>
            )}
            <AddressFields replacing={ready} url={address.url} setUrl={address.setUrl} token={address.token} setToken={address.setToken} />
            <Refusal problem={address.problem} />
          </DialogBody>
          <DialogFoot said={SEALED}>
            {back}
            <Button type="submit" disabled={!data.canStore} pending={address.pending}>
              Save
            </Button>
          </DialogFoot>
        </form>
      ) : (
        <>
          <DialogBody>
            <h3>Start a test agent</h3>
            <div className="grp">
              {lastTest ? (
                <StartRowView start={lastTest} />
              ) : (
                <div className="r">
                  <span className="mt">{ready ? "None started yet." : "It has no start address yet."}</span>
                </div>
              )}
            </div>
            <Refusal problem={testProblem} />
          </DialogBody>
          <DialogFoot>
            {back}
            {tested ? (
              <>
                <Button quiet disabled={!ready} pending={testing} onPress={() => void startTest()}>
                  Test again
                </Button>
                <Button onPress={close}>Done</Button>
              </>
            ) : (
              <Button disabled={!ready} pending={testing} onPress={() => void startTest()}>
                Start a test agent
              </Button>
            )}
          </DialogFoot>
        </>
      )}
    </Dialog>
  );
}

/** Replacing a stored start address (#6880): one form and one press, with no confirm. The old one is overwritten. */
function ReplaceDialog({ account, data }: { account: AccountRow; data: AccountsData }) {
  const { close } = useDialogHistory(ACCOUNTS_PATH);
  const address = useAddressForm(account.label, "replace", (answer) => {
    carryLine(ACCOUNTS_PATH, answer.notice);
    close();
  });
  return (
    <Dialog title={`Replace the start address of ${account.label}`} onClose={close} unsaved={address.token ? TOKEN_UNSAVED : null}>
      <form onSubmit={(event) => void address.save(event)}>
        <DialogBody>
          {data.canStore ? null : (
            <p className="dsay wt" role="alert">
              {data.noKey}
            </p>
          )}
          {account.overwrites ? <p className="note">{account.overwrites}</p> : null}
          <AddressFields replacing url={address.url} setUrl={address.setUrl} token={address.token} setToken={address.setToken} />
          <Refusal problem={address.problem} />
        </DialogBody>
        <DialogFoot said={SEALED}>
          <Button quiet onPress={() => mayLeave(address.token) && close()}>
            Cancel
          </Button>
          <Button type="submit" disabled={!data.canStore} pending={address.pending}>
            Save
          </Button>
        </DialogFoot>
      </form>
    </Dialog>
  );
}

/** Removing a start address, which is hard on purpose (#6880): it names what stops working, and asks for the account's name typed out first. The server holds to it too. */
function RemoveDialog({ account, depth }: { account: AccountRow; depth: TaskDepth }) {
  const deep = depth === "deep";
  const { close } = useDialogHistory(ACCOUNTS_PATH);
  // A quiet press: it waits inside the dialog, its refusal said there with the name still typed; the page behind stays live.
  const press = usePress();
  const send = useAccountsSend();
  const key = keys.remove(account.label, depth);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async (event: FormEvent) => {
    event.preventDefault();
    if (press.pending(key)) return;
    setProblem(null);
    const outcome = await press.run(
      key,
      deep ? `Remove the deep task of ${account.label}` : `Remove the start address of ${account.label}`,
      async (signal) =>
        accountOutcome(
          await send(ACCOUNTS_REMOVE_PATH, { label: account.label, typed, ...(deep ? { depth } : {}) }, signal, (said) => {
            if ("problem" in said) return;
            carryLine(ACCOUNTS_PATH, said.notice);
            close();
          }),
        ),
      { quiet: true },
    );
    setProblem(refusalOf(outcome));
  };
  return (
    <Dialog title={deep ? `Remove the deep task of ${account.label}` : `Remove the start address of ${account.label}`} onClose={close}>
      <form onSubmit={(event) => void remove(event)}>
        <DialogBody>
          <p>
            {deep
              ? `Deep agents can no longer be started in ${account.label}; standard ones still are. Its second scheduled task on Claude stays, and adding it again needs the token and the address pasted in again.`
              : `Agents can no longer be started in ${account.label}${account.deep.ready ? ", and its deep task goes too" : ""}. Its scheduled task on Claude stays, and starting again there needs the token and the address pasted in again.`}
          </p>
          <div className="fg">
            <label className="lb" htmlFor="acc-typed">
              {"Type the account's name to remove it"}
            </label>
            <span className="fld">
              {/* The dialog was opened to do this. */}
              <input id="acc-typed" name="typed" required maxLength={80} autoComplete="off" spellCheck={false} autoCapitalize="off" placeholder={account.label} autoFocus value={typed} onChange={(event) => setTyped(event.target.value)} />
            </span>
          </div>
          <Refusal problem={problem} />
        </DialogBody>
        <DialogFoot>
          <Button quiet onPress={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={typed.trim() !== account.label} pending={press.pending(key)}>
            {deep ? "Remove the deep task" : "Remove the start address"}
          </Button>
        </DialogFoot>
      </form>
    </Dialog>
  );
}

/**
 * Starting agents (#7405): which Claude accounts an agent can be started in, what was started, and the task's prompt.
 * An account's row says its one state by the rule Health › Agents draws with, what it needs, what it can reach and its
 * usage; its own person sets it up, replaces or removes its address, starts a test agent and marks its limit. The setup
 * (`?setup=<account>&step=`), Replace and Remove are dialogs over the page, each an address of its own.
 */
function AccountsView({ over }: { over: "replace" | "remove" | null }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { data, isError } = useQuery(queryOf<AccountsData>(ACCOUNTS_READ));
  const back = useBack(SETTINGS_PATH);
  const landed = useLanded();
  // A dialog that closed with a line (Replace and Remove are routes of their own, so this page is drawn afresh) carries it here.
  const [line, setLine] = useState<Line>(() => {
    const words = takeLine(ACCOUNTS_PATH);
    return words ? { bad: false, words } : null;
  });
  const shown = line ?? (landed ? { bad: landed.kind === "bad", words: landed.words } : null);

  useEffect(() => {
    document.title = "Starting agents · Frapp Console";
  }, []);

  // A dialog opens only on one of this reader's own accounts: Replace and Remove on one with an address. Anything else closes.
  const asked = over ? search.get("label") : search.get("setup");
  // The deep task's dialogs (#7010) open only on an account whose standard task is stored; removing it, only on one that has it.
  const depth = depthOf(search.get("depth"));
  const opens = (one: AccountRow) => (over === null ? depth === "standard" || one.ready : over === "remove" && depth === "deep" ? one.deep.ready : one.ready);
  const account = asked === null ? undefined : data?.accounts.find((one) => one.own && one.label === asked && opens(one));
  useEffect(() => {
    if (data && asked !== null && !account) void navigate(ACCOUNTS_PATH, { replace: true });
  }, [data, asked, account, navigate]);
  const step = setupStepOf(search.get("step")) ?? ((depth === "deep" ? account?.deep.ready : account?.ready) ? 4 : 1);

  return (
    <>
      <header className="hd">
        <button type="button" className="ib" onClick={back} aria-label="Back" title="Back">
          <Icon name="back" />
        </button>
        <h1>Starting agents</h1>
        <span className="fx" />
      </header>
      <div className="col acc">
        <Failed failed={isError} />
        <Notice line={shown} />
        {data ? (
          <>
            {data.canStore ? null : (
              <p className="note bad" role="alert">
                {data.noKey}
              </p>
            )}
            <div className="acg">
              <div className="stk">
                <section className="st" aria-label="Claude accounts">
                  <h2 className="sec">
                    Claude accounts <span className="n">{data.accounts.length}</span>
                    <Link to={GATEWAY_PATH} className="tail">
                      MCP gateway
                    </Link>
                  </h2>
                  <div className="grp">
                    {data.accounts.length ? (
                      data.accounts.map((one) => <AccountRowView key={one.anchor} account={one} data={data} />)
                    ) : (
                      <div className="r">
                        <span className="mt">No Claude account is connected.</span>
                      </div>
                    )}
                  </div>
                </section>
                <section className="st" aria-label="Started">
                  <h2 className="sec">
                    Started {data.started.length ? <span className="n">{data.started.length}</span> : null}
                  </h2>
                  <div className="grp">
                    {data.started.length ? (
                      data.started.map((start) => <StartRowView key={start.id} start={start} />)
                    ) : (
                      <div className="r">
                        <span className="mt">Nothing has been started.</span>
                      </div>
                    )}
                  </div>
                </section>
              </div>
              <div className="stk">
                <section className="st" aria-label="The task's prompt">
                  <h2 className="sec">
                    {"The task's prompt"}
                    <span className="tail">
                      <CopyButton text={data.prompt.text} label="Copy the prompt" />
                    </span>
                  </h2>
                  <div className="grp">
                    <pre className="acp" tabIndex={0}>
                      {data.prompt.text}
                    </pre>
                  </div>
                </section>
              </div>
            </div>
          </>
        ) : null}
      </div>
      {data && account ? (
        over === "replace" ? (
          <ReplaceDialog account={account} data={data} />
        ) : over === "remove" ? (
          <RemoveDialog account={account} depth={depth} />
        ) : (
          <SetupDialog key={`${account.label}-${depth}`} account={account} data={data} step={step} depth={depth} onLine={setLine} />
        )
      ) : null}
    </>
  );
}

export const AccountsPage = () => <AccountsView over={null} />;
export const AccountsReplacePage = () => <AccountsView over="replace" />;
export const AccountsRemovePage = () => <AccountsView over="remove" />;
