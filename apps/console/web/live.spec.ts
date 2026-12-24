import { describe, expect, it, vi } from "vitest";

import { listen, RETRY_MS } from "./live.js";
import { createClient, queryOf } from "./query.js";
import { errorsRead, findRead, LIVE_FACTS, movedRoute, ROUTES, SHELL_READ, speedHref, speedRead, WORK_READ } from "./routes.js";
import { answer, liveStream } from "./testing/render.js";

const FIND = findRead(new URLSearchParams("q=sign-in"));

async function loaded() {
  answer({ [SHELL_READ.url]: {}, [FIND.url]: { results: [] } });
  const client = createClient();
  await Promise.all([client.fetchQuery(queryOf(SHELL_READ)), client.fetchQuery(queryOf(FIND))]);
  const stale = () => ({ shell: client.getQueryState(SHELL_READ.key)?.isInvalidated, find: client.getQueryState(FIND.key)?.isInvalidated });
  return { client, stale };
}

describe("the live stream", () => {
  it("asks for the lists the React pages read, and nothing else", () => {
    const stream = liveStream();
    listen(createClient(), stream.source);
    expect(stream.url).toBe(`/live?facts=${LIVE_FACTS.join(",")}`);
    expect([...LIVE_FACTS].sort()).toEqual(["agents", "calls", "cards", "errors", "gaps", "health", "issues", "journeys", "plans", "playbook", "pulls", "stalls", "talk"]);
  });

  it("marks stale only the reads that name a fact that changed", async () => {
    const { client, stale } = await loaded();
    const stream = liveStream();
    listen(client, stream.source);
    stream.send("changed", { facts: ["pulls"] });
    expect(stale()).toEqual({ shell: false, find: true });
    stream.send("changed", { facts: ["cards"] });
    expect(stale()).toEqual({ shell: true, find: true });
  });

  it("refetches one item's reads for a change to that item alone, and no list (#7186)", async () => {
    const { client, stale } = await loaded();
    const ITEM = { key: ["item", "7"], url: "/item-7.json", facts: ["issue:7"] };
    const OTHER = { key: ["item", "8"], url: "/item-8.json", facts: ["issue:8"] };
    answer({ [SHELL_READ.url]: {}, [FIND.url]: { results: [] }, [ITEM.url]: {}, [OTHER.url]: {} });
    await Promise.all([client.fetchQuery(queryOf(ITEM)), client.fetchQuery(queryOf(OTHER))]);
    const items = () => ({ seven: client.getQueryState(ITEM.key)?.isInvalidated, eight: client.getQueryState(OTHER.key)?.isInvalidated });
    const stream = liveStream();
    listen(client, stream.source);
    // What a comment on #7 sends.
    stream.send("changed", { facts: ["issue:7"] });
    expect({ ...stale(), ...items() }).toEqual({ shell: false, find: false, seven: true, eight: false });
    // The old word is not heard: the stream names facts.
    stream.send("changed", { areas: ["cards"] });
    expect(stale()).toEqual({ shell: false, find: false });
  });

  it("ignores what it cannot read", async () => {
    const { client, stale } = await loaded();
    const stream = liveStream();
    listen(client, stream.source);
    stream.send("changed", { facts: "pulls" });
    stream.send("changed", "not an object");
    expect(stale()).toEqual({ shell: false, find: false });
  });

  it("reads everything again once a dropped stream is back, since nothing is replayed", async () => {
    const { client, stale } = await loaded();
    const stream = liveStream();
    const stop = listen(client, stream.source);
    stream.send("open");
    expect(stale()).toEqual({ shell: false, find: false });
    stream.send("error");
    stream.send("open");
    expect(stale()).toEqual({ shell: true, find: true });
    stop();
    expect(stream.closed).toBe(true);
  });
});

