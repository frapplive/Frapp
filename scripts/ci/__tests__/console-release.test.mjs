// The console machine's updater (scripts/gcp/console/console-release.mjs):
// real archives, a real directory tree and real symlinks, with the service
// and its health route stood in for.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  KEPT_RELEASES,
  SILENT_RUNS_BEFORE_RESTART,
  activeRelease,
  directorySource,
  parsePointer,
  readState,
  sourceFor,
  tick,
} from "../../gcp/console/console-release.mjs";

const sha = (letter) => letter.repeat(40);
const A = sha("a");
const B = sha("b");
const C = sha("c");

let scratch = [];
afterEach(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
  scratch = [];
});
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "console-release-"));
  scratch.push(dir);
  return dir;
}

/** A directory laid out like the releases bucket. */
function bucket() {
  const dir = temp();
  mkdirSync(join(dir, "releases"));
  return {
    dir,
    /** Publishes a release and points `current.json` at it. `builtAs` is what its config.json claims. */
    publish(release, { builtAs = release, server = true, sha256, publishedAt } = {}) {
      const stage = temp();
      writeFileSync(join(stage, "config.json"), JSON.stringify({ release: builtAs }));
      if (server) writeFileSync(join(stage, "server.mjs"), `// ${release}\n`);
      const archive = join(dir, "releases", `${release}.tar.gz`);
      execFileSync("tar", ["-czf", archive, "-C", stage, "."]);
      const actual = createHash("sha256").update(readFileSync(archive)).digest("hex");
      writeFileSync(join(dir, "current.json"), JSON.stringify({ sha: release, sha256: sha256 ?? actual, ...(publishedAt ? { publishedAt: publishedAt.toISOString() } : {}) }));
    },
  };
}

/**
 * The console service. It "runs" whatever `current` points at when it was
 * last restarted, is healthy unless that release is in `broken`, and answers
 * at all unless `hung`.
 */
function service(root, { broken = [], databaseDown = false } = {}) {
  const state = { running: activeRelease(root), restarts: 0, hung: false, databaseDown };
  return {
    state,
    health: async () => ({
      ok: !state.hung && !state.databaseDown && state.running !== null && !broken.includes(state.running),
      release: state.hung || broken.includes(state.running) ? null : state.running,
    }),
    alive: async () => ({ ok: !state.hung && state.running !== null && !broken.includes(state.running), release: state.running }),
    restart: async () => {
      state.restarts += 1;
      state.hung = false;
      state.running = activeRelease(root);
    },
  };
}

const run = (root, source, svc, log = []) =>
  tick({ root, source: directorySource(source.dir), service: svc, sleep: async () => {}, log: (entry) => log.push(entry) });

describe("the pointer", () => {
  it("is taken only as a commit and a checksum; the object's path is derived, never read", () => {
    const pointer = parsePointer(JSON.stringify({ sha: A, sha256: "f".repeat(64), object: "../../etc/passwd" }));
    assert.deepEqual(pointer, { sha: A, sha256: "f".repeat(64), object: `releases/${A}.tar.gz`, publishedAt: null });
  });

  it("is refused when it is not JSON, names no commit or carries no checksum", () => {
    assert.throws(() => parsePointer("<html>"), /not JSON/);
    assert.throws(() => parsePointer(JSON.stringify({ sha: "main", sha256: "f".repeat(64) })), /names no commit/);
    assert.throws(() => parsePointer(JSON.stringify({ sha: `../${A}`, sha256: "f".repeat(64) })), /names no commit/);
    assert.throws(() => parsePointer(JSON.stringify({ sha: A })), /no SHA-256/);
  });

  it("comes from a bucket or a directory, and nothing else", () => {
    assert.throws(() => sourceFor("https://example.com/releases"), /gs:\/\/<bucket> or file:/);
    assert.throws(() => sourceFor(undefined), /gs:\/\/<bucket> or file:/);
    assert.equal(typeof sourceFor("gs://frapp-console-releases").pointer, "function");
  });
});

