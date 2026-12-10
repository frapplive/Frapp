import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router";

import { MeterCell, resetWords, useMinute, type MeterWindow } from "../kit/meter.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { AGENTS_PATH, AGENTS_READ, SHELL_READ, UPTIME_READ, type AgentsData, type ShellData, type UptimeData } from "../routes.js";

type Account = AgentsData["accounts"][number];
type Site = UptimeData["rows"][number];

/**
 * How often the bar reads the accounts and sites again while a page is open. The live stream already refetches them on
 * every change it announces (web/live.ts); this only catches a new meter reading or probe that nothing announced.
 */
const EVERY_MS = 5 * 60_000;

/** "Frapp Devs Admin" → "Admin", "Burner Account" → "Burner": the bar has room for one word; the hover has the whole name. */
export function shortName(label: string): string {
  const words = label.split(/\s+/).filter((word) => word && word.toLowerCase() !== "account");
  return words.at(-1) ?? label;
}

const windowOf = (account: Account, name: string): MeterWindow | undefined => account.meter.windows.find((one) => one.name === name);

/**
 * One account in the bar (#7467, the top bar page picked as drawn 2026-12-10): a small 5-hour meter, what its
 * running agents still need striped after what is used, and the percent. A full week turns it red with "wk", and the
 * hover says until when.
 */
function AccountMeter({ account, now }: { account: Account; now: number }) {
  const hour = windowOf(account, "5-hour");
  const week = windowOf(account, "Week");
  const weekFull = week?.percent !== null && week?.percent !== undefined && week.percent >= 100;
  const used = weekFull ? 100 : hour?.percent === null || hour?.percent === undefined ? null : Math.min(100, Math.max(0, hour.percent));
  const needed = weekFull || used === null || !hour ? 0 : Math.min(100 - used, Math.max(0, hour.needed));
  const level = used === null ? " none" : weekFull || used >= 100 ? " full" : hour && used >= hour.stop ? " hot" : "";
  const until = weekFull ? week?.resetsAt : hour?.resetsAt;
  const said = weekFull
    ? `${account.label}: week full${until ? ` until ${resetWords(until, now)}` : ""}`
    : used === null
      ? `${account.label}: ${account.word}`
      : `${account.label}: 5-hour ${used}% used${needed ? `, ${needed}% still needed by running agents` : ""}${until ? `, resets ${resetWords(until, now)}` : ""} · ${account.word}`;
  return (
    <span className={`sbm${level}`} title={said} role="img" aria-label={said}>
      <span className="sbn">{shortName(account.label)}</span>
      <svg className="sbg" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
        <rect className="sbg0" x="0" y="0" width="100" height="6" rx="3" />
        {needed ? <rect className="sbgn" x={used ?? 0} y="0" width={needed} height="6" /> : null}
        {used ? <rect className="sbg1" x="0" y="0" width={used} height="6" rx="3" /> : null}
      </svg>
      <b aria-hidden="true">{weekFull ? "wk" : used === null ? "–" : used}</b>
    </span>
  );
}

/** A site's dot in the bar, named on hover: its address, its state and its share up. */
function SiteDot({ site }: { site: Site }) {
  return <StatusMark symbol={site.symbol} word={`${site.name}: ${site.word} · ${site.share}`} />;
}

