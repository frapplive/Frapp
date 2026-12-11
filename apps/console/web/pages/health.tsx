import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router";

import { getJson, leave, postForm } from "../api.js";
import { Failed } from "../kit/failed.js";
import { Button, LinkButton } from "../kit/button.js";
import { NO_ANSWER, outcomeOf, TIMED_OUT, usePress, type Outcome } from "../kit/press.js";
import { Chart } from "../kit/chart.js";
import { MeterCell, useMinute } from "../kit/meter.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { Dialog, DialogBody, DialogFoot, Refusal } from "../kit/dialog.js";
import { PageHeader } from "../kit/page-header.js";
import { takeLine } from "../kit/dialog-history.js";
import { useLanded } from "../landed.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { AGENTS_PATH, AGENTS_READ, CONNECT_PATH, DISCONNECT_PATH, HEALTH_PATH, METER_CONNECT_PATH, type MeterConnectAnswer, HEALTH_READ, HEALTH_TABS, UPTIME_READ, USAGE_HISTORY_PATH, type AgentsData, type HealthData, type HealthLine, type UptimeData, type UsageHistory } from "../routes.js";

/**
 * Health (#7183): tabs across the top, three of them drawn here. Overview is
 * each domain's state, the open incidents, the console's own lines, the
 * checks on main and the accounts that are not Ready. Uptime is each domain's
 * 30 days. Agents is every Claude account with its state. Speed, Errors and
 * Deploys are in health-tabs.tsx (#7184). Every word a row says comes from
 * the server.
 */

export function useTitle(tab: string) {
  useEffect(() => {
    document.title = `${tab === "Overview" ? "Health" : `${tab} · Health`} · Frapp Console`;
  }, [tab]);
}

/**
 * Health's tab row. Every tab is a bare path, so its tab is marked by the path alone: Speed stays marked on
 * `?source=api` and Errors on `?errors=all`.
 */
export function Header() {
  const { pathname } = useLocation();
  // The key dialogs open over Overview (#7405), whose tab stays marked under them.
  const over = pathname.startsWith(CONNECT_PATH) || pathname.startsWith(DISCONNECT_PATH);
  return <PageHeader title="Health" tabs={HEALTH_TABS} current={over ? HEALTH_PATH : pathname} />;
}

/** A spend against its cap, drawn as a bar under the words: every length an attribute, so no style is written into the page. */
function Meter({ meter }: { meter: NonNullable<HealthLine["meter"]> }) {
  const share = meter.of > 0 ? Math.min(1, Math.max(0, meter.used / meter.of)) : 0;
  return (
    <svg className="mtr" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label={meter.said}>
      <rect className="mtb" x="0" y="0" width="100" height="6" rx="3" />
      {share > 0 ? <rect className="mtu" x="0" y="0" width={(share * 100).toFixed(2)} height="6" rx="3" /> : null}
    </svg>
  );
}

/** One of the console's lines: its state, what it is, what it says, and the presses it carries. */
function LineRow({ line }: { line: HealthLine }) {
  return (
    <div className="r hl">
      <StatusMark symbol={line.symbol} word={line.word} />
      <span className="bx">
        <span className="tt">{line.label}</span>
        <span className="mt">{line.href ? <Link to={line.href}>{line.value}</Link> : line.value}</span>
        {line.meter ? <Meter meter={line.meter} /> : null}
      </span>
      {line.actions.length ? (
        <span className="ra">
          {line.actions.map((action) => (
            // A key dialog opens over Overview as one entry of the history, which closing it steps back over (web/kit/dialog-history.ts).
            <LinkButton key={action.href} to={action.href} quiet state={action.href.startsWith(CONNECT_PATH) || action.href.startsWith(DISCONNECT_PATH) ? { depth: 1, rooted: true } : undefined}>
              {action.label}
            </LinkButton>
          ))}
        </span>
      ) : null}
    </div>
  );
}

type Incident = NonNullable<HealthData["incidents"]>[number];

/** One open incident and its one action. Its Investigate waits on its own press only (#7647). */
function IncidentRow({ incident, onInvestigate, pending }: { incident: Incident; onInvestigate: (number: number) => void; pending: boolean }) {
  const action = incident.investigate;
  return (
    <div className="r">
      <StatusMark symbol={incident.symbol} word={incident.word} />
      <span className="bx">
        <span className="tt el">
          <Link to={incident.href}>{incident.title}</Link>
        </span>
        <span className="mt el">{incident.detail}</span>
      </span>
      {action?.kind === "press" ? (
        <Button quiet label={`Investigate #${incident.number}`} onPress={() => onInvestigate(incident.number)} pending={pending}>
          Investigate
        </Button>
      ) : action?.kind === "link" ? (
        <LinkButton to={action.href} quiet>
          {action.label}
        </LinkButton>
      ) : action?.kind === "words" ? (
        <span className="mt">{action.words}</span>
      ) : null}
    </div>
  );
}

