#!/usr/bin/env node
/**
 * Stitch Loop from a session: read its suggestions, start a task on Paul's go, message a running task.
 * The skill that says when and how: .claude/skills/stitch-loop/SKILL.md.
 *
 *   node scripts/stitch-loop.mjs loops
 *   node scripts/stitch-loop.mjs suggestions [--loop <id>] [--all] [--json]
 *   node scripts/stitch-loop.mjs show <insight-id>
 *   node scripts/stitch-loop.mjs tasks [--active] [--json]
 *   node scripts/stitch-loop.mjs start <solution-id> --title "<title>" --brief <file> --approved "<link to Paul's go>" [--dry-run]
 *   node scripts/stitch-loop.mjs message <task-id> --file <file> [--dry-run]
 *   node scripts/stitch-loop.mjs dismiss <insight-id> --reason "<why>" [--dry-run]
 *   node scripts/stitch-loop.mjs skills
 *   node scripts/stitch-loop.mjs sync-skill <skill-id> [--dry-run]
 *
 * The key. In a Claude Code cloud session it is a network secret on the environment: the proxy adds
 * `X-Goog-Api-Key` to every request to stitch.googleapis.com, so this script sends a placeholder and
 * never sees the key. Elsewhere, set STITCH_API_KEY. Either way the key is never printed.
 *
 * Stitch's names differ from its UI's: a suggestion is an insight, a solution is an assessment, a loop
 * is a goal, and pressing Start creates a task. API: https://stitch.googleapis.com/v2alpha, the endpoint
 * list Google's own CLI ships (`npx @google/stitch api --schema`).
 */

import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

export const BASE = "https://stitch.googleapis.com/v2alpha";
export const REPO = "frapplive/Frapp";
const PLACEHOLDER = "supplied-by-the-session-proxy";

/** The options each command takes. Any other is refused, so a mistyped `--dry-run` never sends a write. */
export const OPTIONS = {
  loops: [],
  suggestions: ["loop", "all", "json"],
  show: [],
  tasks: ["active", "json"],
  start: ["title", "brief", "approved", "dry-run"],
  message: ["file", "dry-run"],
  dismiss: ["reason", "dry-run"],
  skills: [],
  "sync-skill": ["dry-run"],
};

/** `--name value`, `--name=value` and `--flag` options after the positional arguments. */
export function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    if (eq > 2) {
      options[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const name = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) options[name] = true;
    else {
      options[name] = next;
      i++;
    }
  }
  return { positional, options };
}

/** Throws on a command this script lacks, or an option it doesn't take; `--dry-run` must be bare. */
export function checkOptions(command, options) {
  const allowed = OPTIONS[command];
  if (!allowed) throw new Error(`Unknown command ${command}. Run with --help.`);
  for (const name of Object.keys(options))
    if (name !== "help" && !allowed.includes(name)) throw new Error(`${command} takes no --${name}${allowed.length ? ` (it takes ${allowed.map((a) => `--${a}`).join(", ")})` : ""}.`);
  if ("dry-run" in options && options["dry-run"] !== true) throw new Error("--dry-run takes no value.");
}

/** The last segment of a resource name (`workspaces/w/insights/abc` → `abc`); a bare id stays as it is. */
export const idOf = (name) => String(name ?? "").split("/").pop();

/** A resource name under the workspace from a bare id or a full name. */
export function nameIn(workspace, kind, id) {
  return String(id).startsWith("workspaces/") ? id : `${workspace}/${kind}/${id}`;
}

/**
 * Open suggestions with their loop and solutions, P1 first. `insights`, `solutions` and `loops` are the
 * API's own objects; a suggestion that is RESOLVED or DISMISSED is left out unless `all`.
 */
