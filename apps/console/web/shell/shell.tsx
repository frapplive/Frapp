import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Outlet, ScrollRestoration } from "react-router";

import { listen } from "../live.js";
import { Sidebar } from "./sidebar.js";
import { TopBar } from "./top-bar.js";

/**
 * The signed-in window around every React page: the bar that says something
 * is loading, the sidebar, and one pane. It listens for changes while it is
 * open (live.ts). `ScrollRestoration` puts a page back where it was scrolled
 * to when Back or Forward returns to it, a full load from a server page too.
 */
export function Shell() {
  const client = useQueryClient();
  useEffect(() => listen(client), [client]);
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
        <Outlet />
      </main>
      <ScrollRestoration />
    </>
  );
}