/** Health › Overview. */
export function HealthPage() {
  useTitle("Overview");
  const client = useQueryClient();
  const { data, isError } = useQuery(queryOf<HealthData>(HEALTH_READ));
  // Every press runs on its own (kit/press.tsx, #7647): its own button waits, and its toast says how it ended.
  const press = usePress();
  // How a server write that landed here ended (Disconnect, notice.ts).
  const notice = useLanded();
  // What a key dialog closed with (Disconnect), carried to Overview as it steps back to it.
  const [carried] = useState(() => takeLine(HEALTH_PATH));

  /** "Investigate" (#7059): the press is the yes to look. Its toast says what came of it, and the rows are read again. */
  const investigate = (number: number) =>
    void press.run(`investigate-${number}`, `Investigate #${number}`, async (signal): Promise<Outcome> => {
      let outcome: Outcome;
      try {
        const response = await postForm(`/issues/${number}/investigate`, { back: HEALTH_PATH }, signal);
        outcome = outcomeOf(response, (await response.json().catch(() => null)) as { notice?: string; problem?: string } | null);
      } catch {
        outcome = { ok: false, words: signal.aborted ? TIMED_OUT : NO_ANSWER };
      }
      void client.invalidateQueries({ queryKey: HEALTH_READ.key });
      return outcome;
    });

  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        {data?.unread ? (
          <p className="note bad" role="status">
            {data.unread}
          </p>
        ) : null}
        {notice ? (
          <p className={`note${notice.kind === "bad" ? " bad" : ""}`} role="status">
            {notice.words}
          </p>
        ) : carried ? (
          <p className="note" role="status">
            {carried}
          </p>
        ) : null}
        <div className="g21">
          <div className="stack">
            <Section title="Domains">
              {(data?.domains ?? []).map((domain) => (
                <Row key={domain.key} to={domain.href} mark={<StatusMark symbol={domain.symbol} word={domain.word} />} title={domain.name} detail={domain.ms ? `${domain.word} · ${domain.ms}` : domain.word} />
              ))}
            </Section>
            <Section title="Incidents">
              {(data?.incidents ?? []).map((incident) => (
                <IncidentRow key={incident.number} incident={incident} onInvestigate={investigate} pending={press.pending(`investigate-${incident.number}`)} />
              ))}
            </Section>
            <Section title="Accounts">
              {(data?.accounts ?? []).map((account) => (
                <Row key={`${account.person}:${account.label}`} to={AGENTS_PATH} mark={<StatusMark symbol={account.symbol} word={account.word} />} title={account.label} detail={account.word} />
              ))}
            </Section>
          </div>
          <div className="stack">
            <Section title="This console">
              {(data?.console.lines ?? []).map((line) => (
                <LineRow key={line.label} line={line} />
              ))}
            </Section>
            <Section title="Builds">{data?.checks ? <LineRow line={data.checks} /> : null}</Section>
          </div>
        </div>
        {data ? <p className="note">{data.synced}</p> : null}
      </div>
    </>
  );
}

/** Health › Uptime: per domain, its 30-day strip, share up and newest round trip. */
export function UptimePage() {
  useTitle("Uptime");
  const { data, isError } = useQuery(queryOf<UptimeData>(UPTIME_READ));
  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        <Section title="Uptime">
          {(data?.rows ?? []).map((row) => (
            <div key={row.key} className="r upr" id={`uptime-${row.key}`}>
              <StatusMark symbol={row.symbol} word={row.word} />
              <span className="upn">
                <span className="tt el">{row.name}</span>
                <span className="mt">{row.fix ? row.word : row.cadence}</span>
              </span>
              <span className="ups" role="group" aria-label={`${row.name}, uptime by day`}>
                {row.days.map((day) => (
                  <span key={day.day} className={`uc ${day.level}`} role="img" aria-label={day.said} title={day.said} />
                ))}
              </span>
              {row.fix ? (
                <LinkButton to={row.fix.href} quiet>
                  {row.fix.label}
                </LinkButton>
              ) : (
                <span className="upv">
                  <span>{row.share}</span>
                  {row.ms ? <span className="mt">{row.ms}</span> : null}
                </span>
              )}
            </div>
          ))}
        </Section>
        {data?.rows.length ? (
          <p className="upx" aria-hidden="true">
            <span>{data.from}</span>
            <span>{data.to}</span>
          </p>
        ) : null}
      </div>
    </>
  );
}

type Account = AgentsData["accounts"][number];

