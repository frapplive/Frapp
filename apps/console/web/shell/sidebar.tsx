import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

import { signOut } from "../api.js";
import { Count } from "../kit/count.js";
import { Face } from "../kit/face.js";
import { Icon, type IconName } from "../kit/icon.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { prefetchRoute } from "../prefetch.js";
import { queryOf } from "../query.js";
import { SHELL_READ, WORK_PATH, type ShellData } from "../routes.js";

/**
 * The sidebar's places, top to bottom (#7174 Layout). Each count is drawn
 * only above zero.
 */
const PLACES: readonly { title: string; to: string; icon: IconName; count?: (shell: ShellData) => number }[] = [
  { title: "Work", to: WORK_PATH, icon: "queue", count: (shell) => shell.work },
  { title: "Roadmap", to: "/roadmap", icon: "roadmap" },
  { title: "Members", to: "/members", icon: "members" },
  { title: "Health", to: "/health", icon: "health" },
  { title: "Shipping", to: "/shipping", icon: "metrics" },
];

/** The pages in the user's menu, in its order. */
const MENU: readonly { title: string; to: string; icon: IconName; under?: boolean; also?: string }[] = [
  // Marked on Starting agents and its dialogs too: they are Settings' (#7405). The MCP gateway has its own row.
  { title: "Settings", to: "/settings", icon: "settings", also: "/settings/accounts" },
  { title: "MCP gateway", to: "/settings/gateway", icon: "gateway" },
  // Marked on a lesson, New lesson and Rewrite too: they are the Playbook's.
  { title: "Playbook", to: "/playbook", icon: "playbook", under: true },
];

/** How long after the first page is drawn the sidebar's places are loaded ahead, where the browser has no idle callback. */
const AHEAD_AFTER_MS = 1_500;

/** True on Apple platforms where Cmd is the primary shortcut modifier and Ctrl+K kills to end of line. */
export const isApple = (): boolean => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(`${navigator.platform ?? ""} ${navigator.userAgent ?? ""}`);

export function Sidebar() {
  const { data: shell } = useQuery({ ...queryOf<ShellData>(SHELL_READ), refetchInterval: 60_000 });
  // Once the first page is drawn and the browser is idle, the sidebar's places are loaded ahead (#7665): the first open
  // of each is then as quick as a repeat one, a phone's too, which has no hover to load on.
  const client = useQueryClient();
  useEffect(() => {
    const ahead = () => {
      for (const place of PLACES) prefetchRoute(client, place.to);
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(ahead, { timeout: AHEAD_AFTER_MS * 2 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(ahead, AHEAD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [client]);
  const { pathname } = useLocation();
  // On a phone the places are one row that scrolls sideways (shell.css), and the one being shown is brought into view. The
  // shell's own read puts the counts in that row, which move it.
  const places = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = places.current;
    const here = row?.querySelector("[aria-current]");
    if (!row || !here) return;
    const [inside, place] = [row.getBoundingClientRect(), here.getBoundingClientRect()];
    row.scrollLeft += Math.min(0, place.left - inside.left) + Math.max(0, place.right - inside.right);
  }, [pathname, shell]);
  const agents = shell?.agents ?? [];
  const [stillIn, setStillIn] = useState(false);
  const findShortcut = isApple() ? "⌘K" : "Ctrl+K";
  return (
    <nav className="sd glass" aria-label="Console">
      <div className="mid top">
        <span className="mk" aria-hidden="true">
          <Icon name="mark" />
        </span>
        <span>Frapp Console</span>
      </div>
      <div className="mid acts">
        <Link to="/find" className="fld" current={pathname === "/find"}>
          <Icon name="find" />
          <span className="fx">Find</span>
          <span className="kbd" aria-hidden="true">
            {findShortcut}
          </span>
        </Link>
      </div>
      <div className="nv">
        <div className="sbp" ref={places}>
          {PLACES.map((place) => (
            <Link key={place.title} to={place.to} className="rw" current={pathname === place.to}>
              <Icon name={place.icon} />
              <span className="el">{place.title}</span>
              {place.title === "Health" && shell?.incident ? <span className="sbd bad" role="img" aria-label="Open incident" title="Open incident" /> : null}
              <Count value={shell && place.count ? place.count(shell) : undefined} />
            </Link>
          ))}
        </div>
        {agents.length > 0 ? (
          <div className="sba">
            <Link to="/agents" className="sbh" current={pathname === "/agents"}>
              Running agents
            </Link>
            <div className="sbl">
              {agents.map((agent) => (
                <Link key={agent.id} to={`/agents/${agent.id}`} className="sbr" current={pathname === `/agents/${agent.id}`}>
                  <StatusMark symbol={agent.symbol} word={agent.words} />
                  <span className="bx">
                    <span className="tt el">{agent.label}</span>
                    <span className="mt el">{agent.on}</span>
                  </span>
                  {agent.needsPerson ? <span className="sbd" role="img" aria-label="Waiting on you" title="Waiting on you" /> : null}
                </Link>
              ))}
              {shell && shell.moreAgents > 0 ? (
                <Link to="/agents" className="sbr more">
                  <span className="mu">{shell.moreAgents} more</span>
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      {shell ? (
        <div className="mid me">
          <Face name={shell.login} />
          <div className="bx">
            <div className="tt el">{shell.login}</div>
          </div>
          <details className="menu up">
            <summary className="ib" aria-label="Your menu" title="Your menu">
              <Icon name="more" className="dots" />
            </summary>
            <div className="pop">
              {MENU.map((item) => (
                <Link key={item.to} to={item.to} className="mi" current={pathname === item.to || (item.under === true && pathname.startsWith(`${item.to}/`)) || (item.also !== undefined && (pathname === item.also || pathname.startsWith(`${item.also}/`)))}>
                  <Icon name={item.icon} />
                  {item.title}
                </Link>
              ))}
              <button type="button" className="mi" onClick={() => void signOut().then((out) => setStillIn(!out))}>
                <Icon name="signout" />
                Sign out
              </button>
              {stillIn ? (
                <p className="note" role="alert">
                  You are still signed in: the console did not answer. Sign out again.
                </p>
              ) : null}
            </div>
          </details>
        </div>
      ) : null}
    </nav>
  );
}