export function suggestionRows({ insights, solutions, loops }, { loop, all = false } = {}) {
  const loopTitle = new Map(loops.map((g) => [g.name, g.title || g.objective || idOf(g.name)]));
  const solutionsOf = new Map();
  for (const s of solutions)
    for (const insight of s.insights ?? []) {
      const list = solutionsOf.get(insight) ?? [];
      list.push(s);
      solutionsOf.set(insight, list);
    }
  return insights
    .filter((i) => all || i.state === "ACTIVE")
    .filter((i) => !loop || (i.goals ?? []).some((g) => idOf(g) === loop))
    .map((i) => ({
      id: idOf(i.name),
      priority: i.priority?.value ?? "P?",
      state: i.state,
      title: i.title ?? "",
      loop: (i.goals ?? []).map((g) => loopTitle.get(g) ?? idOf(g)).join(", "),
      solutions: (solutionsOf.get(i.name) ?? [])
        .sort((a, b) => (a.solutionSetInfo?.recommendedRank ?? 99) - (b.solutionSetInfo?.recommendedRank ?? 99))
        .map((s) => ({ id: idOf(s.name), title: s.title ?? "", rank: s.solutionSetInfo?.recommendedRank ?? null, started: s.taskCreated === true })),
      updated: i.updateTime ?? "",
    }))
    .sort((a, b) => a.priority.localeCompare(b.priority) || b.updated.localeCompare(a.updated));
}

/**
 * The body that starts Stitch's work on a solution: what the Start button sends, with the brief as the
 * task's description (the briefs Paul pasted into Stitch's Start box arrive the same way). Refuses
 * without a link to Paul's go, a title or a brief.
 */
export function startBody(solutionId, { title, brief, approved, insights = [], goals = [] }) {
  if (typeof approved !== "string" || !/^https:\/\/\S+$/.test(approved))
    throw new Error("Pass --approved with a link (https://…) to Paul's go on this suggestion: a task starts only on his word.");
  if (!title || title === true) throw new Error("Pass --title: a short title for the task.");
  if (!brief || !brief.trim()) throw new Error("Pass --brief: a file holding the corrected brief.");
  if (!idOf(solutionId)) throw new Error("start needs a solution id.");
  // Bare ids, never resource names: a task's `assessment`, `insights` and `goals` hold ids, and Stitch answers
  // 400 "invalid argument" to `workspaces/<ws>/assessments/<id>` here, though Google's CLI 0.14.2 still builds
  // that (seen on the first two real starts, 2026-12-19).
  const body = { title, description: brief.trim(), assessment: idOf(solutionId) };
  // Tasks started from Stitch's own Start carry the suggestions and loops too (all 31 read on 2026-12-19).
  if (insights.length) body.insights = insights.map(idOf);
  if (goals.length) body.goals = [...new Set(goals.map(idOf))];
  return body;
}

/** Stitch workspace skills kept in this repository: docs/ci-cd/stitch-skill-<id>.md. */
export const SKILL_FILE = (id) => `docs/ci-cd/stitch-skill-${id}.md`;

/** A skill file's text as Stitch holds it: without the repository's own `<!-- … -->` note lines. */
export function skillContent(fileText) {
  return fileText
    .split("\n")
    .filter((line) => !/^<!--.*-->\s*$/.test(line))
    .join("\n")
    .trim();
}

/** The skill ids this repository keeps, from `git ls-tree` of origin/main. */
function repoSkillIds() {
  const names = execFileSync("git", ["ls-tree", "--full-tree", "--name-only", "origin/main", "docs/ci-cd/"], { encoding: "utf8" }).split("\n");
  return names.map((n) => /^docs\/ci-cd\/stitch-skill-(.+)\.md$/.exec(n)?.[1]).filter(Boolean);
}

/** A skill's text on origin/main, never the working tree: only what has merged reaches Stitch. */
function mainSkillContent(id) {
  execFileSync("git", ["fetch", "-q", "origin", "main"]);
  return skillContent(execFileSync("git", ["show", `origin/main:${SKILL_FILE(id)}`], { encoding: "utf8" }));
}

/** An insight's description is plain text or `{ segments: [{ text, referenceIds }] }`. */
export function descriptionText(description) {
  if (!description) return "";
  if (typeof description === "string") return description;
  return (description.segments ?? []).map((s) => s.text ?? "").join("");
}

/** A task still working: not finished (Google's CLI counts COMPLETED and FAILED as finished), cancelled or archived. */
export const isRunning = (task) => !["COMPLETED", "FAILED", "CANCELED", "CANCELLED"].includes(task.state) && !task.archived;

/** Stitch's pull request branches end in the task's id (`stitch/<slug>-<task-id>`). */
export function taskIdOfBranch(branch) {
  const m = /^stitch\/.*-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(branch ?? "");
  return m ? m[1] : null;
}

