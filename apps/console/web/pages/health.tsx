import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import { postForm } from "../api.js";
import { Failed } from "../kit/failed.js";
import { Button, LinkButton } from "../kit/button.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { takeLine } from "../kit/dialog-history.js";
import { useLanded } from "../landed.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { AGENTS_PATH, AGENTS_READ, CONNECT_PATH, DISCONNECT_PATH, HEALTH_PATH, HEALTH_READ, HEALTH_TABS, QUEUE_PATH, UPTIME_READ, type AgentsData, type HealthData, type HealthLine, type UptimeData } from "../routes.js";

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

/** Health's tab row. The key dialogs open over Overview (#7405), whose tab stays marked under them. */
export const Header = () => {
  const { pathname } = useLocation();
  const over = pathname.startsWith(`${HEALTH_PATH}/connect`) || pathname.startsWith(`${HEALTH_PATH}/disconnect`);
  return <PageHeader title="Health" tabs={HEALTH_TABS} {...(over ? { current: HEALTH_PATH } : {})} />;
};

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
  // How a server write that landed here ended (Disconnect, notice.ts).
  const notice = useLanded();
  // What a key dialog closed with (Disconnect), carried to Overview as it steps back to it.
  const [carried] = useState(() => takeLine(HEALTH_PATH));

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
        ) : carried ? (
          <p className="note" role="status">
            {carried}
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

/** "2 hours 14 minutes": how long until a time, written out, to the minute. */
export function untilWords(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const part = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  return [hours ? part(hours, "hour") : "", rest ? part(rest, "minute") : ""].filter(Boolean).join(" ");
}

/** The time now, read again every minute while the page is open, so a countdown moves. */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type Account = AgentsData["accounts"][number];

function AccountRow({ account, now }: { account: Account; now: number }) {
  const left = account.resetsAt ? Date.parse(account.resetsAt) - now : null;
  return (
    <div className="r ar">
      <StatusMark symbol={account.symbol} word={account.word} />
      <span className="bx">
        <span className="tt el">{account.label}</span>
        <span className="mt">{account.word}</span>
        {account.reason ? <span className="mt">{account.reason}</span> : null}
        {account.source ? <span className="mt">{account.source}</span> : null}
        {left !== null && left > 0 ? (
          <span className="mt">
            {account.resetLead} {untilWords(left)}
          </span>
        ) : null}
        {account.nextTest ? <span className="mt">{account.nextTest}</span> : null}
        {account.waiting ? (
          <span className="mt">
            <Link to={QUEUE_PATH}>{account.waiting}</Link>
          </span>
        ) : null}
        {account.lost ? <span className="mt">{account.lost}</span> : null}
      </span>
      <span className="ah">
        <span className="ahn">{account.hour}</span>
        <span className="mt">{account.hourWords}</span>
      </span>
      {account.setup ? <LinkButton to={account.setup.href}>{account.setup.label}</LinkButton> : null}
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
