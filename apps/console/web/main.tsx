/**
 * The browser's entry: built by scripts/build.mjs into `dist/assets/` and
 * loaded by the shell page the server answers a moved route with
 * (src/http/app-shell.ts).
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";

import { App, routesFor } from "./app.js";
import { createClient } from "./query.js";
import { APP_ROOT_ID } from "./routes.js";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/kit.css";
import "./styles/queue.css";
import "./styles/metrics.css";
import "./styles/inbox.css";
import "./styles/health.css";
import "./styles/roadmap.css";
import "./styles/issues.css";
import "./styles/pulls.css";
import "./styles/gateway.css";
import "./styles/settings.css";
import "./styles/accounts.css";
import "./styles/dialog.css";
import "./styles/agents.css";
import "./styles/playbook.css";

const root = document.getElementById(APP_ROOT_ID);
if (root) {
  const client = createClient();
  createRoot(root).render(
    <StrictMode>
      <App client={client} router={createBrowserRouter(routesFor(client))} />
    </StrictMode>,
  );
}
