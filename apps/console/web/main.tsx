/**
 * The browser's entry: built by scripts/build.mjs into `dist/assets/` and
 * loaded by the shell page the server answers a moved route with
 * (src/http/app-shell.ts).
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";

import { App, hashGoingTo, routesFor } from "./app.js";
import { createClient } from "./query.js";
import { APP_ROOT_ID } from "./routes.js";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/kit.css";
import "./styles/work.css";
import "./styles/metrics.css";
import "./styles/members.css";
import "./styles/card.css";
import "./styles/health.css";
import "./styles/roadmap.css";
import "./styles/issues.css";
import "./styles/gateway.css";
import "./styles/settings.css";
import "./styles/accounts.css";
import "./styles/dialog.css";
import "./styles/agents.css";
import "./styles/playbook.css";

const root = document.getElementById(APP_ROOT_ID);
if (root) {
  const client = createClient();
  // A first load's loaders run before `createBrowserRouter` has returned, so the address is read from the window then.
  const made: { router?: ReturnType<typeof createBrowserRouter> } = {};
  const hash = hashGoingTo(() => made.router);
  const router = (made.router = createBrowserRouter(routesFor(client, () => (made.router ? hash() : window.location.hash))));
  createRoot(root).render(
    <StrictMode>
      <App client={client} router={router} />
    </StrictMode>,
  );
}
