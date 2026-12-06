import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  DONE_SENTINEL,
  FAILED_SENTINEL,
  readSandboxState,
} from "../sandbox-state.mjs";
import { SANDBOX_PATTERN } from "../routine-heartbeat.mjs";

const SCRIPT = fileURLToPath(new URL("../sandbox-state.mjs", import.meta.url));

describe("readSandboxState", () => {
  const roots = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true });
  });
  const checkout = (files = {}) => {
    const root = mkdtempSync(join(tmpdir(), "sandbox-state-"));
    roots.push(root);
    for (const [name, body] of Object.entries(files))
      writeFileSync(join(root, name), body);
    return root;
  };

  it("reads done from .cloud-sandbox-up.done, WARN lines and all", () => {
    const root = checkout({
      [DONE_SENTINEL]:
        "2026-12-06T23:00:00Z\nWARN: the workspace package build failed\n",
    });
    assert.equal(readSandboxState(root), "done");
  });

  it("reads the class from a classified failure", () => {
    const root = checkout({
      [FAILED_SENTINEL]:
        "2026-12-06T23:00:00Z — 'supabase start' failed (policy) — set Network = Full\n",
    });
    assert.equal(readSandboxState(root), "failed:policy");
  });

  const depsSentinel = {
    [FAILED_SENTINEL]:
      "2026-12-06T23:00:00Z — node_modules/.bin/turbo does not run (dependencies) — run npm ci (see the log)\n",
  };

  it("reads failed:dependencies when turbo still doesn't run", () => {
    const root = checkout(depsSentinel);
    assert.equal(
      readSandboxState(root, { turbo: () => false }),
      "failed:dependencies",
    );
    // With no node_modules at all, the real check says so too.
    assert.equal(readSandboxState(root), "failed:dependencies");
  });

  it("reads done when the session's npm ci repaired a dependencies bringup", () => {
    const root = checkout(depsSentinel);
    let asked = "";
    const state = readSandboxState(root, {
      turbo: (at) => {
        asked = at;
        return true;
      },
    });
    assert.equal(state, "done");
    assert.equal(asked, root);
  });

  it("asks turbo only about a dependencies failure", () => {
    const root = checkout({
      [FAILED_SENTINEL]:
        "2026-12-06T23:00:00Z — 'supabase start' failed (policy)\n",
    });
    assert.equal(
      readSandboxState(root, {
        turbo: () => assert.fail("turbo checked for a policy failure"),
      }),
      "failed:policy",
    );
  });

  it("reads plain failed when the sentinel names no class", () => {
    const root = checkout({
      [FAILED_SENTINEL]:
        "2026-12-06T23:00:00Z — Could not repair local Postgres default ACLs (see the log above).\n",
    });
    assert.equal(readSandboxState(root), "failed");
  });

  it("looks for the class on the first line only", () => {
    const root = checkout({
      [FAILED_SENTINEL]:
        "2026-12-06T23:00:00Z — Docker daemon did not start.\nWARN: something (dependencies)\n",
    });
    assert.equal(readSandboxState(root), "failed");
  });

  it("reads none with no sentinel in a cloud sandbox", () => {
    assert.equal(readSandboxState(checkout(), { cloud: () => true }), "none");
  });

  it("reads off with no sentinel outside one, where bringup never runs", () => {
    assert.equal(readSandboxState(checkout(), { cloud: () => false }), "off");
  });

  it("reads a sentinel even outside a cloud sandbox", () => {
    const root = checkout({ [DONE_SENTINEL]: "2026-12-06T23:00:00Z\n" });
    assert.equal(readSandboxState(root, { cloud: () => false }), "done");
  });

  it("reports the failure when both sentinels exist", () => {
    const root = checkout({
      [DONE_SENTINEL]: "2026-12-06T23:00:00Z\n",
      [FAILED_SENTINEL]:
        "2026-12-06T23:00:00Z — 'supabase start' failed (ratelimit)\n",
    });
    assert.equal(readSandboxState(root), "failed:ratelimit");
  });

  it("prints one value the heartbeat's record parser accepts", () => {
    const run = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const value = run.stdout.trim();
    assert.match(value, /^(done|none|off|failed(:[a-z][a-z-]*)?)$/);
    assert.match(` sandbox=${value}`, SANDBOX_PATTERN);
  });
});
