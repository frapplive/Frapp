// api-watch-alert.mjs (#7641): the staging API watch's one alert. A failed
// watch raises it, a clean one closes it, and a watch that judged nothing
// leaves it as it is.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { ALERT, decide, issueBody, runApiWatchAlert } from "../api-watch-alert.mjs";
import { makeFetchMock } from "./helpers.mjs";

const quiet = { log() {} };

describe("decide", () => {
  it("raises on a rollback, a refused rollback, a broken watch, or a job that died without a verdict", () => {
    for (const verdict of ["rolled-back", "not-rolled-back", "error"]) assert.equal(decide({ verdict, result: "failure" }), "raise");
    assert.equal(decide({ verdict: "", result: "failure" }), "raise");
    assert.equal(decide({ verdict: "", result: "cancelled" }), "raise");
  });

  it("closes on a clean watch", () => {
    assert.equal(decide({ verdict: "clean", result: "success" }), "close");
  });

  it("leaves the alert alone when nothing was judged", () => {
    for (const verdict of ["superseded", "moved-by-hand", "nothing-to-watch"]) assert.equal(decide({ verdict, result: "success" }), "none");
    assert.equal(decide({ verdict: "", result: "skipped" }), "none");
  });
});

describe("runApiWatchAlert", () => {
  const args = { token: "t", repo: "o/r", runUrl: "https://github.com/o/r/actions/runs/1", sha: "a".repeat(40), logger: quiet };

  it("files the alert on a rollback, saying staging serves the previous build", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [] },
      { method: "POST", path: "/issues", body: { number: 7, assignees: [{ login: "pdcarlson" }] } },
    ]);
    const out = await runApiWatchAlert({ ...args, verdict: "rolled-back", result: "failure", fetchImpl });
    assert.equal(out.alert.action, "created");
    const created = JSON.parse(calls.find((c) => c.method === "POST").body);
    assert.equal(created.title, ALERT.title);
    assert.match(created.body, /moved all traffic back to the last revision that finished a clean watch/);
  });

  it("closes an open alert on a clean watch, and touches nothing otherwise", async () => {
    const open = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [{ number: 7, state: "open", title: ALERT.title }] },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/7", body: {} },
    ]);
    const closed = await runApiWatchAlert({ ...args, verdict: "clean", result: "success", fetchImpl: open.fetchImpl });
    assert.deepEqual(closed.alert.closed, [7]);
    const idle = makeFetchMock([]);
    await runApiWatchAlert({ ...args, verdict: "superseded", result: "success", fetchImpl: idle.fetchImpl });
    assert.equal(idle.calls.length, 0);
  });

  it("says when staging may still serve the failing build", () => {
    assert.match(issueBody({ verdict: "not-rolled-back", result: "failure", runUrl: "u", sha: "", repo: "o/r" }), /may still be serving the failing build/);
  });
});
