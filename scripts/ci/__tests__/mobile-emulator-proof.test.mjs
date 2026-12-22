// The emulator proof's helpers (#8066): the release build's cleartext
// allowance reaches the loopback stack and nothing else, and the open-times
// verdict fails a run that hung, crashed or measured nothing.
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { CLEARTEXT_HOSTS, networkSecurityConfig, patchManifest } from "../android-proof-cleartext.mjs";
import { idleCpu, idleOnIn, judge, opensIn, readRuns, threadTicks } from "../emulator-open-times.mjs";
import { bundleHash, repack } from "../emulator-repack.mjs";
import { missingSince, NO_MESSAGE, shortOf } from "../walk-arrived.mjs";
import { writeWalkPhoto } from "../walk-photo.mjs";
import { evaluate, stepRunScript, workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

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

  // A finished run, and what walk-arrived.mjs wrote beside it.
  const finished = (arrived) => {
    const dir = mkdtempSync(join(tmpdir(), "open-times-sent-"));
    mkdirSync(join(dir, "run-1"));
    writeFileSync(join(dir, "run-1", "exit"), "0\n");
    writeFileSync(join(dir, "run-1", "maestro.out"), `${six(900).map((o) => `FRAPP_OPEN_MS ${o.channel} ${o.ms}`).join("\n")}\nFRAPP_IDLE_ON home\n`);
    writeFileSync(join(dir, "run-1", "threads-before.txt"), `${stat(7, "mqt_v_js", 0, 0)}\n`);
    writeFileSync(join(dir, "run-1", "threads-after.txt"), `${stat(7, "mqt_v_js", 10, 0)}\n`);
    if (arrived) writeFileSync(join(dir, "run-1", "arrived.json"), JSON.stringify(arrived));
    return judge(readRuns(dir), 5000, 6, 30).problems;
  };

  // The row shows the moment Send is tapped, and "Not sent" only once the app gives up.
  it("fails a run whose message or photos the server doesn't have, though the screen showed it (#8687, #8707)", () => {
    assert.deepEqual(finished({ missing: [] }), []);
    assert.deepEqual(finished({ missing: [NO_MESSAGE, shortOf(0)] }), [`run-1: ${NO_MESSAGE}`, `run-1: ${shortOf(0)}`]);
    assert.deepEqual(finished(null), ["run-1: nothing recorded what the server got"]);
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

  // Two snapshots as the device prints them: `<tid> <stat>`, utime and stime
  // in proc(5)'s fields 14 and 15, a thread name with a space in it.
  const stat = (tid, name, utime, stime) =>
    `${tid} ${tid} (${name}) S 1 1 0 0 -1 4194624 100 0 0 0 ${utime} ${stime} 0 0 20 0 40 0 1000 0 0`;

  it("reads each thread's ticks after its name, spaces in the name included", () => {
    const threads = threadTicks([stat(101, "mqt_v_js", 50, 7), stat(102, "Binder:12 3", 4, 1), "garbage"].join("\n"));
    assert.deepEqual([...threads], [
      ["101", { name: "mqt_v_js", ticks: 57 }],
      ["102", { name: "Binder:12 3", ticks: 5 }],
    ]);
  });

  it("turns two snapshots 10 s apart into the JS thread's and the process's share of a core", () => {
    const before = [stat(101, "mqt_v_js", 100, 0), stat(102, "RenderThread", 10, 0), stat(103, "gone", 5, 0)].join("\n");
    // The JS thread ran 9.5 s of 10; a thread born between the snapshots is left out.
    const after = [stat(101, "mqt_v_js", 1000, 50), stat(102, "RenderThread", 30, 0), stat(104, "new", 500, 0)].join("\n");
    assert.deepEqual(idleCpu(before, after), { js: 95, total: 97 });
    assert.deepEqual(idleCpu(stat(1, "main", 0, 0), stat(1, "main", 20, 0)), { js: null, total: 2 });
    assert.deepEqual(idleCpu(null, after), { js: null, total: null });
  });

  it("reads where the idle sample was taken, unknown unless proven home", () => {
    assert.equal(idleOnIn(["x\nFRAPP_IDLE_ON home\n"]), "home");
    assert.equal(idleOnIn(["FRAPP_IDLE_ON channel\n"]), "unknown");
    assert.equal(idleOnIn(["FRAPP_OPEN_MS general 3000\n"]), "unknown");
  });

  it("judges the idle sample: busy on Chat home is a catch, an unknown one never passes", () => {
    const home = { reachedChatHome: true, openTimedOut: false };
    const runs = [
      { name: "run-1", exit: 0, opens: six(900), ...home, idleOn: "home", idleCpu: { js: 2, total: 4 } },
      { name: "run-2", exit: 0, opens: six(900), ...home, idleOn: "home", idleCpu: { js: 96, total: 140 } },
      // No JS thread found: the process's share is judged instead.
      { name: "run-3", exit: 0, opens: six(900), ...home, idleOn: "home", idleCpu: { js: null, total: 80 } },
      // Busy, but not proven on Chat home: no catch, and no pass either.
      { name: "run-4", exit: 0, opens: six(900), ...home, idleOn: "unknown", idleCpu: { js: 99, total: 99 } },
      { name: "run-5", exit: 0, opens: six(900), ...home, idleOn: "home", idleCpu: { js: null, total: null } },
    ];
    const verdict = judge(runs, 5000, 6, 30);
    assert.deepEqual(verdict.catches, ["run-2", "run-3"]);
    assert.deepEqual(verdict.problems, [
      "run-2: idle on Chat home at 96% of a core, over 30%",
      "run-3: idle on Chat home at 80% of a core, over 30%",
      "run-4: idle sample not proven on Chat home (unknown)",
      "run-5: idle sample on Chat home read no CPU",
    ]);
    assert.equal(judge(runs.slice(0, 1), 5000, 6, 30).ok, true);
    assert.throws(() => judge(runs, 5000, 6, 0), /must be positive numbers/);
  });

  it("labels a sample not proven on Chat home as unknown in the summary", () => {
    const run = { name: "run-1", exit: 0, opens: six(900), reachedChatHome: true, openTimedOut: false };
    const summary = (idleOn) => judge([{ ...run, idleOn, idleCpu: { js: 99, total: 99 } }], 5000, 6, 30).summary;
    assert.match(summary("unknown"), /\| unknown \(99% \/ 99%, not proven on Chat home\) \|/);
    assert.match(summary("home"), /\| 99% \/ 99% \|/);
  });

  it("judges against the CPU line the command line gives", () => {
    const dir = mkdtempSync(join(tmpdir(), "open-times-cli-"));
    mkdirSync(join(dir, "run-1"));
    writeFileSync(join(dir, "run-1", "exit"), "0\n");
    writeFileSync(
      join(dir, "run-1", "maestro.out"),
      six(900).map((o) => `FRAPP_OPEN_MS ${o.channel} ${o.ms}`).join("\n") + "\nFRAPP_IDLE_ON home\n",
    );
    // The JS thread at 40 % of a core over the 10 s sample.
    writeFileSync(join(dir, "run-1", "threads-before.txt"), `${stat(7, "mqt_v_js", 0, 0)}\n`);
    writeFileSync(join(dir, "run-1", "threads-after.txt"), `${stat(7, "mqt_v_js", 400, 0)}\n`);
    writeFileSync(join(dir, "run-1", "arrived.json"), '{"missing":[]}');
    const script = join(dirname(fileURLToPath(import.meta.url)), "..", "emulator-open-times.mjs");
    const run = (cpu) => spawnSync(process.execPath, [script, dir, "5000", "6", cpu], { encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } });
    assert.equal(run("50").status, 0);
    assert.equal(run("30").status, 1);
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
    // run-10's missing exit; no run proved an idle sample on Chat home, or says what the server got.
    assert.equal(judge(runs, 5000, 1).problems.length, 7);
    writeFileSync(join(dir, "run-1", "idle-on.log"), "FRAPP_IDLE_ON home\n");
    writeFileSync(join(dir, "run-1", "threads-before.txt"), `${stat(7, "mqt_js", 10, 0)}\n`);
    writeFileSync(join(dir, "run-1", "threads-after.txt"), `${stat(7, "mqt_js", 30, 0)}\n`);
    const again = readRuns(dir);
    assert.equal(again[0].idleOn, "home");
    assert.deepEqual(again[0].idleCpu, { js: 2, total: 2 });
  });
});

