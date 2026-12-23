// The console machine's install script and the files it installs
// (scripts/gcp/console-machine.sh, scripts/gcp/console/): the rules that can
// be read off the files. The real run, on a clean Ubuntu 24.04 with systemd
// and Caddy, is the `console-machine` job in ci.yml
// (scripts/ci/console-machine-check.sh).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const SCRIPT = "scripts/gcp/console-machine.sh";
const run = (...args) => spawnSync("bash", [join(ROOT, SCRIPT), ...args], { encoding: "utf8" });
/** A unit file's settings, comments dropped. */
const settings = (path) =>
  read(path)
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && !line.startsWith("["));

describe("console-machine.sh's options", () => {
  it("refuses an unknown option, a missing value and a misshapen one before doing anything", () => {
    for (const args of [["--nope"], ["--host"], ["--host", "console frapp live"], ["--bucket", "Bad_Bucket!"], ["--test-agent-range", "everyone"]]) {
      const result = run(...args);
      assert.equal(result.status, 2, `${args.join(" ")}: ${result.stderr}`);
      assert.equal(result.stdout, "");
    }
  });

  it("pins Node to the major CI builds with, with a SHA-256 beside it", () => {
    const script = read(SCRIPT);
    const version = /^NODE_VERSION="(\d+)\.\d+\.\d+"$/m.exec(script);
    assert.ok(version, "NODE_VERSION is an exact version");
    const ciMajor = /node-version: (\d+)/.exec(read(".github/actions/node-setup/action.yml"))[1];
    assert.equal(version[1], ciMajor, "the machine runs the Node major the build targets");
    assert.match(script, /^NODE_SHA256="[0-9a-f]{64}"$/m);
    assert.match(script, /sha256sum --check --status/);
    const target = /target: "node(\d+)"/.exec(read("apps/console/scripts/build.mjs"))[1];
    assert.equal(target, version[1], "the build targets the Node the machine runs");
  });

  it("writes no secret and takes the test-only options only as options", () => {
    const script = read(SCRIPT);
    assert.doesNotMatch(script, /DATABASE_URL|SUPABASE_PUBLISHABLE_KEY|ANTHROPIC_API_KEY/);
    // The real machine gets its certificate from a certificate authority; only a test run signs its own.
    assert.match(script, /\[\[ -z "\$TEST_MODE" \]\] \|\| TLS='tls internal\\n\\tbind 127\.0\.0\.1'/);
  });
});

