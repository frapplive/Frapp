import { useEffect, useId, useState } from "react";

import type { AgentsData } from "../routes.js";

const MINUTE = 60_000;

/** The time now, read again every minute while the page is open, so the meters' reset times stay true. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** One window of an account's meter, as Health › Agents and the top bar draw it. */
export type MeterWindow = AgentsData["accounts"][number]["meter"]["windows"][number];

/** A reset in the reader's own time: the hour today, else the weekday and hour ("Thu 5:59 PM"). */
export function resetWords(iso: string, now: number): string {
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
export function MeterCell({ window: one, readAt, now }: { window: MeterWindow; readAt: string | null; now: number }) {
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