describe("a deploy", () => {
  it("unpacks the first release, points current at it and restarts the console", async () => {
    const root = temp();
    const source = bucket();
    source.publish(A);
    const svc = service(root);
    const log = [];
    assert.equal(await run(root, source, svc, log), "deployed");
    assert.equal(activeRelease(root), A);
    assert.equal(readFileSync(join(root, "current", "server.mjs"), "utf8"), `// ${A}\n`);
    assert.equal(svc.state.restarts, 1);
    assert.deepEqual(log, [{ event: "deployed", release: A, before: null }]);
    // The archive and the unpacking directory are gone.
    assert.deepEqual(readdirSync(join(root, "releases")), [A]);
  });

  it("does nothing on the next run, and nothing when the bucket cannot be read", async () => {
    const root = temp();
    const source = bucket();
    source.publish(A);
    const svc = service(root);
    await run(root, source, svc);
    assert.equal(await run(root, source, svc), "idle");
    rmSync(join(source.dir, "current.json"));
    const log = [];
    assert.equal(await run(root, source, svc, log), "idle");
    assert.equal(log[0].event, "pointer_unreadable");
    assert.equal(svc.state.restarts, 1);
    assert.equal(activeRelease(root), A);
  });

  it("lets a new pointer settle for two minutes, so a second merge right after the first restarts the console once", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    const at = (seconds) => new Date(Date.parse("2026-12-05T05:30:00Z") + seconds * 1000);
    const runAt = (seconds, log = []) =>
      tick({ root, source: directorySource(source.dir), service: svc, sleep: async () => {}, log: (entry) => log.push(entry), now: () => at(seconds) });
    // A first release does not wait: nothing is running to restart.
    source.publish(A, { publishedAt: at(0) });
    assert.equal(await runAt(0), "deployed");
    source.publish(B, { publishedAt: at(60) });
    const log = [];
    assert.equal(await runAt(90, log), "settling");
    assert.deepEqual(log, [{ event: "settling", release: B, running: A, seconds_left: 90 }]);
    // The next merge replaces B before it was deployed.
    source.publish(C, { publishedAt: at(150) });
    assert.equal(await runAt(170), "settling");
    // Two minutes from B, the first pointer that waited, not from C: merges that keep coming cannot hold a deploy back.
    assert.equal(await runAt(181), "deployed");
    assert.equal(activeRelease(root), C);
    // A was deployed once and C once: B never cost a restart.
    assert.equal(svc.state.restarts, 2);
    assert.ok(!existsSync(join(root, "releases", B)));
    assert.equal(readState(root).waitingSince, undefined);
    // The next pointer waits its own two minutes.
    source.publish(A, { publishedAt: at(300) });
    assert.equal(await runAt(310), "settling");
  });

  it("replaces a running release known to be bad at once, without settling", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root, { broken: [A] });
    const now = new Date("2026-12-05T05:30:00Z");
    source.publish(A, { publishedAt: now });
    assert.equal(await tick({ root, source: directorySource(source.dir), service: svc, sleep: async () => {}, now: () => now }), "first_release_unhealthy");
    source.publish(B, { publishedAt: now });
    assert.equal(await tick({ root, source: directorySource(source.dir), service: svc, sleep: async () => {}, now: () => now }), "deployed");
    assert.equal(activeRelease(root), B);
  });

  it("still restarts a silent console while a pointer settles, and deploys at once with settleSeconds 0", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    const now = new Date("2026-12-05T05:30:00Z");
    source.publish(A);
    await run(root, source, svc);
    source.publish(B, { publishedAt: now });
    svc.state.hung = true;
    const settle = () => tick({ root, source: directorySource(source.dir), service: svc, sleep: async () => {}, now: () => now });
    for (let i = 1; i < SILENT_RUNS_BEFORE_RESTART; i++) assert.equal(await settle(), "settling");
    assert.equal(await settle(), "restarted");
    assert.equal(activeRelease(root), A);
    assert.equal(await tick({ root, source: directorySource(source.dir), service: svc, sleep: async () => {}, now: () => now, settleSeconds: 0 }), "deployed");
    assert.equal(activeRelease(root), B);
  });

  it("moves to a newer release and keeps the one before", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    source.publish(A);
    await run(root, source, svc);
    source.publish(B);
    assert.equal(await run(root, source, svc), "deployed");
    assert.equal(activeRelease(root), B);
    assert.deepEqual(readdirSync(join(root, "releases")).sort(), [A, B]);
  });

  it("rolls back by itself when the new release fails its health check, and never tries it again", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root, { broken: [B] });
    source.publish(A);
    await run(root, source, svc);
    source.publish(B);
    const log = [];
    assert.equal(await run(root, source, svc, log), "rolled_back");
    assert.equal(activeRelease(root), A);
    assert.equal(svc.state.running, A);
    assert.deepEqual(log, [{ event: "rolled_back", from: B, to: A, healthy: true }]);
    assert.deepEqual(readState(root).bad, { [B]: "failed its health check" });
    // The pointer still names B: the next run leaves the console alone.
    const restarts = svc.state.restarts;
    assert.equal(await run(root, source, svc), "idle");
    assert.equal(svc.state.restarts, restarts);
    // A fixed release after it deploys normally.
    source.publish(C);
    assert.equal(await run(root, source, svc), "deployed");
    assert.equal(activeRelease(root), C);
  });

  it("leaves a first release in place when it is unhealthy, since there is nothing to go back to", async () => {
    const root = temp();
    const source = bucket();
    source.publish(A);
    const svc = service(root, { broken: [A] });
    const log = [];
    assert.equal(await run(root, source, svc, log), "first_release_unhealthy");
    assert.equal(activeRelease(root), A);
    assert.deepEqual(log, [{ event: "first_release_unhealthy", release: A }]);
  });

  it("takes a fix after a first release that never came up", async () => {
    const root = temp();
    const source = bucket();
    source.publish(A);
    const svc = service(root, { broken: [A] });
    assert.equal(await run(root, source, svc), "first_release_unhealthy");
    // The broken release is what is running, so waiting for it to be healthy would wait forever.
    source.publish(B);
    assert.equal(await run(root, source, svc), "deployed");
    assert.equal(activeRelease(root), B);
  });

  it("takes a fix after a rollback that could not bring the old release back", async () => {
    const root = temp();
    const source = bucket();
    const broken = [B];
    const svc = service(root, { broken });
    source.publish(A);
    await run(root, source, svc);
    source.publish(B);
    // A stops coming up only once B has replaced it, as when B's migration broke A.
    const restart = svc.restart;
    svc.restart = async () => {
      if (!broken.includes(A)) broken.push(A);
      await restart();
    };
    const log = [];
    assert.equal(await run(root, source, svc, log), "rolled_back");
    assert.equal(log.at(-1).healthy, false);
    assert.deepEqual(Object.keys(readState(root).bad).sort(), [A, B]);
    source.publish(C);
    assert.equal(await run(root, source, svc), "deployed");
    assert.equal(activeRelease(root), C);
  });

  it("still restarts a console that has stopped answering while a release waits", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    source.publish(A);
    await run(root, source, svc);
    svc.state.hung = true;
    source.publish(B);
    for (let i = 1; i < SILENT_RUNS_BEFORE_RESTART; i += 1) {
      assert.equal(await run(root, source, svc), "waiting_for_health");
    }
    assert.equal(await run(root, source, svc), "restarted");
    assert.equal(await run(root, source, svc), "deployed");
    assert.equal(activeRelease(root), B);
  });

  it("waits while the running release is unhealthy, so a database outage marks no good release bad", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    source.publish(A);
    await run(root, source, svc);
    svc.state.databaseDown = true;
    source.publish(B);
    const log = [];
    assert.equal(await run(root, source, svc, log), "waiting_for_health");
    assert.equal(activeRelease(root), A);
    assert.deepEqual(readState(root).bad, {});
    svc.state.databaseDown = false;
    assert.equal(await run(root, source, svc), "deployed");
    assert.equal(activeRelease(root), B);
  });

  it("refuses an archive whose checksum is not the pointer's, and one built as another commit", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    source.publish(A, { sha256: "0".repeat(64) });
    await assert.rejects(run(root, source, svc), /has SHA-256 .* and current\.json says 0{64}/);
    source.publish(A, { builtAs: B });
    await assert.rejects(run(root, source, svc), /was built as/);
    source.publish(A, { server: false });
    await assert.rejects(run(root, source, svc), /has no server\.mjs/);
    assert.equal(activeRelease(root), null);
    assert.equal(svc.state.restarts, 0);
    assert.deepEqual(readdirSync(join(root, "releases")), []);
  });

  it(`keeps the last ${KEPT_RELEASES} releases on disk`, async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    const all = ["1", "2", "3", "4", "5", "6", "7"].map(sha);
    for (const release of all) {
      source.publish(release);
      assert.equal(await run(root, source, svc), "deployed");
    }
    const kept = readdirSync(join(root, "releases"));
    assert.equal(kept.length, KEPT_RELEASES);
    assert.ok(kept.includes(all[6]) && kept.includes(all[5]), "the running release and the one before stay");
    assert.ok(!kept.includes(all[0]));
  });
});

