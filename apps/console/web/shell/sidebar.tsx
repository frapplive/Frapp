import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLocation } from "react-router";

import { signOut } from "../api.js";
import { Count } from "../kit/count.js";
import { Face } from "../kit/face.js";
import { Icon, type IconName } from "../kit/icon.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { SHELL_READ, WORK_PATH, type ShellData } from "../routes.js";

/**
 * The sidebar's places, top to bottom (#7174 Layout). Each count is drawn
 * only above zero.
 */
const PLACES: readonly { title: string; to: string; icon: IconName; count?: (shell: ShellData) => number; under?: string }[] = [
  // A pull request's own page is Work's, and an issue's page and New issue are the Roadmap's, whose All issues lists them (#7400).
  { title: "Work", to: WORK_PATH, icon: "queue", count: (shell) => shell.work, under: "/pulls/" },
  { title: "Roadmap", to: "/roadmap", icon: "roadmap", under: "/issues/" },
  { title: "Metrics", to: "/metrics", icon: "metrics" },
  { title: "Health", to: "/health", icon: "health" },
];

/** The pages in the user's menu, in its order. */
const MENU: readonly { title: string; to: string; icon: IconName; under?: boolean; also?: string }[] = [
  // Marked on Starting agents and its dialogs too: they are Settings' (#7405). The MCP gateway has its own row.
  { title: "Settings", to: "/settings", icon: "settings", also: "/settings/accounts" },
  { title: "MCP gateway", to: "/settings/gateway", icon: "gateway" },
  // Marked on a lesson, New lesson and Rewrite too: they are the Playbook's.
  { title: "Playbook", to: "/playbook", icon: "playbook", under: true },
];

export function Sidebar() {
  const { data: shell } = useQuery({ ...queryOf<ShellData>(SHELL_READ), refetchInterval: 60_000 });
  const { pathname } = useLocation();
  const agents = shell?.agents ?? [];
  const [stillIn, setStillIn] = useState(false);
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
            /
          </span>
        </Link>
      </div>
      <div className="nv">
        <div className="sbp">
          {PLACES.map((place) => (
            <Link key={place.title} to={place.to} className="rw" current={pathname === place.to || (place.under !== undefined && pathname.startsWith(place.under))}>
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