describe("a stream the browser gave up on", () => {
  it("is opened again after a wait that doubles, and reads everything once it is back", async () => {
    const { client, stale } = await loaded();
    vi.useFakeTimers();
    try {
      const stream = liveStream();
      const stop = listen(client, stream.source);
      // A drop the browser retries by itself opens nothing new.
      stream.send("error");
      vi.advanceTimersByTime(RETRY_MS.most);
      expect(stream.opened).toBe(1);
      // The console answered 503 or 502: the browser closed the stream for good.
      stream.readyState = 2;
      stream.send("error");
      vi.advanceTimersByTime(RETRY_MS.first - 1);
      expect(stream.opened).toBe(1);
      vi.advanceTimersByTime(1);
      expect(stream.opened).toBe(2);
      // Refused again: the next try waits twice as long.
      stream.send("error");
      vi.advanceTimersByTime(RETRY_MS.first * 2 - 1);
      expect(stream.opened).toBe(2);
      vi.advanceTimersByTime(1);
      expect(stream.opened).toBe(3);
      stream.readyState = 1;
      stream.send("open");
      expect(stale()).toEqual({ shell: true, find: true });
      // Stopped while a try is waiting: no stream is opened afterwards.
      stream.readyState = 2;
      stream.send("error");
      stop();
      vi.advanceTimersByTime(RETRY_MS.most * 2);
      expect(stream.opened).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the table of moved routes", () => {
  it("knows Find, Work, Members, Shipping, Health's seven tabs, the Roadmap, Agents and each agent's page, the Playbook, Settings, Starting agents and its dialogs, Health's key dialogs, and the MCP gateway and each call, and nothing else yet, whatever their query", () => {
    expect(ROUTES.map((route) => route.path)).toEqual(["/find", "/work", "/members", "/shipping", "/health", "/health/access", "/health/uptime", "/health/agents", "/health/speed", "/health/errors", "/health/deploys", "/roadmap", "/agents", "/agents/:id", "/playbook", "/playbook/new", "/playbook/:id", "/playbook/:id/edit", "/settings", "/settings/accounts", "/settings/accounts/replace", "/settings/accounts/remove", "/health/connect", "/health/disconnect", "/settings/gateway", "/settings/gateway/calls/:id"]);
    expect(movedRoute("/find")?.id).toBe("find");
    expect(movedRoute("/work")?.id).toBe("work");
    // Queue and Pull requests are Work now (#7420): their old addresses are the server's redirects, not pages.
    expect([movedRoute("/queue"), movedRoute("/pulls")]).toEqual([null, null]);
    expect(movedRoute("/members")?.id).toBe("members");
    // Metrics is Shipping now: its old address is the server's redirect.
    expect([movedRoute("/shipping")?.id, movedRoute("/metrics")]).toEqual(["shipping", null]);
    expect(movedRoute("/health/access")?.id).toBe("health-access");
    // The Inbox folded into Work (#7600): its addresses are the server's to redirect, never a page of the app.
    expect(movedRoute("/inbox")).toBeNull();
    expect(movedRoute("/inbox/answered")).toBeNull();
    expect(movedRoute("/health")?.id).toBe("health");
    expect(movedRoute("/health/agents")?.id).toBe("health-agents");
    expect(movedRoute("/health/speed")?.id).toBe("health-speed");
    expect(movedRoute("/health/errors")?.id).toBe("health-errors");
    expect(movedRoute("/health/deploys")?.id).toBe("health-deploys");
    expect(movedRoute("/roadmap")?.id).toBe("roadmap");
    expect(movedRoute("/agents")?.id).toBe("agents");
    expect(movedRoute(`/agents/${"a".repeat(43)}`)?.id).toBe("agent");
    // An agent's read and the message written to it stay the server's (#7402).
    for (const path of ["/agents.json", `/agents/${"a".repeat(43)}.json`, `/agents/${"a".repeat(43)}/message`]) expect([path, movedRoute(path)]).toEqual([path, null]);
    // The Playbook's pages (#7404): New lesson before a lesson's own, and the reads and writes stay the server's.
    expect(["/playbook", "/playbook/new", "/playbook/12", "/playbook/12/edit"].map((path) => movedRoute(path)?.id)).toEqual(["playbook", "lesson-new", "lesson", "lesson-edit"]);
    for (const path of ["/playbook.json", "/playbook/lessons/12.json", "/playbook/12/retire"]) expect([path, movedRoute(path)]).toEqual([path, null]);
    // Settings, Starting agents and its dialogs, and Health's key dialogs (#7405); their reads and writes stay the server's.
    expect(["/settings", "/settings/accounts", "/settings/accounts/replace", "/settings/accounts/remove", "/health/connect", "/health/disconnect"].map((path) => movedRoute(path)?.id)).toEqual([
      "settings",
      "accounts",
      "accounts-replace",
      "accounts-remove",
      "health-connect",
      "health-disconnect",
    ]);
    for (const path of ["/settings.json", "/settings/stalls", "/settings/accounts.json", "/settings/accounts/address", "/settings/accounts/test", "/health/connect.json", "/health/connect/test"]) expect([path, movedRoute(path)]).toEqual([path, null]);
    // The MCP gateway and one call (#7403); their reads and Ending a connection stay the server's.
    expect(["/settings/gateway", "/settings/gateway/calls/12"].map((path) => movedRoute(path)?.id)).toEqual(["gateway", "call"]);
    for (const path of ["/settings/gateway.json", "/settings/gateway/calls/12.json", "/settings/connections/3/end"]) expect([path, movedRoute(path)]).toEqual([path, null]);
    // A press's chip moves when an agent or the line does, not only when a pull request changes (#7182).
    expect(WORK_READ.facts).toEqual(expect.arrayContaining(["pulls", "agents", "plans", "cards"]));
    // A pull request's own page and the Fix press stay the server's (#7182).
    for (const path of ["/pulls.json", "/pulls/12", "/pulls/12/fix"]) expect([path, movedRoute(path)]).toEqual([path, null]);
    // The old Stuck page's address (a redirect to the Roadmap's list), and the reads and the writes stay the server's.
    for (const path of ["/", "/find/", "/find.json", "/finder", "/work.json", "/queue.json", "/queue/12/move", "/members.json", "/shipping.json", "/issues/12", "/roadmap.json", "/roadmap/12/park", "/inbox.json", "/inbox/stalls", "/inbox/12/answer", "/inbox/gaps/3/granted", "/cards/12/answer", "/gaps/granted", "/stalls/12/restart", "/health/access.json", "/health.json", "/health/speed.json", "/health/errors.json", "/health/deploys.json"]) expect([path, movedRoute(path)]).toEqual([path, null]);
  });

  it("reads Speed by its source and environment, and Errors by whether all are asked for", () => {
    // No source is the web in staging (#7464): Speed opens on what members wait for.
    expect(speedRead(new URLSearchParams(""))).toEqual({ key: ["health", "speed", "web", "staging"], url: "/health/speed.json?source=web&env=staging", facts: ["health"] });
    expect(speedRead(new URLSearchParams("source=console"))).toEqual({ key: ["health", "speed", "console", ""], url: "/health/speed.json?source=console", facts: ["health"] });
    // The API's source also names the span its own record is read over (#7512): the last 24 hours unless 7 days is asked.
    expect(speedRead(new URLSearchParams("source=api&env=production"))).toMatchObject({ key: ["health", "speed", "api", "production", "24h"], url: "/health/speed.json?source=api&env=production&range=24h" });
    expect(speedRead(new URLSearchParams("source=api&range=7d"))).toMatchObject({ key: ["health", "speed", "api", "staging", "7d"], url: "/health/speed.json?source=api&env=staging&range=7d" });
    expect(speedRead(new URLSearchParams("source=web&range=7d")).url).toBe("/health/speed.json?source=web&env=staging");
    expect([speedHref("api", "staging", "7d"), speedHref("api", "production", "24h"), speedHref("web", "staging", "7d")]).toEqual(["/health/speed?source=api&range=7d", "/health/speed?source=api&env=production", "/health/speed"]);
    // An unknown source is the web; an unknown environment is Staging.
    expect(speedRead(new URLSearchParams("source=nope&env=nope")).url).toBe("/health/speed.json?source=web&env=staging");
    expect(speedRead(new URLSearchParams("source=web&env=nope")).url).toBe("/health/speed.json?source=web&env=staging");
    expect([speedHref("console", "production"), speedHref("web"), speedHref("web", "production"), speedHref("api", "production")]).toEqual([
      "/health/speed?source=console",
      "/health/speed",
      "/health/speed?env=production",
      "/health/speed?source=api&env=production",
    ]);
    expect(errorsRead(new URLSearchParams("errors=all"))).toEqual({ key: ["health", "errors", "all"], url: "/health/errors.json?errors=all", facts: ["errors"] });
    expect(errorsRead(new URLSearchParams("")).url).toBe("/health/errors.json");
  });

  it("reads Find by its question and kind, and an unknown kind is all", () => {
    expect(findRead(new URLSearchParams("q=+sign-in+&kind=pulls"))).toMatchObject({ key: ["find", "sign-in", "pulls"], url: "/find.json?q=sign-in&kind=pulls" });
    expect(findRead(new URLSearchParams("kind=everything")).url).toBe("/find.json?q=&kind=all");
  });
});