/**
 * Show usage: the console starts the account's sign-in and gives the claude.ai link; signed in there as that account, its
 * person pastes the code it shows, and the row fills in. The token never reaches this page. On the kit's dialog, so Esc,
 * ✕ and Cancel close it the same as every other dialog in the console.
 */
function ConnectDialog({ account, link, onClose }: { account: Account; link: string; onClose: (done: boolean) => void }) {
  const [code, setCode] = useState("");
  const press = usePress();
  const key = `meter-finish-${account.person}:${account.label}`;
  const [problem, setProblem] = useState<string | null>(null);
  // Once the sign-in is stored, who signed in (and whether the meter answered) is shown before the dialog closes.
  const [done, setDone] = useState<{ email: string | null } | null>(null);
  /** Sign in: said in the dialog, so a quiet press; its next step needs the answer, so only its own button waits (#7647). */
  const finish = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    const outcome = await press.run(
      key,
      `Sign in as ${account.label}`,
      async (signal): Promise<Outcome> => {
        try {
          const response = await postForm(METER_CONNECT_PATH, { step: "finish", label: account.label, code: code.trim() }, signal);
          const body = (await response.json().catch(() => null)) as MeterConnectAnswer | null;
          if (body && "done" in body) {
            setDone({ email: body.email ?? null });
            // Signed in, though the meter did not answer: said beside who signed in.
            return body.problem ? { ok: false, words: body.problem } : { ok: true };
          }
          return { ok: false, words: body && "problem" in body ? body.problem : `The console answered ${response.status}.` };
        } catch {
          return { ok: false, words: signal.aborted ? TIMED_OUT : NO_ANSWER };
        }
      },
      { quiet: true },
    );
    if (outcome && !outcome.ok) setProblem(outcome.words);
  };
  return (
    <Dialog title={`Show ${account.label}'s usage`} onClose={() => onClose(done !== null)}>
      <form onSubmit={(event) => void finish(event)}>
        <DialogBody>
          {done ? (
            <p className="mcw">
              <StatusMark symbol={problem ? "wt" : "ok"} word={problem ? "Signed in, usage not read" : "Signed in"} />
              <span>{done.email ?? "Signed in"}</span>
            </p>
          ) : (
            <>
              <p className="mt">Sign in as this Claude account so the console can read its usage.</p>
              <ol className="mcs">
                <li>
                  <Link to={link}>Open claude.ai</Link>
                  <span className="mt">Sign in as {account.label}</span>
                </li>
                <li>
                  <label className="fld">
                    <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Paste the code" aria-label="Code" autoComplete="off" spellCheck={false} />
                  </label>
                </li>
              </ol>
            </>
          )}
          <Refusal problem={problem} />
        </DialogBody>
        <DialogFoot>
          {done ? (
            <Button onPress={() => onClose(true)}>Done</Button>
          ) : (
            <>
              <Button quiet onPress={() => onClose(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!code.trim()} pending={press.pending(key)}>
                Sign in
              </Button>
            </>
          )}
        </DialogFoot>
      </form>
    </Dialog>
  );
}

/** The usage history: both windows over the last 14 days, as read each minute and kept when they moved (meter.ts). */
function UsageDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const { data, isError } = useQuery({
    queryKey: ["health", "usage", account.person, account.label],
    queryFn: ({ signal }) => getJson<UsageHistory>(`${USAGE_HISTORY_PATH}?${new URLSearchParams({ label: account.label, person: account.person })}`, signal),
  });
  const at = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const points = (data?.points ?? []).map((one) => ({ label: at.format(new Date(one.at)), values: { "5-hour": one.session, Week: one.weekly } }));
  return (
    <Dialog title={`${account.label}'s usage`} onClose={onClose}>
      <DialogBody>
        <Failed failed={isError} />
        {data && points.length < 2 ? <p className="mt">Not enough readings yet.</p> : null}
        {points.length >= 2 ? (
          <Chart title={`${account.label}'s 5-hour and weekly usage`} kind="line" series={["5-hour", "Week"]} points={points} goal={data ? { value: data.stops.weekly, label: `Week stops at ${data.stops.weekly}%` } : undefined} />
        ) : null}
      </DialogBody>
      <DialogFoot>
        <Button onPress={onClose}>Done</Button>
      </DialogFoot>
    </Dialog>
  );
}

/** The steps a row's presses send to the usage meter. */
type MeterStep = "begin" | "disconnect" | "test";