/** The panel the circle opens over the page: every account's two windows with their resets and room, then each site's days. */
function Panel({ id, accounts, sites, now }: { id: string; accounts: readonly Account[]; sites: readonly Site[]; now: number }) {
  return (
    <div className="sbx" id={id} role="dialog" aria-label="Accounts and sites">
      <h3>Accounts</h3>
      {accounts.map((account) => (
        <div key={`${account.label}-${account.person}`} className="sxa">
          <div className="sxh">
            <StatusMark symbol={account.symbol} word={account.about} />
            <b className="el">{account.label}</b>
            <span className="mt el">{[account.running, account.word].filter(Boolean).join(" · ")}</span>
          </div>
          <div className="sxm">
            {account.meter.windows.map((one) => (
              <span key={one.name} className="sxw">
                <span className="mt">{one.name}</span>
                <MeterCell window={one} readAt={account.meter.readAt} now={now} />
              </span>
            ))}
          </div>
        </div>
      ))}
      {sites.length ? <h3>Sites</h3> : null}
      {sites.map((site) => (
        <div key={site.key} className="sxs">
          <span className="sxsn">
            <StatusMark symbol={site.symbol} word={site.word} />
            <span className="el">{site.name}</span>
            <span className="mt">{site.share}</span>
          </span>
          <span className="ups" role="group" aria-label={`${site.name}, uptime by day`}>
            {site.days.map((day) => (
              <span key={day.day} className={`uc ${day.level}`} role="img" aria-label={day.said} title={day.said} />
            ))}
          </span>
        </div>
      ))}
      <Link to={AGENTS_PATH} className="sxl">
        Health › Agents
      </Link>
    </div>
  );
}

/**
 * The bar across the top of every page (#7467): each site's state as a dot, prod and staging apart; a small meter per
 * Claude account; and a circle with how many agents run, which opens the panel over the page and leaves the page as
 * it is. The same reads as Health › Uptime and Health › Agents, so the two never disagree.
 */
export function StatusBar() {
  const { data: agents } = useQuery({ ...queryOf<AgentsData>(AGENTS_READ), refetchInterval: EVERY_MS });
  const { data: uptime } = useQuery({ ...queryOf<UptimeData>(UPTIME_READ), refetchInterval: EVERY_MS });
  // The sidebar's read, polled there already.
  const { data: shell } = useQuery(queryOf<ShellData>(SHELL_READ));
  const now = useMinute();
  // Open on one page only: going to another page (Health › Agents from the panel too) closes it.
  const { pathname } = useLocation();
  const [openOn, setOpenOn] = useState<string | null>(null);
  // Forgotten once the page changes, so Back to the page it was opened on does not open it again.
  if (openOn !== null && openOn !== pathname) setOpenOn(null);
  const open = openOn === pathname;
  const setOpen = (to: boolean) => setOpenOn(to ? pathname : null);
  const panelId = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenOn(null);
    };
    const onDown = (event: PointerEvent) => {
      if (box.current && event.target instanceof Node && !box.current.contains(event.target)) setOpenOn(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  const sites = uptime?.rows ?? [];
  const live = sites.filter((site) => !site.key.endsWith("-staging"));
  const staging = sites.filter((site) => site.key.endsWith("-staging"));
  const accounts = agents?.accounts ?? [];
  const running = shell ? shell.agents.length + shell.moreAgents : 0;
  const ringSaid = `${running} ${running === 1 ? "agent" : "agents"} running`;
  return (
    <div className="sbb" ref={box}>
      <div className="sbu">
        {live.length ? (
          <span className="sbs" role="group" aria-label="Live sites">
            <span className="mu">Live</span>
            {live.map((site) => (
              <SiteDot key={site.key} site={site} />
            ))}
          </span>
        ) : null}
        {staging.length ? (
          <span className="sbs" role="group" aria-label="Staging sites">
            <span className="mu">Staging</span>
            {staging.map((site) => (
              <SiteDot key={site.key} site={site} />
            ))}
          </span>
        ) : null}
      </div>
      <div className="sbc">
        {accounts.map((account) => (
          <AccountMeter key={`${account.label}-${account.person}`} account={account} now={now} />
        ))}
        <button type="button" className={`sbo${running ? " on" : ""}`} aria-expanded={open} aria-controls={panelId} aria-label={`${ringSaid}: accounts and sites`} title={ringSaid} onClick={() => setOpen(!open)}>
          {running}
        </button>
      </div>
      {open ? <Panel id={panelId} accounts={accounts} sites={sites} now={now} /> : null}
    </div>
  );
}
