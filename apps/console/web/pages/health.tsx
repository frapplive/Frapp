import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useLocation, useSearchParams } from "react-router";

import { getJson, leave, postForm } from "../api.js";
import { Failed } from "../kit/failed.js";
import { Button, LinkButton } from "../kit/button.js";
import { Chart } from "../kit/chart.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { AGENTS_PATH, AGENTS_READ, HEALTH_PATH, METER_CONNECT_PATH, type MeterConnectAnswer, HEALTH_READ, HEALTH_TABS, UPTIME_READ, USAGE_HISTORY_PATH, type AgentsData, type HealthData, type HealthLine, type UptimeData, type UsageHistory } from "../routes.js";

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
  return <PageHeader title="Health" tabs={HEALTH_TABS} current={pathname} />;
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
            <LinkButton key={action.href} to={action.href} quiet>
              {action.label}
            </LinkButton>
          ))}
        </span>
      ) : null}
    </div>
  );
}

type Incident = NonNullable<HealthData["incidents"]>[number];

function IncidentRow({ incident, onInvestigate, busy }: { incident: Incident; onInvestigate: (number: number) => void; busy: boolean }) {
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
        <Button quiet label={`Investigate #${incident.number}`} onPress={() => onInvestigate(incident.number)} disabled={busy}>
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
  const [pressing, setPressing] = useState<number | null>(null);
  const [said, setSaid] = useState<{ bad: boolean; words: string } | null>(null);
  // How a server write that landed here ended (Disconnect, notice.ts): read once from the address, then taken off it.
  const [search, setSearch] = useSearchParams();
  const [notice, setNotice] = useState<{ kind: "ok" | "bad"; words: string } | null>(null);
  useEffect(() => {
    if (!search.has("done")) return;
    const asked = search.toString();
    setSearch({}, { replace: true });
    void getJson<{ notice: { kind: "ok" | "bad"; words: string } | null }>(`/notice.json?${asked}`)
      .then((body) => setNotice(body.notice))
      .catch(() => null);
  }, [search, setSearch]);

  /** "Investigate" (#7059): the press is the yes to look. The console says what came of it, and the rows are read again. */
  const investigate = async (number: number) => {
    setPressing(number);
    setSaid(null);
    try {
      const response = await postForm(`/issues/${number}/investigate`, { back: HEALTH_PATH });
      const body = (await response.json().catch(() => null)) as { notice?: string; problem?: string } | null;
      setSaid(response.ok ? { bad: false, words: body?.notice ?? "" } : { bad: true, words: body?.problem ?? `The console answered ${response.status}.` });
    } catch {
      setSaid({ bad: true, words: "The console did not answer." });
    }
    setPressing(null);
    await client.invalidateQueries({ queryKey: HEALTH_READ.key });
  };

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
        ) : null}
        {said?.words ? (
          <p className={`note${said.bad ? " bad" : ""}`} role={said.bad ? "alert" : "status"}>
            {said.words}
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
                <IncidentRow key={incident.number} incident={incident} onInvestigate={(number) => void investigate(number)} busy={pressing !== null} />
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

const MINUTE = 60_000;

/** The time now, read again every minute while the page is open, so the meters' reset times stay true. */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type Account = AgentsData["accounts"][number];
type MeterWindow = Account["meter"]["windows"][number];

/** A reset in the reader's own time: the hour today, else the weekday and hour ("Thu 5:59 PM"). */
function resetWords(iso: string, now: number): string {
  const at = new Date(iso);
  // A time that cannot be read is left unsaid: Intl throws on it, which would take the whole tab down.
  if (!Number.isFinite(at.getTime())) return "";
  // The hour alone only for today; any other day is named, so an early reset tomorrow never reads as one already past.
  const today = new Date(now).toDateString() === at.toDateString();
  return new Intl.DateTimeFormat(undefined, today ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric", minute: "2-digit" }).format(at);
}

/** "4 min ago", "3 h ago": how old a reading is. */
function agoWords(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / MINUTE));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.floor(hours / 24)} days ago`;
}

/** A reading older than this says how old it is under its bar, in place of its reset. */
const AGE_SHOWN_MS = 2 * MINUTE;

/**
 * One window of an account's meter, in its own column (#7467 step 3): the percent, a thin bar with a tick where new
 * starts stop, and under it the reset, "not running" for a 5-hour window with no use in it, or the reading's age once it
 * is more than two minutes old. On the 5-hour window, what its running agents still need before the reset follows
 * what is used, striped, and the room left for more under the stop line is drawn after it (pacing; the pacing page,
 * picked as drawn 2026-12-09).
 */
function MeterCell({ window: one, readAt, now }: { window: MeterWindow; readAt: string | null; now: number }) {
  const used = one.percent === null ? null : Math.min(100, Math.max(0, one.percent));
  const needed = used === null ? 0 : Math.min(100 - used, Math.max(0, one.needed));
  const room = used === null ? 0 : Math.min(100 - used - needed, Math.max(0, one.room));
  const stripes = useId();
  const level = used === null ? "" : used >= 100 ? " full" : used >= one.stop ? " hot" : "";
  const old = readAt !== null && now - Date.parse(readAt) > AGE_SHOWN_MS;
  const under = used === null ? "\u00a0" : old && readAt ? `read ${agoWords(readAt, now)}` : one.resetsAt ? `resets ${resetWords(one.resetsAt, now)}` : one.running ? "\u00a0" : "not running";
  const said =
    used === null
      ? `${one.name}: no reading`
      : `${one.name}: ${used}% used${needed ? `, ${needed}% still needed by running agents` : ""}${under.trim() ? `, ${under}` : ""}; new starts stop at ${one.stop}%`;
  return (
    <span className={`amw${used === null ? " none" : ""}${old ? " old" : ""}`} title={said}>
      <span className="amp">
        <b>{used === null ? "–" : `${used}%`}</b>
        {needed ? <span className="amn">+{needed}%</span> : null}
      </span>
      <svg className={`amg${level}`} viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label={said}>
        <rect className="amg0" x="0" y="0" width="100" height="6" rx="3" />
        {room ? <rect className="amgr" x={(used ?? 0) + needed} y="0.5" width={room} height="5" rx="2.5" /> : null}
        {needed ? (
          <>
            <defs>
              <pattern id={stripes} width="2.5" height="6" patternUnits="userSpaceOnUse" patternTransform="skewX(-35)">
                <rect className="amgs" x="0" y="0" width="1.25" height="6" />
              </pattern>
            </defs>
            <rect className="amgn" x={used ?? 0} y="0" width={needed} height="6" fill={`url(#${stripes})`} />
          </>
        ) : null}
        {used ? <rect className="amg1" x="0" y="0" width={used} height="6" rx="3" /> : null}
        <rect className="amgt" x={one.stop - 0.4} y="0" width="0.8" height="6" />
      </svg>
      <span className="amr">{under}</span>
    </span>
  );
}

