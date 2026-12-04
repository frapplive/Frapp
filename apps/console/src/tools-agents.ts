/**
 * The tools for starting agents (src/starts.ts): which Claude accounts can
 * be started and what each is doing, starting an agent on an issue, posting
 * a plan, and what has been started.
 *
 * A session that a person speaks to (the hub) uses these to hand work to the
 * other accounts. An agent that was started uses `post_plan`, and stops.
 */

import type { Acts } from "./github-act.js";
import { NotValid } from "./github-act.js";
import { NotStarted, notStartable, START_KINDS, STARTS_AN_HOUR, type Account, type StartRow, type Starts } from "./starts.js";
import type { Tool, ToolContext, ToolMaker } from "./tools.js";
import type { Item } from "./work.js";

/** What this family borrows from the tracker's tools, handed over so neither file imports the other's values. */
interface Kit {
  tool: ToolMaker;
  /** The issue a call is about, from the console's copy of GitHub. */
  target(context: ToolContext, number: number): Promise<Item>;
  /** The acts, once it is known a change can be made. */
  writer(context: ToolContext): Promise<Acts>;
}

const PLAN_MOST = 20_000;
/** The first line of a plan's comment, so a person and the next agent can tell it from talk. */
const PLAN_HEADING = "## Plan";

const starts = (context: ToolContext): Starts => {
  if (!context.starts) throw new NotStarted("Starting agents is not set up on this console.");
  return context.starts;
};

const accountOf = (account: Account) => ({
  name: account.label,
  person: account.login,
  can_be_started: account.ready,
  working_on: account.working,
  started_in_the_last_hour: account.startedLastHour,
  room_this_hour: account.ready ? account.room : 0,
});

const startOf = (start: StartRow) => ({
  start: start.id,
  kind: start.kind,
  issue: start.issue,
  title: start.title,
  account: start.account,
  started_by: start.byAgent ? `${start.by} (${start.byAgent})` : start.by,
  outcome: start.outcome,
  ...(start.reason ? { reason: start.reason } : {}),
  at: start.at.toISOString(),
});

/** The account an agent named: by its name, and by its person when two people use the same name. */
function named(all: readonly Account[], name: string, person: string | undefined, caller: { githubId: number }): Account {
  const same = all.filter((account) => account.label.toLowerCase() === name.trim().toLowerCase() && (!person || account.login.toLowerCase() === person.trim().toLowerCase()));
  const found = same.length > 1 ? same.filter((account) => account.githubId === caller.githubId) : same;
  if (found.length === 1 && found[0]) return found[0];
  if (!same.length) throw new NotValid(`No connected Claude account is named "${name.slice(0, 40)}". list_accounts names them.`);
  throw new NotValid(`More than one person has an account named "${name.slice(0, 40)}". Say whose with "person".`);
}

export const agentTools = ({ tool, target, writer }: Kit): Tool[] => [
  tool({
    name: "list_accounts",
    title: "The Claude accounts and what each is doing",
    description:
      `The Claude accounts connected to the console: whether an agent can be started in each, which issues its agents have said they are working on, and how many more starts it takes this hour (the most is ${STARTS_AN_HOUR}). Also the plans waiting for a yes.`,
    writes: false,
    input: {},
    async run(context) {
      const desk = starts(context);
      const [accounts, plans] = await Promise.all([desk.accounts(), desk.plansWaiting()]);
      return {
        accounts: accounts.map(accountOf),
        plans_waiting: plans.map((plan) => ({ issue: plan.issue, title: plan.title, by: plan.byLabel, posted: plan.postedAt.toISOString() })),
      };
    },
  }),
  tool({
    name: "start_agent",
    title: "Start an agent on an issue",
    description:
      'Start a new Claude Code session in one of the connected accounts, on one issue. kind "plan" has it read the issue, post a plan and stop. kind "build" has it do the work of the plan waiting on that issue, and is refused when no plan is waiting: starting the build is the yes, so start one only when a person has said yes to that plan. Leave "account" out to use the account with the fewest agents at work.',
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue's number.", min: 1 },
      kind: { type: "string", description: "plan: read the issue and post a plan. build: do the work of the plan a person said yes to.", enum: START_KINDS },
      account: { type: "string", description: "The account's name, as list_accounts gives it. Leave out to let the console choose.", max: 40, optional: true },
      person: { type: "string", description: "The GitHub login of the account's person, when two people use the same account name.", max: 40, optional: true },
    },
    about: "issue",
    async run(context, args) {
      const desk = starts(context);
      const refusal = notStartable(await target(context, args.issue));
      if (refusal) throw new NotStarted(refusal);
      const account = args.account ? named(await desk.accounts(), args.account, args.person, context.caller) : null;
      const started = await desk.start({
        kind: args.kind,
        issue: args.issue,
        account: account ? { githubId: account.githubId, label: account.label } : null,
        by: { githubId: context.caller.githubId, login: context.caller.login },
        agent: { connectionId: context.caller.connectionId, label: context.caller.label, session: context.session?.id ?? null },
      });
      return {
        start: started.id,
        kind: started.kind,
        issue: started.issue,
        account: started.account,
        person: started.accountLogin,
        // Only the account's own person can open this page.
        session_url: started.sessionUrl,
        next: started.kind === "plan" ? "The agent posts its plan as a comment on the issue and stops. list_accounts shows it under plans_waiting." : "The agent checks in on the issue and opens a pull request.",
      };
    },
  }),
  tool({
    name: "post_plan",
    title: "Post your plan for an issue",
    description:
      "For an agent that was started to plan: post the plan as a comment on the issue, and record that it waits for a yes. Say what you will change and where, how you will prove it works, what you are unsure of, and what you will not touch. Then check in as waiting_for_review and stop: a build is started separately, by a person or the session they speak to.",
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue's number.", min: 1 },
      plan: { type: "string", description: "The plan, in Markdown.", max: PLAN_MOST },
    },
    about: "issue",
    async run(context, args) {
      const desk = starts(context);
      const acts = await writer(context);
      const found = await target(context, args.issue);
      const refusal = notStartable(found);
      if (refusal) throw new NotStarted(refusal);
      if (!args.plan.trim()) throw new NotValid("The plan is empty.");
      await acts.comment(context.asker, found.number, `${PLAN_HEADING}\n\n${args.plan.trim()}`);
      context.commented(found.number);
      await desk.planPosted(found.number, { githubId: context.caller.githubId, login: context.caller.login, label: context.caller.label, session: context.session?.id ?? null });
      return { issue: found.number, plan: "waiting", next: "Check in as waiting_for_review and stop. Do not start the build yourself." };
    },
  }),
  tool({
    name: "list_starts",
    title: "What has been started",
    description: "The agents the console has started lately, newest first: which account, which issue, plan or build, who asked, and whether Anthropic started it. Give an issue to see only its starts.",
    writes: false,
    input: { issue: { type: "integer", description: "Only the starts for this issue.", min: 1, optional: true } },
    about: "issue",
    async run(context, args) {
      const desk = starts(context);
      const rows = args.issue ? await desk.forIssue(args.issue, 20) : await desk.recent(30);
      return { starts: rows.map(startOf) };
    },
  }),
];