describe("the watchdog", () => {
  it(`restarts a console that has not answered for ${SILENT_RUNS_BEFORE_RESTART} runs, and not before`, async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    source.publish(A);
    await run(root, source, svc);
    svc.state.hung = true;
    const log = [];
    for (let i = 1; i < SILENT_RUNS_BEFORE_RESTART; i += 1) {
      assert.equal(await run(root, source, svc, log), "idle");
      assert.equal(readState(root).silentRuns, i);
    }
    assert.equal(svc.state.restarts, 1);
    assert.equal(await run(root, source, svc, log), "restarted");
    assert.equal(svc.state.restarts, 2);
    assert.equal(readState(root).silentRuns, 0);
    assert.equal(log.at(-1).event, "restarted");
  });

  it("forgets a silent run once the console answers again", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    source.publish(A);
    await run(root, source, svc);
    svc.state.hung = true;
    await run(root, source, svc);
    svc.state.hung = false;
    await run(root, source, svc);
    assert.equal(readState(root).silentRuns, 0);
    assert.ok(existsSync(join(root, "state.json")));
  });

  it("does nothing on a machine with no release yet and none published", async () => {
    const root = temp();
    const source = bucket();
    const svc = service(root);
    assert.equal(await run(root, source, svc), "idle");
    assert.equal(svc.state.restarts, 0);
  });
});