async function call(method, path, body) {
  const res = await fetch(path.startsWith("https://") ? path : `${BASE}/${path}`, {
    method,
    headers: { "X-Goog-Api-Key": process.env.STITCH_API_KEY || PLACEHOLDER, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    let message = text.replace(/\s+/g, " ").slice(0, 200);
    try {
      message = JSON.parse(text).error?.message ?? message;
    } catch {
      // An HTML or plain-text error: a route Stitch doesn't serve, or the proxy refusing the request.
    }
    const hint =
      res.status === 401 || res.status === 403 || res.status === 407
        ? " The key is missing or refused: see docs/internal/environment/AGENT_CREDENTIALS.md (Stitch Loop's key)."
        : "";
    throw new Error(`Stitch ${method} ${path}: ${res.status} ${message}${hint}`);
  }
  return text ? JSON.parse(text) : {};
}

async function listAll(path, key) {
  const out = [];
  let token = "";
  do {
    const sep = path.includes("?") ? "&" : "?";
    const page = await call("GET", `${path}${sep}pageSize=100${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
    out.push(...(page[key] ?? []));
    token = page.nextPageToken ?? "";
  } while (token);
  return out;
}

/** The workspace bound to this repository, or STITCH_WORKSPACE. */
async function workspace() {
  const pinned = process.env.STITCH_WORKSPACE;
  if (pinned) return pinned.startsWith("workspaces/") ? pinned : `workspaces/${pinned}`;
  const all = await listAll("workspaces", "workspaces");
  const ours = all.filter((w) => (w.repositories ?? []).some((r) => (r.url ?? r) === REPO));
  if (ours.length !== 1) throw new Error(`Expected one Stitch workspace for ${REPO}, found ${ours.length}. Set STITCH_WORKSPACE.`);
  return ours[0].name;
}

const print = (value) => process.stdout.write(`${typeof value === "string" ? value : JSON.stringify(value, null, 2)}\n`);
const oneLine = (s, n = 140) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

async function main(argv) {
  const { positional, options } = parseArgs(argv);
  const [command, id] = positional;
  if (!command || options.help) return print(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]);
  checkOptions(command, options);
  const dry = options["dry-run"] === true;
  const ws = await workspace();

  switch (command) {
    case "loops": {
      const loops = await listAll(`${ws}/goals`, "goals");
      return print(loops.map((g) => `${idOf(g.name)}  ${g.autonomyLevel}  ${g.title ?? ""}\n    ${oneLine(g.objective, 200)}`).join("\n"));
    }
    case "suggestions": {
      const [insights, solutions, loops] = await Promise.all([
        listAll(`${ws}/insights`, "insights"),
        listAll(`${ws}/assessments`, "assessments"),
        listAll(`${ws}/goals`, "goals"),
      ]);
      const rows = suggestionRows({ insights, solutions, loops }, { loop: options.loop, all: Boolean(options.all) });
      if (options.json) return print(rows);
      return print(
        `${rows.length} suggestions\n` +
          rows.map((r) => `${r.priority}  ${r.id}  ${r.title}\n    loop: ${oneLine(r.loop, 80)} · solutions: ${r.solutions.map((s) => `${s.id}${s.started ? " (started)" : ""}`).join(", ") || "none yet"}`).join("\n"),
      );
    }
    case "show": {
      if (!id) throw new Error("show needs an insight id.");
      const insight = await call("GET", nameIn(ws, "insights", id));
      const solutions = (await listAll(`${ws}/assessments`, "assessments")).filter((s) => (s.insights ?? []).includes(insight.name));
      const lines = [
        `# ${insight.title}`,
        `${insight.priority?.value ?? ""} · ${insight.state} · updated ${insight.updateTime}`,
        insight.priority?.justification ? `Why: ${insight.priority.justification}` : "",
        "",
        descriptionText(insight.description),
      ];
      for (const s of solutions)
        lines.push("", `## Solution ${idOf(s.name)}${s.solutionSetInfo?.recommendedRank ? ` (rank ${s.solutionSetInfo.recommendedRank})` : ""}: ${s.title}`, s.spec?.summary ?? "", "", s.spec?.specMarkdown ?? "");
      return print(lines.join("\n"));
    }
    case "tasks": {
      const tasks = (await listAll(`${ws}/tasks`, "tasks")).filter((t) => !options.active || isRunning(t));
      if (options.json) return print(tasks);
      return print(tasks.map((t) => `${t.state}  ${idOf(t.name)}  ${oneLine(t.title, 90)}\n    solution: ${idOf(t.assessment) || "none"} · started ${t.createTime}`).join("\n"));
    }
    case "start": {
      if (!id) throw new Error("start needs a solution id.");
      const brief = typeof options.brief === "string" ? readFileSync(options.brief, "utf8") : "";
      startBody(id, { title: options.title, brief, approved: options.approved }); // refuse before any call
      const solution = await call("GET", nameIn(ws, "assessments", id));
      // A task can't be un-started, so a second one for the same solution (a retry, another thread) is refused.
      if (solution.taskCreated) throw new Error(`Solution ${idOf(solution.name)} already has a task: see \`tasks\`. Starting it again is Paul's call, in Stitch.`);
      const insights = solution.insights ?? [];
      const goals = (await Promise.all(insights.map((name) => call("GET", name)))).flatMap((i) => i.goals ?? []);
      const body = startBody(solution.name, { title: options.title, brief, approved: options.approved, insights, goals });
      if (dry) return print({ dryRun: true, method: "POST", path: `${ws}/tasks`, body });
      const task = await call("POST", `${ws}/tasks`, body);
      return print({ started: idOf(task.name), state: task.state, title: task.title, approved: options.approved });
    }
    case "message": {
      if (!id || typeof options.file !== "string") throw new Error("message needs a task id and --file.");
      const body = { userMessaged: { userMessage: readFileSync(options.file, "utf8").trim() } };
      if (dry) return print({ dryRun: true, method: "POST", path: `${nameIn(ws, "tasks", id)}/activities`, body });
      await call("POST", `${nameIn(ws, "tasks", id)}/activities`, body);
      return print(`Sent to task ${idOf(id)}.`);
    }
    case "dismiss": {
      if (!id || typeof options.reason !== "string") throw new Error("dismiss needs an insight id and --reason.");
      const path = `${nameIn(ws, "insights", id)}:dismiss`;
      if (dry) return print({ dryRun: true, method: "POST", path, body: { dismissReason: options.reason } });
      await call("POST", path, { dismissReason: options.reason });
      return print(`Dismissed ${idOf(id)}. Undo: POST ${nameIn(ws, "insights", id)}:undismiss`);
    }
    case "skills": {
      execFileSync("git", ["fetch", "-q", "origin", "main"]);
      const live = new Map((await listAll(`${ws}/skills`, "skills")).map((k) => [idOf(k.name), k]));
      const rows = repoSkillIds().map((sid) => {
        const stitch = live.get(sid);
        const state = !stitch ? "missing in Stitch" : (stitch.content ?? "").trim() === mainSkillContent(sid) ? "in sync" : "differs: run sync-skill";
        return `${sid}  ${state}`;
      });
      const custom = [...live.values()].filter((k) => k.isSystemDefault !== true && !repoSkillIds().includes(idOf(k.name)));
      for (const k of custom) rows.push(`${idOf(k.name)}  in Stitch only, not kept in this repository`);
      return print(rows.join("\n"));
    }
    case "sync-skill": {
      if (!id) throw new Error("sync-skill needs a skill id (the <id> of docs/ci-cd/stitch-skill-<id>.md).");
      const content = mainSkillContent(id);
      const path = `${nameIn(ws, "skills", id)}?updateMask=content`;
      if (dry) return print(`PATCH ${path} (dry run, nothing sent), with this content from origin/main:\n\n${content}`);
      await call("PATCH", path, { content });
      return print(`Stitch's skill ${id} now holds ${SKILL_FILE(id)} as it is on main.`);
    }
    default:
      throw new Error(`Unknown command ${command}. Run with --help.`);
  }
}

if (isInvokedDirectly(import.meta.url)) {
  // Node's fetch ignores HTTPS_PROXY unless told; a cloud session reaches Stitch (and its key) only through it.
  if (process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
    const child = spawnSync(process.execPath, ["--disable-warning=UNDICI-EHPA", ...process.argv.slice(1)], { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } });
    process.exit(child.status ?? 1);
  }
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });
}