describe("what the server got (#8707)", () => {
  const stack = { url: "http://stack", key: "service" };
  const said = { content: "Emulator proof 1797957096000", chat_message_attachments: [] };
  const claims = [1, 2].map((n) => ({ bucket: "chat", storage_path: `chapters/a/chat/${n}.jpg` }));
  const sent = { content: "", chat_message_attachments: claims };
  let photo;
  before(async () => {
    const out = join(mkdtempSync(join(tmpdir(), "walk-photo-")), "walk.jpg");
    await writeWalkPhoto(out);
    // As the app sends it: re-encoded, its longest side brought down to 2560.
    photo = await sharp(out).resize({ width: 2560 }).jpeg({ quality: 80 }).toBuffer();
  });
  /** A stack holding `messages`, which hands out `file` for the first photo. */
  const holding = (messages, file) => async (url, { headers }) => {
    assert.equal(headers.authorization, "Bearer service");
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/rest/v1/chat_messages") {
      assert.equal(searchParams.get("created_at"), "gte.2026-12-22T16:00:00Z");
      return Response.json(messages);
    }
    if (pathname.endsWith("/2.jpg")) return new Response(photo);
    assert.equal(pathname, "/storage/v1/object/chat/chapters/a/chat/1.jpg");
    return file ? new Response(file) : new Response("", { status: 404 });
  };
  const missing = (messages, file) => missingSince("2026-12-22T16:00:00Z", stack, holding(messages, file));

  it("finds nothing missing when the message is there and both photos open", async () => {
    assert.deepEqual(await missing([said, sent], photo), []);
  });

  it("names the message or the photos that never came", async () => {
    assert.deepEqual(await missing([], null), [NO_MESSAGE, shortOf(0)]);
    assert.deepEqual(await missing([said, { content: "", chat_message_attachments: [claims[1]] }], null), [shortOf(1)]);
    assert.deepEqual(await missing([sent, { content: "a member's own words", chat_message_attachments: [] }], photo), [NO_MESSAGE]);
  });

  it("doesn't take a row for the file: a lost, cut or different one is missing", async () => {
    assert.match((await missing([said, sent], null)).join(), /couldn't read what the server got: \/storage\/v1\/object\/.* answered 404/);
    assert.match((await missing([said, sent], photo.subarray(0, photo.length / 2))).join(), /bytes that don't open as a picture/);
    const square = await sharp(photo).resize(500, 500).jpeg().toBuffer();
    assert.match((await missing([said, sent], square)).join(), /is 500 by 500, not the shape it was sent in/);
  });

  it("never passes a server it couldn't ask", async () => {
    const down = async () => {
      throw new Error("connection refused");
    };
    assert.deepEqual(await missingSince("2026-12-22T16:00:00Z", stack, down), ["couldn't read what the server got: connection refused"]);
  });
});

describe("when the walk runs, and what stops it (#8687)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const file = join(here, "../../../.github/workflows/mobile-emulator-proof.yml");
  const workflow = readFileSync(file, "utf8");
  const steps = workflowSteps(file);
  const step = (name) => {
    const found = steps.find((s) => s.name === name);
    assert.ok(found, `no step "${name}"`);
    return found;
  };
  const listed = (from, to) => {
    const block = workflow.slice(workflow.indexOf(from), workflow.indexOf(to, workflow.indexOf(from)));
    // Every list item, quoted or not, so an unquoted path cannot slip past.
    return [...block.matchAll(/^\s+- (.+)$/gm)].map((m) => m[1].trim().replace(/^"(.*)"$/, "$1"));
  };

  it("runs on a pull request only for the walk's own files, never for the phone app", () => {
    const paths = listed("  pull_request:\n", "  workflow_dispatch:");
    assert.ok(paths.includes(".github/workflows/mobile-emulator-proof.yml"));
    for (const path of paths) {
      assert.ok(!path.startsWith("apps/mobile/") || path === "apps/mobile/.maestro/proof/**", path);
      assert.doesNotMatch(path, /^!/, "nothing to leave out: no phone path is in");
    }
  });

  it("walks for a call, a dispatch and a pull request; a push to main only builds the base", () => {
    const [proof, ...rest] = workflowJobs(file);
    assert.equal(rest.length, 0);
    const env = workflow.match(/^ {6}WALK: (.*)$/m)[1];
    const walks = (sha, event_name) => evaluate(env, { inputs: { sha }, github: { event_name } });
    assert.deepEqual(
      [walks("", "push"), walks("", "pull_request"), walks("", "workflow_dispatch"), walks("abc", "workflow_dispatch"), walks("abc", "push")],
      [false, true, true, true, true],
    );
    assert.equal(proof.jobId, "proof");
    for (const name of ["Bring up the throwaway stack", "Put this tree's JS into the base APK", "Install Maestro", "Boot the emulator and run the flow"]) {
      assert.equal(step(name).if, "env.WALK == 'true'", name);
    }
  });

  it("walks the shipped commit once, and four times where the judge is under test", () => {
    assert.match(workflow, /^ {6}REF: \$\{\{ inputs\.sha \|\| inputs\.ref \}\}$/m);
    assert.match(workflow, /^ {6}REPEATS: \$\{\{ inputs\.repeats \|\| \(inputs\.sha && '1' \|\| '4'\) \}\}$/m);
    assert.match(workflow, /^ {6}EXPECT: \$\{\{ inputs\.expect \|\| 'pass' \}\}$/m);
  });

  // Workflow-level concurrency in a called workflow is evaluated in its caller's run.
  it("never cancels a deploy, a base build or another deploy's walk", () => {
    const [, group, cancel] = workflow.match(/^ {2}group: mobile-emulator-proof-(.*)\n {2}cancel-in-progress: (.*)$/m);
    assert.equal(group, "${{ inputs.sha && github.run_id || github.event_name == 'push' && 'seed' || github.event.pull_request.number || github.run_id }}");
    assert.equal(cancel, "${{ github.event_name == 'pull_request' }}");
  });

  it("drives the emulator its own step booted, by name", () => {
    const script = readFileSync(join(here, "../mobile-emulator-proof.sh"), "utf8");
    assert.match(script, /maestro\+=\(--device "\$ANDROID_SERIAL"\)/);
    assert.doesNotMatch(script, /^[^#]*\btimeout \d+ maestro\b/m);
  });

  it("holds no secret, and asks its caller for no more than reading the code", () => {
    assert.doesNotMatch(workflow, /secrets\s*[.[]|toJSON\(secrets\)|environment:|: write\b/);
    assert.match(workflow, /\npermissions:\n {2}contents: read\n\n/);
    assert.equal(workflowJobs(file)[0].keys.has("permissions"), false);
  });

  it("lets no step's failure pass but the two runs the verdict reads", () => {
    const forgiven = steps.filter((s) => /continue-on-error/.test(s.body)).map((s) => s.name);
    assert.deepEqual(forgiven, ["Boot the emulator and run the flow", "Boot a fresh emulator and run the flow once more"]);
  });

  it("tries once more only where one run was asked for and it failed", () => {
    const again = step("Boot a fresh emulator and run the flow once more");
    const tries = (REPEATS, EXPECT, outcome) => evaluate(again.if, { env: { REPEATS, EXPECT }, steps: { run: { outcome } } });
    assert.equal(tries("1", "pass", "failure"), true);
    for (const args of [["1", "pass", "success"], ["1", "pass", "skipped"], ["4", "pass", "failure"], ["1", "fail", "failure"]]) {
      assert.equal(tries(...args), false, args.join(" "));
    }
  });

  it("gives the second try the first one's machine, on an emulator of its own", () => {
    const input = (name) => step(name).body.slice(step(name).body.indexOf("        with:\n")).trimEnd();
    const second = input("Boot a fresh emulator and run the flow once more");
    assert.equal(second.replace("          avd-name: again\n          emulator-port: 5556\n", ""), input("Boot the emulator and run the flow").trimEnd());
    const uses = (name) => step(name).body.match(/uses: (\S+)/)[1];
    assert.equal(uses("Boot a fresh emulator and run the flow once more"), uses("Boot the emulator and run the flow"));
  });

  // The verdict step itself, run with the outcomes GitHub would hand it.
  const verdict = (env) => {
    const dir = mkdtempSync(join(tmpdir(), "walk-verdict-"));
    mkdirSync(join(dir, "results"));
    if (env.verdict) writeFileSync(join(dir, "results", "verdict.json"), JSON.stringify(env.verdict));
    const run = spawnSync("bash", ["-c", stepRunScript(step("Expect ${{ env.EXPECT }}"))], {
      encoding: "utf8",
      env: { ...process.env, EXPECT: "pass", AGAIN: "skipped", ...env, JOB_START: "0", RUNNER_TEMP: dir, RESULTS: join(dir, "results"), GITHUB_STEP_SUMMARY: join(dir, "summary.md") },
    });
    return { status: run.status, said: run.stdout, summary: readFileSync(join(dir, "summary.md"), "utf8") };
  };

  it("passes a walk that passed, and one that passed on its second try, saying so", () => {
    assert.equal(verdict({ OUTCOME: "success" }).status, 0);
    const second = verdict({ OUTCOME: "failure", AGAIN: "success" });
    assert.equal(second.status, 0);
    assert.match(second.said, /::warning title=The walk needed a second try::/);
    assert.match(second.summary, /First run: fail\. On a fresh emulator: pass\./);
  });

  it("fails a walk that failed twice, one that never ran, and one whose second try never finished", () => {
    for (const env of [
      { OUTCOME: "failure", AGAIN: "failure" },
      { OUTCOME: "failure" },
      { OUTCOME: "skipped" },
      { OUTCOME: "" },
      { OUTCOME: "cancelled" },
      { OUTCOME: "failure", AGAIN: "cancelled" },
    ]) assert.equal(verdict(env).status, 1, JSON.stringify(env));
  });

  it("counts an expected failure only as a catch", () => {
    assert.equal(verdict({ OUTCOME: "failure", EXPECT: "fail", verdict: { catches: ["run-1"] } }).status, 0);
    assert.equal(verdict({ OUTCOME: "failure", EXPECT: "fail", verdict: { catches: [] } }).status, 1);
    assert.equal(verdict({ OUTCOME: "success", EXPECT: "fail" }).status, 1);
  });

  it("judges even after a step before it failed, so the job says what stopped it", () => {
    assert.match(step("Expect ${{ env.EXPECT }}").if, /^always\(\) && env\.WALK == 'true'$/);
  });

  // The local actions install and build the trusted ref's tree, ahead of the move.
  it("installs and builds the moved tree's own packages before anything reads them", () => {
    const names = steps.map((s) => s.name);
    const [move, own, key] = ["Move to the ref and revert a commit in the workspace", "Install and build what that tree changes", "Name the base APK this tree needs"].map((name) => names.indexOf(name));
    assert.ok(move >= 0 && move + 1 === own && own + 1 === key);
    assert.equal(steps[own].if, steps[move].if);
    assert.match(stepRunScript(steps[own]), /git diff --quiet "\$GITHUB_SHA" -- package-lock\.json \|\| npm ci /);
    assert.match(stepRunScript(steps[own]), /npx turbo run build --filter='\.\/packages\/\*'/);
  });
});

describe("the base APK (#8636)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const workflow = readFileSync(join(here, "../../../.github/workflows/mobile-emulator-proof.yml"), "utf8");
  const steps = workflow.slice(workflow.indexOf("\n    steps:\n", workflow.indexOf("\n  proof:\n"))).split(/\n      - (?=name:)/);
  const step = (name) => {
    const at = steps.findIndex((s) => s.startsWith(`name: ${name}\n`));
    assert.notEqual(at, -1, `no step "${name}"`);
    return { at, text: steps[at] };
  };

  it("is built before the stack is up, so its own JS has no API to reach", () => {
    assert.ok(step("Build the base APK").at < step("Bring up the throwaway stack").at);
    assert.ok(step("Bring up the throwaway stack").at < step("Put this tree's JS into the base APK").at);
  });

  it("is keyed on the native inputs and on how it is built", () => {
    const key = step("Name the base APK this tree needs").text;
    assert.match(key, /node scripts\/staging-runtime\.mjs/);
    for (const file of ["scripts/ci/emulator-base-apk.sh", "scripts/ci/android-proof-cleartext.mjs"]) assert.ok(key.includes(file), file);
  });

  it("is the only thing the walk keeps in the repository's 10 GB of caches", () => {
    const uses = [...workflow.matchAll(/uses: (actions\/cache\S*)/g)].map((m) => m[1].split("@")[0]);
    assert.deepEqual(uses, ["actions/cache/restore", "actions/cache/save"]);
  });

  it("counts a module left out of autolinking as another base", () => {
    assert.match(step("Name the base APK this tree needs").text, /jq -c \.expo apps\/mobile\/package\.json/);
  });

  it("is seeded by every push to main that could change it", () => {
    const push = workflow.slice(workflow.indexOf("\n  push:\n"), workflow.indexOf("\npermissions:\n"));
    assert.match(push, /branches: \[main\]/);
    const paths = [...push.matchAll(/^ {6}- "([^"]+)"$/gm)].map((m) => m[1]);
    for (const path of [
      "apps/mobile/**",
      "package-lock.json",
      "scripts/ci/emulator-base-apk.sh",
      "scripts/ci/android-proof-cleartext.mjs",
      "scripts/eas-update.mjs",
      "scripts/staging-runtime.mjs",
    ]) assert.ok(paths.includes(path), path);
  });

  it("is kept after a build of the tree itself or a shipped commit, never of a dispatched ref or revert", () => {
    const keep = step("Keep the base APK").text;
    assert.equal(
      keep.match(/\n {8}if: (.*)\n/)[1],
      "(env.REF == '' || inputs.sha != '') && env.REVERT == '' && steps.base-key.outputs.key != '' && steps.base-cache.outputs.cache-hit != 'true' && steps.apk.outcome == 'success'",
    );
    const at = (name) => step(name).text.match(/\n {10}path: (.*)\n/)[1];
    assert.equal(at("Keep the base APK"), at("Restore the base APK"));
  });

  it("fails a seed that has no key, which would keep nothing and stay green", () => {
    const run = step("Name the base APK this tree needs").text;
    assert.match(run, /elif \[ "\$WALK" != true \]; then\n\s+echo "::error::[^\n]*\n\s+exit 1/);
  });

  it("is compiled a second time when the first build fails, and no more", () => {
    const run = step("Build the base APK").text;
    assert.equal(run.match(/bash scripts\/ci\/emulator-base-apk\.sh "\$BASE_APK"/g).length, 2);
    assert.match(run, /emulator-base-apk\.sh "\$BASE_APK" \|\| \{\n/);
  });

  it("bundles the JS a member runs, with none of what the base's bundle left cached", () => {
    const dir = mkdtempSync(join(tmpdir(), "repack-env-"));
    // A stand-in tool that reports how it was asked to bundle, and stops.
    writeFileSync(
      join(dir, "index.js"),
      'exports.repackAppAndroidAsync = async () => { throw new Error(`mode ${process.env.NODE_ENV} ${process.env.BABEL_ENV} in ${require("node:os").tmpdir()}`); };',
    );
    const base = apk(dir, "base", "old");
    const env = { ...process.env };
    delete env.NODE_ENV;
    delete env.BABEL_ENV;
    const run = spawnSync("node", [join(here, "../emulator-repack.mjs"), dir, base, join(dir, "out.apk")], { env, encoding: "utf8" });
    assert.match(run.stderr, /mode production production in \S+\/emulator-repack-\w+/);
  });

  // An APK is a zip; the fake tool writes one with the bundle it is given.
  const apk = (dir, name, js) => {
    mkdirSync(join(dir, name, "assets"), { recursive: true });
    writeFileSync(join(dir, name, "assets/index.android.bundle"), js);
    const out = join(dir, `${name}.apk`);
    assert.equal(spawnSync("zip", ["-qr", out, "assets"], { cwd: join(dir, name) }).status, 0);
    return out;
  };

  it("takes the new JS, and refuses an APK that still holds the base's", async () => {
    const dir = mkdtempSync(join(tmpdir(), "repack-"));
    const base = apk(dir, "base", "old");
    const asked = [];
    const run = (js) => repack({ base, out: join(dir, "out.apk"), projectRoot: dir, repackAndroid: async (options) => {
      asked.push(options);
      copyFileSync(apk(dir, `made-${asked.length}`, js), options.outputPath);
    } });
    assert.equal(await run("new"), bundleHash(join(dir, "out.apk")));
    assert.deepEqual(asked[0].exportEmbedOptions, {}, "without it the tool keeps the base's JS");
    await assert.rejects(run("old"), /still holds the base's JS/);
  });

  it("keeps the tool quiet, and on a failure prints the end of what its command said", async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "repack-fails-"));
    const base = apk(dir, "base", "old");
    const printed = [];
    t.mock.method(console, "error", (text) => printed.push(text));
    const failure = Object.assign(new Error("node exited with non-zero code: 1"), {
      stdout: `${"x".repeat(50_000)}Bundling failed`,
      stderr: "SyntaxError: app/index.tsx",
    });
    let asked;
    const run = repack({ base, out: join(dir, "out.apk"), projectRoot: dir, repackAndroid: async (options) => {
      asked = options;
      throw failure;
    } });
    await assert.rejects(run, failure);
    assert.ok(!asked.verbose, "verbose prints a dexdump of the whole app");
    assert.equal(printed.length, 2);
    assert.match(printed[0], /^x+Bundling failed$/);
    assert.ok(printed[0].length <= 20_000);
    assert.equal(printed[1], "SyntaxError: app/index.tsx");
  });

  it("refuses an APK with no JS in it", () => {
    const dir = mkdtempSync(join(tmpdir(), "repack-empty-"));
    writeFileSync(join(dir, "x"), "x");
    spawnSync("zip", ["-q", "x.apk", "x"], { cwd: dir });
    assert.throws(() => bundleHash(join(dir, "x.apk")));
  });
});
