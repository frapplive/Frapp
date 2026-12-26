// The emulator proof's helpers (#8066): the release build's cleartext
// allowance reaches the loopback stack and nothing else, and the open-times
// verdict fails a run that hung, crashed or measured nothing.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLEARTEXT_HOSTS, networkSecurityConfig, patchManifest } from "../android-proof-cleartext.mjs";
import { firstOpenIn, idleCpu, idleOnIn, judge, opensIn, readRuns, threadTicks } from "../emulator-open-times.mjs";
import { logLines } from "../emulator-log-lines.mjs";
import { bundleHash, repack } from "../emulator-repack.mjs";
import { screenText } from "../emulator-screen-text.mjs";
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
    assert.deepEqual(finished({ missing: ["no message", "no photos"] }), ["run-1: no message", "run-1: no photos"]);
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

  it("shows the first open after a launch, and never judges it (#9195)", () => {
    const log = "JsConsole: FRAPP_FIRST_OPEN_MS general 10783\nJsConsole: FRAPP_OPEN_MS general 4070\n";
    assert.equal(firstOpenIn([log]), 10783);
    assert.deepEqual(opensIn([log]), [{ channel: "general", ms: 4070 }]);
    const verdict = judge([{ name: "run-1", exit: 0, opens: six(900), firstOpenMs: 10783 }], 5000, 6);
    assert.equal(verdict.ok, true);
    assert.match(verdict.summary, /\| run-1 \| 0 \| 10783 \|/);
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
    writeFileSync(join(dir, "run-2", "hierarchy.csv"), "1,0,accessibilityText=New message;,0\n");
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

describe("emulator-screen-text (#9010)", () => {
  // As Maestro 2.9.0 writes it: empty values left out, quotes doubled.
  const csv = [
    "element_num,depth,attributes,parent_num",
    '0,0,"enabled=true",',
    '1,1,"resource-id=com.android.systemui:id/status_bar; bounds=[0,0][1080,63]",0',
    '2,2,"text=12:59; accessibilityText=12:59 AM; bounds=[42,0][152,63]",1',
    '3,1,"resource-id=android:id/content; enabled=true",0',
    '4,2,"accessibilityText=Back to Channels; bounds=[0,63][132,195]; clickable=true",3',
    '5,2,"accessibilityText=Photo 1; bounds=[60,1500][228,1668]",3',
    '6,2,"accessibilityText=Photo 2, uploading; bounds=[250,1500][418,1668]",3',
    '7,2,"accessibilityText=Remove Photo 2; clickable=true",3',
    '8,2,"text=Say ""hi""; then a second\nline",3',
    '9,1,"resource-id=com.google.android.inputmethod.latin:id/keyboard_holder",0',
    '10,2,"accessibilityText=Q",9',
    '11,3,"text=1; enabled=true",10',
    '12,1,"resource-id=toast; bounds=[42,100][1038,240]",0',
    '13,2,"text=A photo didn\'t upload. Chat accepts common images — JPEG, PNG, GIF and WebP (no SVG).",12',
    "",
  ].join("\n");

  it("names each photo in the box with its state, and a toast to its last word", () => {
    const lines = screenText(csv);
    assert.ok(lines.includes("accessibilityText=Photo 1"));
    assert.ok(lines.includes("accessibilityText=Photo 2, uploading"));
    assert.equal(
      lines.at(-1),
      "text=A photo didn't upload. Chat accepts common images — JPEG, PNG, GIF and WebP (no SVG).",
    );
  });

  it("leaves out the keyboard and the status bar, whole", () => {
    assert.deepEqual(
      screenText(csv).filter((line) => /12:59|inputmethod|systemui|=Q$|text=1$/.test(line)),
      [],
    );
  });

  it("keeps an element on one line, whatever its text holds", () => {
    assert.ok(screenText(csv).includes('text=Say "hi"; then a second line'));
  });

  it("says so when Maestro read nothing, as when the app is gone", () => {
    const file = join(mkdtempSync(join(tmpdir(), "screen-text-")), "hierarchy.csv");
    writeFileSync(file, "");
    const script = join(dirname(fileURLToPath(import.meta.url)), "../emulator-screen-text.mjs");
    const run = spawnSync(process.execPath, [script, file], { encoding: "utf8" });
    assert.equal(run.status, 0);
    assert.equal(run.stdout, "Maestro read nothing of the app on screen.\n");
  });
});

describe("emulator-log-lines", () => {
  const log = [
    "--------- beginning of main",
    "12-24 06:48:53.392 W/ReactNativeJS(15061): Deprecated: prop 'getId'",
    "12-24 06:49:01.000 I/ReactNativeJS(15061): opened general",
    "12-24 06:49:02.000 E/MediaProvider( 1202): openFile failed: ENOENT",
    "12-24 06:49:02.100 E/BatteryStats(  544): not ours",
    "12-24 06:49:03.000 W/ReactNativeJS(16456): Deprecated: prop 'getId'",
    "12-24 06:49:04.000 E/AndroidRuntime(16456): FATAL EXCEPTION: main",
  ].join("\r\n");

  it("keeps the app's console, a crash and the pids it is given, a repeat once with its count", () => {
    assert.deepEqual(logLines(log, ["1202"]), [
      "12-24 06:49:02.000 E/MediaProvider: openFile failed: ENOENT",
      "12-24 06:49:03.000 W/ReactNativeJS: Deprecated: prop 'getId' (2 times)",
      "12-24 06:49:04.000 E/AndroidRuntime: FATAL EXCEPTION: main",
    ]);
  });

  const print = (text, ...args) => {
    const file = join(mkdtempSync(join(tmpdir(), "log-lines-")), "logcat.txt");
    writeFileSync(file, text);
    const script = join(dirname(fileURLToPath(import.meta.url)), "../emulator-log-lines.mjs");
    const run = spawnSync(process.execPath, [script, file, ...args], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout.trimEnd().split("\n");
  };

  it("starts after the lines it is told to skip, and says so when there is nothing", () => {
    assert.deepEqual(print(log, "6", "1202"), ["12-24 06:49:04.000 E/AndroidRuntime: FATAL EXCEPTION: main"]);
    assert.deepEqual(print(log, "7"), ["No warnings or errors."]);
  });

  it("keeps what a process said before it died, though its pid is gone by the time it is asked", () => {
    const died = [
      "12-24 06:48:50.000 I/ActivityManager(  544): Start proc 15061:live.frapp.mobile/u0a190 for next-top-activity {live.frapp.mobile/.MainActivity}",
      "12-24 06:48:50.100 I/ActivityManager(  544): Start proc 15099:com.google.android.providers.media.module/u0a77 for content provider {x}",
      "12-24 06:48:50.200 I/ActivityManager(  544): Start proc 15100:com.android.camera2/u0a80 for broadcast {y}",
      "12-24 06:49:01.000 W/PickerDataLayer(15099): sync cancelled",
      "12-24 06:49:01.100 W/CameraApp(15100): not ours",
      "12-24 06:49:02.000 F/libc    (15061): Fatal signal 11 (SIGSEGV)",
      "12-24 06:49:02.500 I/ActivityManager(  544): Start proc 16456:live.frapp.mobile/u0a190 for next-top-activity {live.frapp.mobile/.MainActivity}",
    ].join("\n");
    assert.deepEqual(print(died, "3", "16456"), [
      "12-24 06:49:01.000 W/PickerDataLayer: sync cancelled",
      "12-24 06:49:02.000 F/libc: Fatal signal 11 (SIGSEGV)",
      "12-24 06:49:02.500 I/ActivityManager: Start proc 16456:live.frapp.mobile/u0a190 for next-top-activity {live.frapp.mobile/.MainActivity}",
    ]);
    // The end of the run asks for the console and crashes alone.
    assert.deepEqual(print(died), ["No warnings or errors."]);
  });

  it("says who closed the app, which Android tells as information", () => {
    const killed = [
      "12-24 14:30:14.500 I/ActivityManager(  544): Start proc 15061:live.frapp.mobile/u0a190 for next-top-activity {live.frapp.mobile/.MainActivity}",
      "12-24 14:30:40.000 I/ActivityManager(  544): Force stopping com.google.android.webview appid=10115 user=-1: replaced",
      "12-24 14:30:40.100 I/ActivityManager(  544): Killing 15061:live.frapp.mobile/u0a190 (adj 0): stop com.google.android.webview due to replaced",
      "12-24 14:30:40.200 I/ActivityManager(  544): Killing 15100:com.android.camera2/u0a80 (adj 900): empty",
      "12-24 14:30:40.300 I/Launcher(  900): live.frapp.mobile removed",
    ].join("\n");
    assert.deepEqual(print(killed, "1"), [
      "12-24 14:30:40.000 I/ActivityManager: Force stopping com.google.android.webview appid=10115 user=-1: replaced",
      "12-24 14:30:40.100 I/ActivityManager: Killing 15061:live.frapp.mobile/u0a190 (adj 0): stop com.google.android.webview due to replaced",
    ]);
    assert.deepEqual(print(killed), ["No warnings or errors."]);
  });
});

// The script itself, with stand-ins for the phone, Maestro and what only a deploy has.
describe("a run in which Android closed the app over Google's own software", () => {
  const said = {
    google: "I/ActivityManager(  544): Killing 5565:live.frapp.mobile/u0a192 (adj 0): depends on provider com.google.android.gms/.fonts.provider.FontsProvider in dying proc com.google.android.gms.persistent (adj -10000)",
    webview: "I/ActivityManager(  544): Killing 5565:live.frapp.mobile/u0a190 (adj 0): stop com.google.android.webview due to replaced",
    crash: "E/AndroidRuntime( 5565): Process: live.frapp.mobile, PID: 5565",
    froze: "E/ActivityManager(  544): ANR in live.frapp.mobile (live.frapp.mobile/.MainActivity)",
    killed: "I/ActivityManager(  544): Killing 5565:live.frapp.mobile/u0a192 (adj 0): excessive cpu 9000 during 300000",
  };
  const standIns = {
    // At rest on Chat home, until the app is gone.
    adb: String.raw`case "$*" in
      *"content query"*) echo "walk-photo-1.jpg walk-photo-2.jpg" ;;
      *pidof*) [ -e "$PHONE/gone" ] || echo 5565 ;;
      *"/task"*) echo "7 7 (mqt_v_js) S 1 1 0 0 -1 0 0 0 0 0 0 0 0 0 20 0 40 0 1000 0 0" ;;
      *"dumpsys activity"*) echo "topResumedActivity=live.frapp.mobile/.MainActivity" ;;
    esac`,
    // Each try takes the next file of the plan, which is what the phone says as the app goes. It goes
    // while the flow walks, or in a file named .after once it is done.
    maestro: String.raw`case "$*" in
      *channel-hang*)
        rm -f "$PHONE/gone" "$PHONE"/*.now
        next="$(find "$PHONE" -name '*.try*' | sort | head -1)"
        case "$next" in
          "" | *.after) for n in 1 2 3 4 5 6; do echo "FRAPP_OPEN_MS general 900"; done ;;&
          *.after) mv "$next" "$PHONE/after.now" ;;
          *.try) cat "$next" >>"$RESULTS/logcat.txt"; rm "$next"; touch "$PHONE/gone"; exit 1 ;;
        esac ;;
      *settle-home*) if [ -s "$PHONE/after.now" ]; then cat "$PHONE/after.now" >>"$RESULTS/logcat.txt"; touch "$PHONE/gone"; fi ;;
      *hierarchy*) echo "1,0,accessibilityText=New message;,0" ;;
    esac`,
    sleep: "",
  };
  const ci = join(dirname(fileURLToPath(import.meta.url)), "..");

  /** Walks `repeats` times. Each of `plan` is what one try's log says, and "" is a try that goes well. */
  const walk = (repeats, plan, { after = "" } = {}) => {
    const dir = mkdtempSync(join(tmpdir(), "walk-"));
    const put = (path, text, mode) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text, { mode });
    };
    for (const [name, script] of Object.entries(standIns)) put(`bin/${name}`, `#!/usr/bin/env bash\n${script}\n`, 0o755);
    for (const name of ["mobile-emulator-proof.sh", "emulator-open-times.mjs", "emulator-log-lines.mjs", "emulator-screen-text.mjs", "lib/invoked-directly.mjs"]) {
      put(`repo/scripts/ci/${name}`, readFileSync(join(ci, name), "utf8"));
    }
    put("repo/scripts/ci/walk-photo.mjs", "");
    put("repo/scripts/ci/walk-arrived.mjs", 'import { writeFileSync } from "node:fs";\nwriteFileSync(process.argv[3], `{"missing":[]}`);');
    put("repo/scripts/demo/seed-demo.mjs", 'export const LOCAL_DEMO_EMAIL = "a@b.c", LOCAL_DEMO_PASSWORD = "p";');
    put("repo/apps/api/.env.local", "");
    plan.forEach((words, n) => put(`phone/${n}.try${words ? after : ".after"}`, words.split(" ").filter(Boolean).map((word) => `12-25 01:58:58.870 ${said[word]}\n`).join("")));
    const results = join(dir, "results");
    const run = spawnSync("bash", ["scripts/ci/mobile-emulator-proof.sh"], {
      cwd: join(dir, "repo"),
      encoding: "utf8",
      env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH}`, PHONE: join(dir, "phone"), APK: "walk.apk", RESULTS: results, REPEATS: String(repeats), GITHUB_STEP_SUMMARY: "" },
    });
    const kept = readdirSync(results).filter((name) => /^(run|closed)-\d+$/.test(name)).sort();
    for (const name of kept) assert.ok(existsSync(join(results, name, "exit")), `${name} says how it ended`);
    return [run.status === 0 ? "pass" : "fail", ...kept];
  };

  it("starts again once, and what the closed one left is kept", () => {
    assert.deepEqual(walk(1, []), ["pass", "run-1"]);
    assert.deepEqual(walk(1, ["google"]), ["pass", "closed-1", "run-1"]);
    assert.deepEqual(walk(1, ["webview"]), ["pass", "closed-1", "run-1"]);
    assert.deepEqual(walk(1, ["google", "google"]), ["fail", "closed-1", "run-1"]);
    assert.deepEqual(walk(1, ["google"], { after: ".after" }), ["pass", "closed-1", "run-1"]);
  });

  it("fails when the app went by itself, whatever Google's software did after or in the run before", () => {
    for (const plan of [["crash"], ["froze"], ["killed"], ["froze google"], ["crash google"]]) assert.deepEqual(walk(1, plan), ["fail", "run-1"], plan[0]);
    assert.deepEqual(walk(2, ["google", "crash"]), ["fail", "closed-1", "run-1", "run-2"]);
    assert.deepEqual(walk(2, ["google", "", "killed"]), ["fail", "closed-1", "run-1", "run-2"]);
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