describe("the agent door", () => {
  const ranges = read("scripts/gcp/console/anthropic-outbound-ranges.txt");
  const listed = ranges.split("\n").filter((line) => line.trim() && !line.startsWith("#"));

  it("lists Anthropic's outbound ranges, with where and when they were read", () => {
    assert.ok(listed.length >= 1);
    for (const range of listed) {
      assert.match(range, /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/, range);
      const bits = Number(range.split("/")[1]);
      assert.ok(bits >= 16 && bits <= 32, `${range} is wider than anything Anthropic publishes`);
    }
    assert.match(ranges, /^# Source:\s+https:\/\/platform\.claude\.com\/docs\/en\/api\/ip-addresses/m);
    assert.match(ranges, /^# Read on:\s+\d{4}-\d{2}-\d{2}$/m);
  });

  it("is served to those ranges by the connection's own address, and closed to everyone else", () => {
    const caddyfile = read("scripts/gcp/console/Caddyfile.template");
    assert.match(caddyfile, /@agent path \/agent \/agent\/\*/);
    assert.match(caddyfile, /@anthropic remote_ip @@AGENT_RANGES@@/);
    // `client_ip` would believe a forwarded-for header once a proxy is trusted.
    assert.doesNotMatch(caddyfile.replace(/^\s*#.*$/gm, ""), /client_ip|X-Forwarded-For/i);
    assert.match(caddyfile, /handle \{\s+abort\s+\}/);
    for (const placeholder of ["@@HOST@@", "@@TLS@@", "@@AGENT_RANGES@@"]) {
      assert.equal(caddyfile.split(placeholder).length - 1 >= 1, true, placeholder);
      assert.ok(read(SCRIPT).includes(`s|${placeholder}|`), `${placeholder} is filled in by the script`);
    }
  });

  it("holds a request while the console restarts instead of answering 502, on every route to it", () => {
    const caddyfile = read("scripts/gcp/console/Caddyfile.template");
    assert.match(caddyfile, /\(console\) \{\s+reverse_proxy 127\.0\.0\.1:8080 \{\s+lb_try_duration 30s\s+lb_try_interval 250ms\s+request_buffers 2MiB\s+\}\s+\}/);
    const code = caddyfile.replace(/^\s*#.*$/gm, "");
    assert.equal(code.match(/reverse_proxy/g)?.length, 1, "every route goes through the one snippet");
    assert.equal(code.match(/import console/g)?.length, 2);
  });

  it("reaches the console only on this machine", () => {
    const caddyfile = read("scripts/gcp/console/Caddyfile.template");
    const upstreams = [...caddyfile.matchAll(/reverse_proxy (\S+)/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(upstreams)], ["127.0.0.1:8080"]);
    assert.ok(settings("scripts/gcp/console/console.service").includes("Environment=PORT=8080"));
    assert.match(read("apps/console/src/main.ts"), /server\.listen\(config\.port, "127\.0\.0\.1"/);
  });
});

describe("the service", () => {
  const unit = settings("scripts/gcp/console/console.service");

  it("runs as its own unprivileged user, hardened, and comes back when it stops", () => {
    for (const setting of [
      "User=console",
      "NoNewPrivileges=yes",
      "ProtectSystem=strict",
      "ProtectHome=yes",
      "PrivateTmp=yes",
      "CapabilityBoundingSet=",
      "Restart=always",
    ]) {
      assert.ok(unit.includes(setting), setting);
    }
  });

  it("is given no file of values: its secrets come from Secret Manager at boot", () => {
    assert.deepEqual(unit.filter((line) => /^(EnvironmentFile|LoadCredential|SetCredential)/.test(line)), []);
    assert.deepEqual(
      unit.filter((line) => line.startsWith("Environment=")),
      ["Environment=NODE_ENV=production", "Environment=PORT=8080", "Environment=CONSOLE_CLAUDE_CLI=/opt/console/claude-cli/claude"],
    );
  });

  it("may write only its own state directory, where the Claude CLI keeps each account's sign-in (#7467)", () => {
    assert.ok(unit.includes("StateDirectory=console"));
    assert.ok(unit.includes("StateDirectoryMode=0700"));
    assert.deepEqual(unit.filter((line) => line.startsWith("ReadWritePaths=")), []);
    const script = read("scripts/gcp/console-machine.sh");
    assert.match(script, /^CLAUDE_CLI_VERSION="\d+\.\d+\.\d+"$/m, "the CLI is pinned to one version");
    assert.match(script, /^CLAUDE_CLI_SHA256="[0-9a-f]{64}"$/m, "and to the hash of its download");
  });

  it("runs the release `current` points at, with the Node the script installs", () => {
    assert.ok(unit.includes("ExecStart=/opt/console/node/bin/node /opt/console/current/server.mjs"));
    const updater = settings("scripts/gcp/console/console-release.service");
    assert.ok(updater.includes("ExecStart=/opt/console/node/bin/node /opt/console/bin/console-release-run.mjs"));
    assert.ok(updater.includes("ReadWritePaths=/opt/console"));
    const script = read(SCRIPT);
    for (const file of ["console-release.mjs", "console-release-run.mjs"]) {
      assert.ok(script.includes(`"$FILES/${file}" "$ROOT/bin/${file}"`), file);
    }
    assert.ok(settings("scripts/gcp/console/console-release.timer").includes("OnUnitInactiveSec=60s"));
  });
});
