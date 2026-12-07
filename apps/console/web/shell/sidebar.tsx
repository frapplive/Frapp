import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router";

import { leave, postForm } from "../api.js";
import { Count } from "../kit/count.js";
import { Icon, type IconName } from "../kit/icon.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { SHELL_READ, type ShellData } from "../routes.js";

/**
 * The sidebar's places, top to bottom (#7174 Layout). Each count is drawn
 * only above zero. There is no Queue page until step 5 of #7174, so its row
 * goes to where the start queue is drawn today; step 5 changes that line.
 */
const PLACES: readonly { title: string; to: string; icon: IconName; count?: (shell: ShellData) => number }[] = [
  { title: "Inbox", to: "/inbox", icon: "inbox", count: (shell) => shell.inbox },
  { title: "Queue", to: "/settings/accounts", icon: "queue", count: (shell) => shell.queue },
  { title: "Roadmap", to: "/roadmap", icon: "roadmap" },
  { title: "Pull requests", to: "/pulls", icon: "pulls", count: (shell) => shell.pulls },
  { title: "Metrics", to: "/metrics", icon: "metrics" },
  { title: "Health", to: "/health", icon: "health" },
];

/** The pages in the user's menu, in its order. */
const MENU: readonly { title: string; to: string; icon: IconName }[] = [
  { title: "Settings", to: "/settings", icon: "settings" },
  { title: "MCP gateway", to: "/settings/gateway", icon: "gateway" },
  { title: "Playbook", to: "/playbook", icon: "playbook" },
];

/** The session ends on the server, then the browser goes to sign in. */
async function signOut() {
  await postForm("/auth/logout");
  leave.to("/");
}

/** The same face colour for the same name every time, with its first letter (the server pages' `face`). */
function Face({ name }: { name: string }) {
  let sum = 0;
  for (const character of name) sum = (sum + character.charCodeAt(0)) % 6;
  return (
    <span className={`av c${sum + 1}`} aria-hidden="true">
      {[...name].slice(0, 1).join("").toUpperCase()}
    </span>
  );
}

export function Sidebar() {
  const { data: shell } = useQuery({ ...queryOf<ShellData>(SHELL_READ), refetchInterval: 60_000 });
  const { pathname } = useLocation();
  const agents = shell?.agents ?? [];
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
        </Link>
      </div>
      <div className="nv">
        <div className="sbp">
          {PLACES.map((place) => (
            <Link key={place.title} to={place.to} className="rw">
              <Icon name={place.icon} />
              <span className="el">{place.title}</span>
              {place.title === "Health" && shell?.incident ? <span className="sbd bad" role="img" aria-label="Open incident" title="Open incident" /> : null}
              <Count value={shell && place.count ? place.count(shell) : undefined} />
            </Link>
          ))}
        </div>
        {agents.length > 0 ? (
          <div className="sba">
            <Link to="/agents" className="sbh">
              Running agents
            </Link>
            <div className="sbl">
              {agents.map((agent) => (
                <Link key={agent.id} to={`/agents/${agent.id}`} className="sbr">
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
                <Link key={item.to} to={item.to} className="mi">
                  <Icon name={item.icon} />
                  {item.title}
                </Link>
              ))}
              <button type="button" className="mi" onClick={() => void signOut()}>
                <Icon name="signout" />
                Sign out
              </button>
            </div>
          </details>
        </div>
      ) : null}
    </nav>
  );
}
