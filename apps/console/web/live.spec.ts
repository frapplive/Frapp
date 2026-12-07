import { describe, expect, it } from "vitest";

import { listen } from "./live.js";
import { createClient, queryOf } from "./query.js";
import { findRead, LIVE_AREAS, movedRoute, ROUTES, SHELL_READ } from "./routes.js";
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
  it("asks for the areas the React pages read, and nothing else", () => {
    const stream = liveStream();
    listen(createClient(), stream.source);
    expect(stream.url).toBe(`/live?areas=${LIVE_AREAS.join(",")}`);
    expect([...LIVE_AREAS].sort()).toEqual(["agents", "cards", "gaps", "issues", "plans", "pulls", "stalls", "talk"]);
  });

  it("marks stale only the reads tagged with an area that changed", async () => {
    const { client, stale } = await loaded();
    const stream = liveStream();
    listen(client, stream.source);
    stream.send("changed", { areas: ["pulls"] });
    expect(stale()).toEqual({ shell: false, find: true });
    stream.send("changed", { areas: ["cards"] });
    expect(stale()).toEqual({ shell: true, find: true });
  });

  it("ignores what it cannot read", async () => {
    const { client, stale } = await loaded();
    const stream = liveStream();
    listen(client, stream.source);
    stream.send("changed", { areas: "pulls" });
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

describe("the table of moved routes", () => {
  it("knows Find and nothing else yet, whatever its query", () => {
    expect(ROUTES.map((route) => route.path)).toEqual(["/find"]);
    expect(movedRoute("/find")?.id).toBe("find");
    for (const path of ["/", "/find/", "/find.json", "/finder", "/issues/12", "/roadmap", "/inbox"]) expect([path, movedRoute(path)]).toEqual([path, null]);
  });

  it("reads Find by its question and kind, and an unknown kind is all", () => {
    expect(findRead(new URLSearchParams("q=+sign-in+&kind=pulls"))).toMatchObject({ key: ["find", "sign-in", "pulls"], url: "/find.json?q=sign-in&kind=pulls" });
    expect(findRead(new URLSearchParams("kind=everything")).url).toBe("/find.json?q=&kind=all");
  });
});