/** A dialog drawn modal where the browser can: the page behind takes no click and Escape closes it. */
function useModal(box: { current: HTMLDialogElement | null }) {
  useEffect(() => {
    const dialog = box.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, [box]);
}

/**
 * Show usage: the console starts the account's sign-in and gives the claude.ai link; signed in there as that account, its
 * person pastes the code it shows, and the row fills in. The token never reaches this page.
 */
function ConnectDialog({ account, link, onClose }: { account: Account; link: string; onClose: (done: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Once the sign-in is stored, who signed in (and whether the meter answered) is shown before the dialog closes.
  const [done, setDone] = useState<{ email: string | null } | null>(null);
  useModal(box);
  const finish = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const response = await postForm(METER_CONNECT_PATH, { step: "finish", label: account.label, code: code.trim() });
      const body = (await response.json().catch(() => null)) as MeterConnectAnswer | null;
      if (body && "done" in body) {
        setDone({ email: body.email ?? null });
        if (body.problem) setProblem(body.problem);
      } else setProblem(body && "problem" in body ? body.problem : `The console answered ${response.status}.`);
    } catch {
      setProblem("The console did not answer.");
    }
    setBusy(false);
  };
  return (
    <dialog ref={box} className="acd" aria-label={`Show ${account.label}'s usage`} onClose={() => onClose(done !== null)}>
      <form onSubmit={(event) => void finish(event)}>
        <h2 className="tt">Show {account.label}&apos;s usage</h2>
        {done ? (
          <p className="acw">
            <StatusMark symbol={problem ? "wt" : "ok"} word={problem ? "Signed in, usage not read" : "Signed in"} />
            <span>{done.email ?? "Signed in"}</span>
          </p>
        ) : (
          <>
            <p className="mt">Sign in as this Claude account so the console can read its usage.</p>
            <ol className="acs">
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
        {problem ? (
          <p className="note bad" role="alert">
            {problem}
          </p>
        ) : null}
        <span className="acf">
          {done ? (
            <Button onPress={() => onClose(true)}>Done</Button>
          ) : (
            <>
              <Button quiet onPress={() => onClose(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !code.trim()}>
                Sign in
              </Button>
            </>
          )}
        </span>
      </form>
    </dialog>
  );
}

/** The usage history: both windows over the last 14 days, as read each minute and kept when they moved (meter.ts). */
function UsageDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const { data, isError } = useQuery({
    queryKey: ["health", "usage", account.person, account.label],
    queryFn: ({ signal }) => getJson<UsageHistory>(`${USAGE_HISTORY_PATH}?${new URLSearchParams({ label: account.label, person: account.person })}`, signal),
  });
  useModal(box);
  const at = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const points = (data?.points ?? []).map((one) => ({ label: at.format(new Date(one.at)), values: { "5-hour": one.session, Week: one.weekly } }));
  return (
    <dialog ref={box} className="acd uhd" aria-label={`${account.label}'s usage`} onClose={onClose}>
      <h2 className="tt">{account.label}&apos;s usage</h2>
      <Failed failed={isError} />
      {data && points.length < 2 ? <p className="mt">Not enough readings yet.</p> : null}
      {points.length >= 2 ? (
        <Chart title={`${account.label}'s 5-hour and weekly usage`} kind="line" series={["5-hour", "Week"]} points={points} goal={data ? { value: data.stops.weekly, label: `Week stops at ${data.stops.weekly}%` } : undefined} />
      ) : null}
      <span className="acf">
        <Button onPress={onClose}>Done</Button>
      </span>
    </dialog>
  );
}

function AccountRow({ account, now }: { account: Account; now: number }) {
  const client = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ words: string; bad: boolean } | null>(null);
  const press = async (step: "begin" | "disconnect" | "test") => {
    setBusy(true);
    setSaid(null);
    try {
      const response = await postForm(METER_CONNECT_PATH, { step, label: account.label });
      const body = (await response.json().catch(() => null)) as MeterConnectAnswer | null;
      if (body && "link" in body) setLink(body.link);
      else if (body && "done" in body) {
        if (step === "test") setSaid({ words: "Test sent", bad: false });
        await client.invalidateQueries({ queryKey: AGENTS_READ.key });
      } else setSaid({ words: body && "problem" in body ? body.problem : `The console answered ${response.status}.`, bad: true });
    } catch {
      setSaid({ words: "The console did not answer.", bad: true });
    }
    setBusy(false);
  };
  const menu = account.menu;
  const items: MenuItem[] = [];
  if (menu.test) items.push({ label: "Test now", onPress: () => void press("test"), disabled: busy });
  if (menu.history) items.push({ label: "Usage, last 14 days", onPress: () => setHistory(true) });
  if (menu.connect) items.push({ label: "Show usage", onPress: () => void press("begin"), disabled: busy });
  if (menu.reconnect) items.push({ label: "Reconnect usage", onPress: () => void press("begin"), disabled: busy });
  if (menu.disconnect) items.push({ label: "Disconnect usage", onPress: () => void press("disconnect"), disabled: busy });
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
        disabled={busy}
        onPress={() => void press(action.kind === "test" ? "test" : "begin")}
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
        {said ? (
          <span className={`mt${said.bad ? " bad" : ""}`} role={said.bad ? "alert" : "status"}>
            {said.words}
          </span>
        ) : null}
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
