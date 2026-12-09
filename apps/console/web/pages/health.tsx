import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useSearchParams } from "react-router";

import { getJson, leave, postForm } from "../api.js";
import { Failed } from "../kit/failed.js";
import { Button, LinkButton } from "../kit/button.js";
import { Menu, type MenuItem } from "../kit/menu.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { AGENTS_PATH, AGENTS_READ, HEALTH_PATH, METER_CONNECT_PATH, type MeterConnectAnswer, HEALTH_READ, HEALTH_TABS, QUEUE_PATH, UPTIME_READ, type AgentsData, type HealthData, type HealthLine, type UptimeData } from "../routes.js";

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

/** Where the dialog posts (src/http/meter-connect-http.ts). */

/** A reset in the reader's own time: the hour today, else the weekday and hour ("Thu 5:59 PM"). */
function resetWords(iso: string, now: number): string {
  const at = new Date(iso);
  // A time that cannot be read is left unsaid: Intl throws on it, which would take the whole tab down.
  if (!Number.isFinite(at.getTime())) return "";
  // The hour alone only for today; any other day is named, so an early reset tomorrow never reads as one already past.
  const today = new Date(now).toDateString() === at.toDateString();
  return new Intl.DateTimeFormat(undefined, today ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric", minute: "2-digit" }).format(at);
}

/** One window of an account's meter: its name and percent, a thin bar with a tick where new starts stop, and its reset. */
function MeterBar({ window: one, now }: { window: MeterWindow; now: number }) {
  const used = one.percent === null ? null : Math.min(100, Math.max(0, one.percent));
  const level = used === null ? "" : used >= 100 ? " full" : used >= one.stop ? " hot" : "";
  const said = used === null ? `${one.name}: no reading` : `${one.name}: ${used}% used${one.resetsAt ? `, resets ${resetWords(one.resetsAt, now)}` : ""}; new starts stop at ${one.stop}%`;
  return (
    <span className={`amw${used === null ? " none" : ""}`} title={said}>
      <span className="amt">
        <span>{one.name}</span>
        <b>{used === null ? "–" : `${used}%`}</b>
      </span>
      <svg className={`amg${level}`} viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label={said}>
        <rect className="amg0" x="0" y="0" width="100" height="6" rx="3" />
        {used ? <rect className="amg1" x="0" y="0" width={used} height="6" rx="3" /> : null}
        <rect className="amgt" x={one.stop - 0.4} y="0" width="0.8" height="6" />
      </svg>
      <span className="amr">{used !== null && one.resetsAt ? resetWords(one.resetsAt, now) : "\u00a0"}</span>
    </span>
  );
}

/**
 * Connect: the console starts the account's sign-in and gives the claude.ai link; signed in there as that account, its
 * person pastes the code it shows, and the row fills in. The token never reaches this page.
 */
function ConnectDialog({ account, link, onClose }: { account: Account; link: string; onClose: (done: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Once the sign-in is stored, who signed in (and whether the meter answered) is shown before the dialog closes.
  const [done, setDone] = useState<{ email: string | null } | null>(null);
  useEffect(() => {
    const dialog = box.current;
    if (!dialog || dialog.open) return;
    // Modal where the browser can: the page behind takes no click and Escape closes it.
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);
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
    <dialog ref={box} className="acd" aria-label={`Connect ${account.label}'s meter`} onClose={() => onClose(done !== null)}>
      <form onSubmit={(event) => void finish(event)}>
        <h2 className="tt">Connect {account.label}&apos;s meter</h2>
        {done ? (
          <p className="acw">
            <StatusMark symbol={problem ? "wt" : "ok"} word={problem ? "Connected, meter not read" : "Connected"} />
            <span>{done.email ?? "Signed in"}</span>
          </p>
        ) : (
          <ol className="acs">
            <li>
              <Link to={link}>Open claude.ai</Link>
              <span className="mt">Sign in as this account</span>
            </li>
            <li>
              <label className="fld">
                <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Paste the code" aria-label="Code" autoComplete="off" spellCheck={false} />
              </label>
            </li>
          </ol>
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
                Connect
              </Button>
            </>
          )}
        </span>
      </form>
    </dialog>
  );
}

function AccountRow({ account, now }: { account: Account; now: number }) {
  const client = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const press = async (step: "begin" | "disconnect") => {
    setBusy(true);
    setProblem(null);
    try {
      const response = await postForm(METER_CONNECT_PATH, { step, label: account.label });
      const body = (await response.json().catch(() => null)) as MeterConnectAnswer | null;
      if (body && "link" in body) setLink(body.link);
      else if (body && "done" in body) await client.invalidateQueries({ queryKey: AGENTS_READ.key });
      else setProblem(body && "problem" in body ? body.problem : `The console answered ${response.status}.`);
    } catch {
      setProblem("The console did not answer.");
    }
    setBusy(false);
  };
  // What the symbol cannot say is its name: where the state came from, the next test, the starts lost to it.
  const said = [account.word, account.reason, account.source, account.nextTest, account.lost].filter(Boolean).join(". ");
  const items: MenuItem[] = [];
  // Connecting is the row's action unless a setup step takes that place; a meter that reads fine can still be connected again.
  if (account.connect && account.setup) items.push({ label: account.connect === "connect" ? "Connect meter" : "Reconnect meter", onPress: () => void press("begin") });
  if (!account.connect && account.disconnect) items.push({ label: "Reconnect meter", onPress: () => void press("begin") });
  if (account.disconnect) items.push({ label: "Disconnect meter", onPress: () => void press("disconnect") });
  if (account.waiting) items.push({ label: account.waiting, onPress: () => leave.to(QUEUE_PATH) });
  // One action on the row: what its person must set up first, else connecting its meter.
  const action = account.setup ? (
    <LinkButton to={account.setup.href} quiet>
      {account.setup.label}
    </LinkButton>
  ) : account.connect ? (
    <Button quiet disabled={busy} onPress={() => void press("begin")} label={`${account.connect === "connect" ? "Connect" : "Reconnect"} ${account.label}'s meter`}>
      {account.connect === "connect" ? "Connect" : "Reconnect"}
    </Button>
  ) : null;
  return (
    <div className="r ar">
      <StatusMark symbol={account.symbol} word={said} />
      <span className="bx">
        <span className="tt el">{account.label}</span>
        <span className="mt el">{account.word}</span>
        {problem ? (
          <span className="mt bad" role="alert">
            {problem}
          </span>
        ) : null}
      </span>
      <span className="am">
        {account.meter.windows.map((one) => (
          <MeterBar key={one.name} window={one} now={now} />
        ))}
      </span>
      <span className="ah">
        <span className="ahn">{account.hour}</span>
        <span className="mt">{account.hourWords}</span>
      </span>
      {action}
      {items.length ? <Menu label={`More for ${account.label}`} items={items} /> : null}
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
          {(data?.accounts ?? []).map((account) => (
            <AccountRow key={`${account.person}:${account.label}`} account={account} now={now} />
          ))}
        </Section>
      </div>
    </>
  );
}
