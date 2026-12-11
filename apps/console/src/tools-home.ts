/**
 * The tool that answers what waits on a person (src/home.ts). It is written as what
 * the registry's `tool` takes, and `tools.ts` makes the tool from it, so this
 * file imports nothing from the registry.
 */
import type { ConsoleConfig } from "./config.js";
import type { Db } from "./db.js";
import { gapSentence } from "./gaps.js";
import { NotValid } from "./github-act.js";
import { githubUrl } from "./github.js";
import { stuckFixes } from "./stalls.js";
import { personFor, waitingOn, WAITING_ALONE, WAITING_KINDS, WAITING_WORD, type WaitingKind } from "./home.js";
import { promptCurrent, promptFields, promptWords } from "./starts.js";
import { errorOf } from "./tools-errors.js";
import { hrefOf, type IssueRow } from "./work.js";

/** What the tool needs of a call's context. */
interface HomeContext {
  db: Db;
  caller: { githubId: number; login: string };
  now: Date;
  publicUrl: string;
  people: ConsoleConfig["allowlist"];
}

/** `rowOf` is how the registry writes an issue for an agent, so an issue reads the same from every tool. */
export const waitingOnTool = (rowOf: (issue: IssueRow) => object) =>
  ({
    name: "waiting_on",
    title: "Read what waits on a person",
    description:
      "What is waiting on one person now, and nothing else, in every kind (Work's Needs you draws the merges, agents, gaps that stopped an agent and by-hand issues, and Health › Access the gaps agents went on without; accounts are on Health › Agents, incidents and new errors on Health, triage is a view of the Roadmap's All issues tab, stuck claims are on the Roadmap's Stuck list and their issue's page): pull requests to merge (only the owner merges), agents of theirs whose work waits on them (blocked, a plan waiting for a yes, or saying it is done with no pull request found), what their accounts' agents reported they could not reach (a connector, a permission, a host), their accounts that need them (no start address, the connection signed out, a start token Anthropic refused, not picking up starts, or an older saved prompt; each with the one place that puts it right), for the owner the errors Sentry opened today that no issue holds yet, open incidents, issues done by hand, and issues in triage with no priority. An issue waits on whoever is assigned to it; with nobody assigned and no agent account holding it, on the owner. Each kind says how many wait in all and lists its first rows. Leave `who` out for the person this connection acts for.",
    writes: false,
    input: {
      who: { type: "string", description: "A GitHub login that can sign in to the console, or that person's name. The person this connection acts for when left out.", max: 80, optional: true },
      // "prompt" is the name `accounts` had before #6879, and "stalled" the name `stuck` had before #7175: both still taken, so a call written then keeps working.
      kind: { type: "string", description: `Read this one kind at length, up to ${WAITING_ALONE} rows.`, enum: [...WAITING_KINDS, "prompt", "stalled"], optional: true },
    },
    async run(context: HomeContext, asked_: { who?: string; kind?: WaitingKind | "prompt" | "stalled" }) {
      const args = { ...asked_, kind: asked_.kind === "prompt" ? ("accounts" as const) : asked_.kind === "stalled" ? ("stuck" as const) : asked_.kind };
      const asked = args.who?.trim().toLowerCase();
      const named = asked ? context.people.find((one) => one.login.toLowerCase() === asked || one.name?.toLowerCase() === asked) : null;
      const found = asked ? named && { githubId: named.id, login: named.login } : context.caller;
      if (!found) throw new NotValid(`Nobody who can sign in to the console is called "${args.who}". They are: ${context.people.map((one) => one.login).join(", ")}.`);
      const person = personFor({ allowlist: context.people }, found);
      const waiting = await waitingOn(context.db, person, context.now, args.kind);
      const link = (number: number, isPull: boolean) => ({ url: githubUrl(number, isPull), console_url: `${context.publicUrl}${hrefOf({ number, isPull })}` });
      // Read only when a stuck claim is among the rows: the fix needs the whole Stuck list.
      const fixes = waiting.stuck.rows.length ? await stuckFixes(context.db, context.now) : new Map<number, never>();
      const rows = {
        merge: waiting.merge.rows.map((pull) => ({
          number: pull.number,
          title: pull.title,
          asked_by: pull.askedBy,
          closes: pull.closes,
          changed: pull.changedAt.toISOString(),
          ...link(pull.number, true),
        })),
        agents: waiting.agents.rows.map((agent) => ({
          connection: agent.label,
          state: agent.state,
          summary: agent.summary.words,
          working_on: agent.workingOn,
          title: agent.title,
          branch: agent.branch,
          session_link: agent.sessionLink,
          checked_in: agent.checkedInAt?.toISOString() ?? null,
        })),
        gaps: waiting.gaps.rows.map((gap) => ({
          account: gap.label,
          kind: gap.kind,
          what: gap.what,
          needed_for: gap.neededFor,
          issue: gap.issue,
          could_go_on: gap.couldGoOn,
          reports: gap.reports,
          last_reported: gap.lastAt.toISOString(),
          says: gapSentence(gap),
        })),
        stuck: waiting.stuck.rows.map((stall) => ({
          number: stall.number,
          title: stall.title,
          stuck_since: stall.stalledSince.toISOString(),
          ...(fixes.has(stall.number) ? { fix: fixes.get(stall.number) } : {}),
          last_activity: stall.lastActivityAt.toISOString(),
          last_by: stall.lastBy,
          branch: stall.branch,
          pull_request: stall.pull,
          ...link(stall.number, false),
        })),
        accounts: waiting.accounts.rows.map((account) => ({
          account: account.label,
          flag: account.flag.kind,
          says: account.flag.kind === "prompt" ? `${account.flag.words}: ${promptWords(promptCurrent(account))}` : account.flag.words,
          fix: { label: account.flag.fix.label, url: account.flag.fix.outside ? account.flag.fix.href : `${context.publicUrl}${account.flag.fix.href}` },
          // The prompt's versions only where the prompt is what is wrong: an account with no address runs no prompt at all.
          ...(account.flag.kind === "prompt" ? promptFields(account) : {}),
        })),
        errors: waiting.errors.rows.map((error) => errorOf(error, context.publicUrl)),
        incidents: waiting.incidents.rows.map((issue) => ({ ...rowOf(issue), ...link(issue.number, false) })),
        by_hand: waiting.by_hand.rows.map((issue) => ({ ...rowOf(issue), ...link(issue.number, false) })),
        triage: waiting.triage.rows.map((issue) => ({ ...rowOf(issue), ...link(issue.number, false) })),
      };
      return {
        who: person.login,
        merges: person.owner,
        copied_from_github: waiting.readAt?.toISOString() ?? null,
        total: waiting.total,
        waiting: WAITING_KINDS.filter((kind) => !args.kind || args.kind === kind).map((kind) => ({ kind, name: WAITING_WORD[kind], total: waiting[kind].total, rows: rows[kind] })),
      };
    },
  }) as const;
