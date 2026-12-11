// The API watch drill's stand-in (#7641): a ~30-line server that answers what
// api-watch.mjs's probes ask the real API, with no secret and no database.
// `DRILL_MODE=bad` is the deliberately broken build: ready on /health/ready,
// so it would pass the deploy's own check, then a 500 on GET
// /v1/client-policy, a route the watch probes. Never deployed as the API:
// api-watch-drill.mjs runs it as its own service, `frapp-api-drill`.

import { createServer } from "node:http";

const mode = process.env.DRILL_MODE ?? "good";
const commit = process.env.DEPLOYED_GIT_COMMIT ?? "";
const allowedOrigin = process.env.DRILL_ALLOWED_ORIGIN ?? "";

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://drill");
  if (pathname === "/health" || pathname === "/health/ready") return send(res, 200, { status: "ok", commit });
  if (pathname === "/v1/client-policy") {
    if (req.method === "OPTIONS") {
      const origin = req.headers.origin;
      const cors = origin && origin === allowedOrigin ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET" } : {};
      return send(res, 204, undefined, cors);
    }
    if (mode === "bad") return send(res, 500, { message: "drill: a deliberately broken build" });
    return send(res, 200, { update_required: false });
  }
  return send(res, 404, { message: "not found" });
}).listen(Number(process.env.PORT ?? 8080));
