import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";

import { PressProvider } from "../kit/press.js";
import { Skeleton } from "../kit/skeleton.js";
import { listen } from "../live.js";
import { contentShown, sendOnLeave } from "../opens.js";
import { queryOf } from "../query.js";
import { movedRoute, type Read } from "../routes.js";
import { Sidebar } from "./sidebar.js";
import { StatusBar } from "./status-bar.js";
import { TopBar } from "./top-bar.js";

/**
 * The signed-in window around every React page: the bar that says something
 * is loading, the sidebar, and one pane with the sites' and accounts' bar on top. It listens for changes while it is
 * open (live.ts), and opens Find from the keyboard. Every press runs through its press layer, whose toasts sit in the corner (kit/press.tsx). `ScrollRestoration` puts a page back where it was scrolled
 * to when Back or Forward returns to it, a full load from a server page too.
 */
export function Shell() {
  const client = useQueryClient();
  useEffect(() => listen(client), [client]);
  useEffect(() => sendOnLeave(), []);
  // Find from anywhere, as on the server pages: "/" outside a field, or Ctrl+K or Cmd+K. On Find itself the box takes the keys.
  const navigate = useNavigate();
  const { pathname, search, key } = useLocation();
  const route = movedRoute(pathname);
  const read = route?.read(new URLSearchParams(search), pathname) ?? null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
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
    <PressProvider>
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
        {/* A page with a named part (one agent, one lesson, one call) is a page of its own for each item. */}
        {read && route ? <Pending read={read} page={route.path.includes(":") ? pathname : route.id} open={key} /> : null}
      </main>
      <ScrollRestoration />
    </PressProvider>
  );
}

/**
 * Under the page while its read is on its way (#7665): a skeleton where the content will be, never a blank pane or a
 * spinner. Every page draws its header at once and its content once its read has come (app.tsx stops waiting for a
 * slow read after a moment), so this is where that content would be. It only watches the read the page itself makes:
 * it never asks for it. When the content is there, the open is measured (opens.ts).
 */
function Pending({ read, page, open }: { read: Read; page: string; open: string }) {
  const { data, isError } = useQuery({ ...queryOf(read), enabled: false, placeholderData: undefined });
  const ready = data !== undefined;
  // A page that moves to another read of its own (a filter, a tab, the next search) keeps what it drew until the new
  // one comes (query.ts `keepPreviousData`), so it gets no skeleton under it: only a page opened afresh does.
  const [drawn, setDrawn] = useState<string | null>(null);
  // Followed while drawing (React's way to keep state in step with what it was given), not in an effect.
  if (ready && drawn !== page) setDrawn(page);
  // Once per open (`open` is the address's own key): Starting agents and its dialogs share one read.
  const key = JSON.stringify(read.key);
  useEffect(() => {
    if (ready) contentShown(JSON.parse(key) as string[]);
  }, [ready, key, open]);
  return ready || isError || drawn === page ? null : <Skeleton />;
}

/** What the window draws before the app's first page is ready: the shell's frame and a skeleton, never a blank page. */
export function ShellSkeleton() {
  return (
    <>
      <div className="wash" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <nav className="sd glass" aria-label="Console" />
      <main className="pane">
        <Skeleton />
      </main>
    </>
  );
}