function AccountRow({ account, now }: { account: Account; now: number }) {
  const client = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const presses = usePress();
  /** Each step is its own press, keyed by the account (#7647): another row, or another step here, never waits on it. */
  const keyOf = (step: MeterStep) => `meter-${step}-${account.person}:${account.label}`;
  const labelOf = (step: MeterStep) => (step === "test" ? `Test ${account.label}` : step === "disconnect" ? `Disconnect ${account.label}'s usage` : `Show ${account.label}'s usage`);
  /** Sends one step; its toast says how it ended. Begin opens the sign-in with the link it answered. */
  const press = (step: MeterStep) =>
    void presses.run(keyOf(step), labelOf(step), async (signal): Promise<Outcome> => {
      try {
        const response = await postForm(METER_CONNECT_PATH, { step, label: account.label }, signal);
        const body = (await response.json().catch(() => null)) as MeterConnectAnswer | null;
        if (body && "link" in body) {
          setLink(body.link);
          return { ok: true };
        }
        if (body && "done" in body) {
          void client.invalidateQueries({ queryKey: AGENTS_READ.key });
          return { ok: true, words: step === "test" ? "Test sent" : null };
        }
        return { ok: false, words: body && "problem" in body ? body.problem : `The console answered ${response.status}.` };
      } catch {
        return { ok: false, words: signal.aborted ? TIMED_OUT : NO_ANSWER };
      }
    });
  const menu = account.menu;
  const items: MenuItem[] = [];
  if (menu.test) items.push({ label: "Test now", onPress: () => press("test"), disabled: presses.pending(keyOf("test")) });
  if (menu.history) items.push({ label: "Usage, last 14 days", onPress: () => setHistory(true) });
  if (menu.connect) items.push({ label: "Show usage", onPress: () => press("begin"), disabled: presses.pending(keyOf("begin")) });
  if (menu.reconnect) items.push({ label: "Reconnect usage", onPress: () => press("begin"), disabled: presses.pending(keyOf("begin")) });
  if (menu.disconnect) items.push({ label: "Disconnect usage", onPress: () => press("disconnect"), disabled: presses.pending(keyOf("disconnect")) });
  if (menu.starting) items.push({ label: "Starting agents", onPress: () => leave.to(menu.starting ?? ""), leaves: true });
  if (menu.waiting) items.push({ label: menu.waiting.words, onPress: () => leave.to(menu.waiting?.href ?? ""), leaves: true });
  const action = account.action;
  const button =
    action?.kind === "setup" ? (
      <LinkButton to={action.href} quiet>
        {action.label}
      </LinkButton>
    ) : action ? (
      <Button
        quiet
        pending={presses.pending(keyOf(action.kind === "test" ? "test" : "begin"))}
        onPress={() => press(action.kind === "test" ? "test" : "begin")}
        label={action.kind === "test" ? `Test ${account.label}` : action.kind === "connect" ? `Show ${account.label}'s usage` : `Reconnect ${account.label}'s usage`}
      >
        {action.kind === "test" ? "Test" : action.kind === "connect" ? "Show usage" : "Reconnect"}
      </Button>
    ) : null;
  return (
    <div className="r ar">
      <StatusMark symbol={account.symbol} word={account.about} />
      <span className="bx" title={account.about}>
        <span className="tt el">{account.label}</span>
        <span className="mt el">{account.word}</span>
      </span>
      {account.meter.windows.map((one) => (
        <MeterCell key={one.name} window={one} readAt={account.meter.readAt} now={now} />
      ))}
      <span className="ah">
        <span className="ahn">{account.running}</span>
        <span className="mt el">{account.model ?? "\u00a0"}</span>
      </span>
      <span className="aa">{button}</span>
      <span className="ak">{items.length ? <Menu label={`More for ${account.label}`} items={items} /> : null}</span>
      {link ? (
        <ConnectDialog
          // A new sign-in is a new dialog: its code and problem never carry over, and it opens again.
          key={link}
          account={account}
          link={link}
          onClose={(done) => {
            setLink(null);
            if (done) void client.invalidateQueries({ queryKey: AGENTS_READ.key });
          }}
        />
      ) : null}
      {history ? <UsageDialog account={account} onClose={() => setHistory(false)} /> : null}
    </div>
  );
}

/** Health › Agents: every connected Claude account, its state and where that came from, and its starts. */
export function AgentsPage() {
  useTitle("Agents");
  const { data, isError } = useQuery(queryOf<AgentsData>(AGENTS_READ));
  const now = useMinute();
  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        <Section title="Accounts">
          {data?.accounts.length ? (
            <div className="r ar arh" aria-hidden="true">
              <span />
              <span className="bx">Account</span>
              <span className="amw">5-hour</span>
              <span className="amw">Week</span>
              <span className="ah">Running</span>
              <span className="aa" />
              <span className="ak" />
            </div>
          ) : null}
          {(data?.accounts ?? []).map((account) => (
            <AccountRow key={`${account.person}:${account.label}`} account={account} now={now} />
          ))}
        </Section>
      </div>
    </>
  );
}
