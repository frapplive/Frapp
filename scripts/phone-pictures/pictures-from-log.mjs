#!/usr/bin/env node
/**
 * Writes the phone picture check's pictures out of its job log (#8381), for
 * a session that can read a job's log but not download its artifacts. The
 * check prints each picture it took as base64 between `BEGIN_PNG <name>` and
 * `END_PNG <name>`.
 *
 *   node scripts/phone-pictures/pictures-from-log.mjs <run id> [out dir]
 *
 * The run id is the number after /actions/runs/ in the check's link.
 *
 * Needs `gh` signed in to this repository. Approving: look at every picture
 * it wrote, then copy the ones you mean into apps/mobile/pictures/approved/.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const [runId, outDir = "phone-pictures-from-ci"] = process.argv.slice(2);
if (!/^\d+$/.test(runId ?? "")) {
  console.error("usage: pictures-from-log.mjs <run id> [out dir]");
  process.exit(2);
}
const repo = process.env.GITHUB_REPOSITORY ?? "frapplive/Frapp";
const gh = (route) => execFileSync("gh", ["api", route], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const jobs = JSON.parse(gh(`repos/${repo}/actions/runs/${runId}/jobs?per_page=100`)).jobs;
const job = jobs.find((j) => j.name === "phone-pictures") ?? jobs.find((j) => /phone-pictures|proof/.test(j.name));
if (!job) {
  console.error(`run ${runId} has no phone-pictures job`);
  process.exit(1);
}
const jobId = job.id;
const log = execFileSync("gh", ["api", `repos/${repo}/actions/jobs/${jobId}/logs`], {
  encoding: "utf8",
  maxBuffer: 256 * 1024 * 1024,
});

mkdirSync(outDir, { recursive: true });
let name = null;
let parts = [];
let written = 0;
for (const raw of log.split("\n")) {
  // Each log line starts with its timestamp and a space; where GitHub joined
  // two parts of the log, a byte order mark comes first.
  const line = raw.replace(/^\uFEFF/, "").replace(/^\S+Z /, "").trim();
  const begin = line.match(/^BEGIN_PNG ([\w.~-]+)$/);
  if (begin) {
    name = begin[1];
    parts = [];
    continue;
  }
  if (name && line === `END_PNG ${name}`) {
    const file = path.join(outDir, `${name}.png`);
    writeFileSync(file, Buffer.from(parts.join(""), "base64"));
    console.log(file);
    written += 1;
    name = null;
    continue;
  }
  if (name) parts.push(line);
}
if (!written) {
  console.error(`no pictures in job ${jobId}'s log`);
  process.exit(1);
}
