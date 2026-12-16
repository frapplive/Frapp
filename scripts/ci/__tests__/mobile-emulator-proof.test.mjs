// The emulator proof's helpers (#8066): the release build's cleartext
// allowance reaches the loopback stack and nothing else, and the open-times
// verdict fails a run that hung, crashed or measured nothing.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLEARTEXT_HOSTS, networkSecurityConfig, patchManifest } from "../android-proof-cleartext.mjs";
import { idleCpuIn, judge, opensIn, readRuns } from "../emulator-open-times.mjs";

const MANIFEST = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:name=".MainApplication" android:label="@string/app_name">
    <activity android:name=".MainActivity"/>
  </application>
</manifest>`;

describe("android-proof-cleartext", () => {
  it("allows cleartext to the loopback names only, denying it by default", () => {
    const xml = networkSecurityConfig();
    assert.match(xml, /<base-config cleartextTrafficPermitted="false"/);
    for (const host of CLEARTEXT_HOSTS) assert.match(xml, new RegExp(`>${host.replace(/\./g, "\\.")}<`));
    assert.deepEqual(CLEARTEXT_HOSTS, ["localhost", "127.0.0.1", "10.0.2.2"]);
  });

  it("points <application> at the config and leaves the rest alone", () => {
    const out = patchManifest(MANIFEST);
    assert.match(out, /<application android:networkSecurityConfig="@xml\/proof_network_security_config" android:name="\.MainApplication"/);
    assert.equal(out.replace(' android:networkSecurityConfig="@xml/proof_network_security_config"', ""), MANIFEST);
  });

  it("refuses a manifest that already sets its own network policy", () => {
    assert.throws(() => patchManifest(patchManifest(MANIFEST)), /already names a networkSecurityConfig/);
    assert.throws(
      () => patchManifest(MANIFEST.replace("<application ", '<application android:usesCleartextTraffic="true" ')),
      /already allows cleartext everywhere/,
    );
  });
});

describe("emulator-open-times", () => {
  const six = (ms) => ["general", "philanthropy", "intramurals", "general", "philanthropy", "intramurals"].map((channel) => ({ channel, ms }));

  it("passes when every run exited 0 and every open came in under the line", () => {
    const verdict = judge([{ name: "run-1", exit: 0, opens: six(900) }], 5000, 6);
    assert.equal(verdict.ok, true);
    assert.equal(verdict.stats.median, 900);
  });

  it("fails an open over the line, a run that crashed, and a run that measured nothing", () => {
    const runs = [
      { name: "run-1", exit: 0, opens: [...six(900).slice(0, 5), { channel: "intramurals", ms: 12_000 }] },
      { name: "run-2", exit: 1, opens: six(800) },
      { name: "run-3", exit: 0, opens: [] },
    ];
    const verdict = judge(runs, 5000, 6);
    assert.equal(verdict.ok, false);
    assert.equal(verdict.problems.length, 3);
    assert.match(verdict.problems[0], /run-1: open 6 \(intramurals\) took 12000 ms/);
    assert.match(verdict.problems[1], /run-2: Maestro exited 1/);
    assert.match(verdict.problems[2], /run-3: logged 0 of 6 opens/);
  });

  it("counts a catch only from a run that reached Chat home and then lost an open", () => {
    const home = { reachedChatHome: true, openTimedOut: false };
    const runs = [
      { name: "run-1", exit: 0, opens: six(900), ...home },
      // Failed at sign-in: no Chat home, so no catch.
      { name: "run-2", exit: 1, opens: [], reachedChatHome: false, openTimedOut: false },
      // Reached Chat home, then failed somewhere other than an open (the send).
      { name: "run-3", exit: 1, opens: six(900), ...home },
      // An open over the line.
      { name: "run-4", exit: 0, opens: [...six(900).slice(0, 5), { channel: "general", ms: 9000 }], ...home },
      // The wait for a channel's messages ran out, on the channel's own screen.
      { name: "run-5", exit: 1, opens: six(900).slice(0, 2), reachedChatHome: true, openTimedOut: true, leftOnChatHome: false },
      // The same wait ran out with Chat home still up: the tap never opened it.
      { name: "run-6", exit: 1, opens: six(900).slice(0, 1), reachedChatHome: true, openTimedOut: true, leftOnChatHome: true },
    ];
    assert.deepEqual(judge(runs, 5000, 6).catches, ["run-4", "run-5"]);
    assert.deepEqual(judge(runs.slice(0, 3), 5000, 6).catches, []);
  });

  it("refuses a line or count that is not a positive number", () => {
    for (const [limit, per] of [[Number("5s"), 6], [0, 6], [5000, Number("six")], [5000, 0]]) {
      assert.throws(() => judge([], limit, per), /must be positive numbers/);
    }
  });

  it("fails when no run was recorded at all", () => {
    assert.equal(judge([], 5000, 6).ok, false);
  });

  it("counts the console line, not Maestro's echoes of it in command metadata", () => {
    const log = [
      "12:00:01 [INFO] JsConsole: FRAPP_OPEN_MS general 3158",
      "Run ${console.log('FRAPP_OPEN_MS ' + CHANNEL)}... COMPLETED",
      "CommandMetadata(logMessages=[FRAPP_OPEN_MS general 3158], insight=Insight(message=, level=NONE))",
      "12:00:09 [INFO] JsConsole: FRAPP_OPEN_MS philanthropy 3408",
    ].join("\n");
    assert.deepEqual(opensIn([log]), [
      { channel: "general", ms: 3158 },
      { channel: "philanthropy", ms: 3408 },
    ]);
  });

  it("reads the idle CPU line, and null when a run has none", () => {
    assert.equal(idleCpuIn(["x\nFRAPP_IDLE_CPU 97\n"]), 97);
    assert.equal(idleCpuIn(["FRAPP_OPEN_MS general 3000\n"]), null);
  });

  it("reads one run's opens once when Maestro logged them in two files", () => {
    const text = "x FRAPP_OPEN_MS general 812\ny FRAPP_OPEN_MS philanthropy 1022\n";
    assert.deepEqual(opensIn([text, text, "FRAPP_OPEN_MS general 812"]), [
      { channel: "general", ms: 812 },
      { channel: "philanthropy", ms: 1022 },
    ]);
  });

  it("reads runs from their folders in order, with a missing exit as a failure", () => {
    const dir = mkdtempSync(join(tmpdir(), "open-times-"));
    for (const [n, exit] of [[2, "0"], [10, null], [1, "0"]]) {
      mkdirSync(join(dir, `run-${n}`, "debug"), { recursive: true });
      if (exit !== null) writeFileSync(join(dir, `run-${n}`, "exit"), `${exit}\n`);
      writeFileSync(join(dir, `run-${n}`, "debug", "maestro.log"), `FRAPP_OPEN_MS general ${n * 100}\n`);
    }
    mkdirSync(join(dir, "run-10", "screens", "flow"), { recursive: true });
    writeFileSync(join(dir, "run-10", "screens", "flow", "proof-02-chat-home.png"), "");
    writeFileSync(join(dir, "run-10", "maestro.out"), 'Assertion is false: ".*Undefeated season on the line.*" is visible\n');
    writeFileSync(join(dir, "run-2", "hierarchy.csv"), "1,0,accessibilityText=Filter channels;,0\n");
    const runs = readRuns(dir);
    assert.deepEqual(runs.map((r) => r.name), ["run-1", "run-2", "run-10"]);
    assert.ok(Number.isNaN(runs[2].exit));
    assert.deepEqual([runs[0].reachedChatHome, runs[2].reachedChatHome], [false, true]);
    assert.deepEqual([runs[0].openTimedOut, runs[2].openTimedOut], [false, true]);
    assert.deepEqual(runs.map((r) => r.leftOnChatHome), [false, true, false]);
    assert.equal(judge(runs, 5000, 1).problems.length, 1);
  });
});
