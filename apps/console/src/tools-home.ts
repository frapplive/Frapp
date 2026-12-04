/**
 * The tools that answer what Home shows (src/home.ts). They are made with
 * the registry's own `tool`, handed in, so this file and `tools.ts` do not
 * import each other's values.
 */
import { NotValid } from "./github-act.js";
import { githubUrl } from "./github.js";
import { personFor, waitingOn, WAITING_ALONE, WAITING_KINDS, WAITING_WORD } from "./home.js";
import type { rowOf as RowOf, tool as MakeTool, Tool } from "./tools.js";
import { hrefOf } from "./work.js";

export const homeTools = (tool: typeof MakeTool, rowOf: typeof RowOf): Tool[] => [
  tool({
    name: "waiting_on",
    title: "Read what waits on a person",
    description:
      "What is waiting on one person now, and nothing else: pull requests to merge (only the owner merges), agents of theirs that checked in as blocked or waiting for review, open incidents, issues done by hand, and issues in triage with no priority. An issue waits on whoever is assigned to it; with nobody assigned, on the owner. Each kind says how many wait in all and lists its first rows. Leave `who` out for the person this connection acts for.",
    writes: false,
    input: {
      who: { type: "string", description: "A GitHub login that can sign in to the console, or that person's name. The person this connection acts for when left out.", max: 80, optional: true },
      kind: { type: "string", description: `Read this one kind at length, up to ${WAITING_ALONE} rows.`, enum: WAITING_KINDS, optional: true },
    },
    async run(context, args) {
      const asked = args.who?.trim().toLowerCase();
      const named = asked ? context.people.find((one) => one.login.toLowerCase() === asked || one.name?.toLowerCase() === asked) : null;
      const found = asked ? named && { githubId: named.id, login: named.login } : context.caller;
      if (!found) throw new NotValid(`Nobody who can sign in to the console is called "${args.who}". They are: ${context.people.map((one) => one.login).join(", ")}.`);
      const person = personFor({ allowlist: context.people }, found);
      const waiting = await waitingOn(context.db, person, context.now, args.kind);
      const link = (number: number, isPull: boolean) => ({ url: githubUrl(number, isPull), console_url: `${context.publicUrl}${hrefOf({ number, isPull })}` });
      const rows = {
        merge: waiting.merge.rows.map((pull) => ({
          number: pull.number,
          title: pull.title,
          asked_by: pull.askedBy,
          closes: pull.closes,
          // Whether its checks passed is not in the console's copy yet.
          checks: null,
          changed: pull.changedAt.toISOString(),
          ...link(pull.number, true),
        })),
        agents: waiting.agents.rows.map((agent) => ({
          connection: agent.label,
          state: agent.state,
          working_on: agent.workingOn,
          title: agent.title,
          branch: agent.branch,
          session_link: agent.sessionLink,
          checked_in: agent.checkedInAt?.toISOString() ?? null,
        })),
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
  }),
];
