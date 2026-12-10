import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";

import { listen } from "../live.js";
import { Sidebar } from "./sidebar.js";
import { StatusBar } from "./status-bar.js";
import { TopBar } from "./top-bar.js";

/**
 * The signed-in window around every React page: the bar that says something
 * is loading, the sidebar, and one pane with the sites' and accounts' bar on top. It listens for changes while it is
 * open (live.ts), and opens Find from the keyboard. `ScrollRestoration` puts a page back where it was scrolled
 * to when Back or Forward returns to it, a full load from a server page too.
 */
export function Shell() {
  const client = useQueryClient();
  useEffect(() => listen(client), [client]);
  // Find from anywhere, as on the server pages: "/" outside a field, or Ctrl+K or Cmd+K. On Find itself the box takes the keys.
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName));
      const asked = (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) || (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey));
      if (!asked) return;
      event.preventDefault();
      if (pathname === "/find") document.querySelector<HTMLInputElement>('[role="search"] input')?.focus();
      else void navigate("/find");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, pathname]);
  return (
    <>
      <div className="wash" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <TopBar />
      <Sidebar />
      <main className="pane">
        <StatusBar />
        <Outlet />
      </main>
      <ScrollRestoration />
    </>
  );
}
