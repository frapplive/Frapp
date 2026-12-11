import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ComponentType } from "react";
import { RouterProvider, type DataRouter, type RouteObject } from "react-router";

import { AccountsPage, AccountsRemovePage, AccountsReplacePage } from "./pages/accounts.js";
import { FindPage } from "./pages/find.js";
import { CallPage, GatewayPage } from "./pages/gateway.js";
import { AgentsPage, HealthPage, UptimePage } from "./pages/health.js";
import { HealthConnectPage, HealthDisconnectPage } from "./pages/health-connect.js";
import { DeploysPage, ErrorsPage, SpeedPage } from "./pages/health-tabs.js";
import { AgentPage, AgentsAtWorkPage } from "./pages/agents.js";
import { AccessPage } from "./pages/health-access.js";
import { MetricsPage } from "./pages/metrics.js";
import { LessonEditPage, LessonPage, NewLessonPage, PlaybookPage } from "./pages/playbook.js";
import { RoadmapPage } from "./pages/roadmap.js";
import { SettingsPage } from "./pages/settings.js";
import { WorkPage } from "./pages/work.js";
import { queryOf } from "./query.js";
import { ROUTES, type MovedRoute } from "./routes.js";
import { openBegins } from "./opens.js";
import { Shell, ShellSkeleton } from "./shell/shell.js";

/** The page each moved route draws. A route added to the table (routes.ts) does not compile until it has one here. */
const PAGES: Record<MovedRoute["id"], ComponentType> = { find: FindPage, work: WorkPage, metrics: MetricsPage, health: HealthPage, "health-access": AccessPage, "health-uptime": UptimePage, "health-agents": AgentsPage, "health-speed": SpeedPage, "health-errors": ErrorsPage, "health-deploys": DeploysPage, roadmap: RoadmapPage, agents: AgentsAtWorkPage, agent: AgentPage, playbook: PlaybookPage, "lesson-new": NewLessonPage, lesson: LessonPage, "lesson-edit": LessonEditPage, settings: SettingsPage, accounts: AccountsPage, "accounts-replace": AccountsReplacePage, "accounts-remove": AccountsRemovePage, "health-connect": HealthConnectPage, "health-disconnect": HealthDisconnectPage, gateway: GatewayPage, call: CallPage };

/** How long a click waits for its page's read before it draws the page with a skeleton in the read's place (#7665). */
export const SKELETON_AFTER_MS = 150;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The app's routes: the shell around every moved page. A page's loader starts its read and waits for it at most
 * `SKELETON_AFTER_MS`: an answer by then (or one already kept, or loaded ahead on hover or press) draws the page
 * whole, and a slower one draws it at once with a skeleton where its content will be (shell.tsx), so a click never
 * leaves the last page up while the server works. A read that fails still shows the page, which says so itself.
 *
 * Each loader also says an open begins (opens.ts), so Health › Speed can say how long people wait.
 */
export function routesFor(client: QueryClient): RouteObject[] {
  return [
    {
      Component: Shell,
      HydrateFallback: ShellSkeleton,
      children: ROUTES.map((route) => ({
        path: route.path,
        Component: PAGES[route.id],
        loader: async ({ request }: { request: Request }) => {
          const url = new URL(request.url);
          const query = queryOf(route.read(url.searchParams, url.pathname));
          const kept = client.getQueryData(query.queryKey) !== undefined;
          const first = openBegins(route.id, query.queryKey, kept) === "load";
          const read = client.ensureQueryData(query).catch(() => null);
          if (kept) return null;
          // A full load of an address that names a row (a link to an error, `#error-…`) waits for the rows, so
          // ScrollRestoration has them to land on. A click to one in the app is Work's, which lands once its rows come.
          await (first && window.location.hash ? read : Promise.race([read, wait(SKELETON_AFTER_MS)]));
          return null;
        },
      })),
    },
  ];
}

export function App({ client, router }: { client: QueryClient; router: DataRouter }) {
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
