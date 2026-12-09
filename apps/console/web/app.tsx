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
import { AnsweredPage, InboxPage } from "./pages/inbox.js";
import { MetricsPage } from "./pages/metrics.js";
import { LessonEditPage, LessonPage, NewLessonPage, PlaybookPage } from "./pages/playbook.js";
import { PullsPage } from "./pages/pulls.js";
import { QueuePage } from "./pages/queue.js";
import { RoadmapPage } from "./pages/roadmap.js";
import { SettingsPage } from "./pages/settings.js";
import { queryOf } from "./query.js";
import { ROUTES, type MovedRoute } from "./routes.js";
import { Shell } from "./shell/shell.js";

/** The page each moved route draws. A route added to the table (routes.ts) does not compile until it has one here. */
const PAGES: Record<MovedRoute["id"], ComponentType> = { find: FindPage, queue: QueuePage, metrics: MetricsPage, inbox: InboxPage, answered: AnsweredPage, health: HealthPage, "health-uptime": UptimePage, "health-agents": AgentsPage, "health-speed": SpeedPage, "health-errors": ErrorsPage, "health-deploys": DeploysPage, roadmap: RoadmapPage, pulls: PullsPage, agents: AgentsAtWorkPage, agent: AgentPage, playbook: PlaybookPage, "lesson-new": NewLessonPage, lesson: LessonPage, "lesson-edit": LessonEditPage, settings: SettingsPage, accounts: AccountsPage, "accounts-replace": AccountsReplacePage, "accounts-remove": AccountsRemovePage, "health-connect": HealthConnectPage, "health-disconnect": HealthDisconnectPage, gateway: GatewayPage, call: CallPage };

/**
 * The app's routes: the shell around every moved page. A page's loader waits
 * for its read, so the page a person is on stays on screen until the next
 * one has its data (the top bar says it is on its way), and a read loaded
 * ahead on hover makes the click immediate. A read that fails still shows
 * the page, which says so itself.
 */
export function routesFor(client: QueryClient): RouteObject[] {
  return [
    {
      Component: Shell,
      children: ROUTES.map((route) => ({
        path: route.path,
        Component: PAGES[route.id],
        loader: async ({ request }: { request: Request }) => {
          const url = new URL(request.url);
          await client.ensureQueryData(queryOf(route.read(url.searchParams, url.pathname))).catch(() => null);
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
