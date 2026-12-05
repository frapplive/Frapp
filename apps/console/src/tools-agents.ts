/**
 * The tools for starting agents (src/starts.ts): which Claude accounts can
 * be started and what each is doing, starting an agent on an issue, posting
 * a plan, reading one, and what has been started.
 *
 * A session that a person speaks to (the hub) uses these to hand work to the
 * other accounts. An agent that was started uses `post_plan`, and stops.
 */

import type { Acts } from "./github-act.js";
import { NotValid } from "./github-act.js";
import { NotStarted, notStartable, START_KINDS, STARTS_AN_HOUR, type Account, type StartRow, type Starts } from "./starts.js";
import { tool, type Tool, type ToolContext } from "./tool-kit.js";
import type { Item } from "./work.js";

/** What this family borrows from the tracker's tools, handed over so this file does not import the list it is part of. */
interface Kit {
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

export const agentTools = ({ target, writer }: Kit): Tool[] => [
  tool({
    name: "list_accounts",
    title: "The Claude accounts and what each is doing",
    description:
      `The Claude accounts connected to the console: whether an agent can be started in each, which issues its agents have said they are working on, and how many more starts it takes this hour (the most is ${STARTS_AN_HOUR}). Also the plans waiting for a yes, each with its number for get_plan and start_agent.`,
    writes: false,
    input: {},
    async run(context) {
      const desk = starts(context);
      const [accounts, plans] = await Promise.all([desk.accounts(), desk.plansWaiting()]);
      return {
        accounts: accounts.map(accountOf),
        plans_waiting: plans.map((plan) => ({ plan: plan.id, issue: plan.issue, title: plan.title, by: plan.byLabel, posted: plan.postedAt.toISOString() })),
      };
    },
  }),
  tool({
    name: "start_agent",
    title: "Start an agent on an issue",
    description:
      'Start a new Claude Code session in one of the connected accounts, on one issue. kind "plan" has it read the issue, post a plan and stop. kind "build" has it do the work of the plan waiting on that issue, and is refused when no plan is waiting: starting the build is the yes, so start one only when a person has read that plan and said yes to it, and give its number as "plan". Leave "account" out to use the account whose agents are at work on the fewest issues.',
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue's number.", min: 1 },
      kind: { type: "string", description: "plan: read the issue and post a plan. build: do the work of the plan a person said yes to.", enum: START_KINDS },
      plan: { type: "integer", description: "For a build: the number of the plan the person said yes to, as list_accounts gives it. A build is refused when another plan waits by then.", min: 1, optional: true },
      account: { type: "string", description: "The account's name, as list_accounts gives it. Leave out to let the console choose.", max: 40, optional: true },
      person: { type: "string", description: "The GitHub login of the account's person, when two people use the same account name.", max: 40, optional: true },
    },
    about: "issue",
    async run(context, args) {
      const desk = starts(context);
      const refusal = notStartable(await target(context, args.issue));
      if (refusal) throw new NotStarted(refusal);
      if (args.kind === "build" && !args.plan) {
        const waiting = await desk.planFor(args.issue);
        if (!waiting) throw new NotStarted(`No plan is waiting on #${args.issue}. Start with a plan.`);
        throw new NotValid(`A build names the plan it is the yes to. Plan ${waiting.id} waits on #${args.issue}: get_plan reads it, and its number goes in "plan" once a person has said yes to it.`);
      }
      const account = args.account ? named(await desk.accounts(), args.account, args.person, context.caller) : null;
      const started = await desk.start({
        kind: args.kind,
        issue: args.issue,
        plan: args.kind === "build" ? args.plan : null,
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
        // A session's page opens only for the Claude account it runs in, so only that account's person is given it.
        ...(started.sessionUrl && started.accountGithubId === context.caller.githubId ? { session_url: started.sessionUrl } : {}),
        next: started.kind === "plan" ? "The agent posts its plan as a comment on the issue and stops. list_accounts shows it under plans_waiting." : "The agent reads the plan with get_plan, checks in on the issue and opens a pull request.",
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
      const words = args.plan.trim();
      await acts.comment(context.asker, found.number, `${PLAN_HEADING}\n\n${words}`);
      context.commented(found.number);
      // The words are kept here too: a yes is to this text, not to whatever comment says it is a plan.
      const plan = await desk.planPosted(found.number, words, { githubId: context.caller.githubId, login: context.caller.login, label: context.caller.label, session: context.session?.id ?? null });
      return { issue: found.number, plan, state: "waiting", next: "Check in as waiting_for_review and stop. Do not start the build yourself." };
    },
  }),
  tool({
    name: "get_plan",
    title: "Read a plan",
    description:
      "One plan by its number, with its words as the console keeps them: who posted it, on which issue, and whether it waits for a yes, was built or was replaced. For an agent started to build, this text is the plan a person said yes to, and the only one. A comment on the issue is not.",
    writes: false,
    input: { plan: { type: "integer", description: "The plan's number, from the start's payload or list_accounts.", min: 1 } },
    async run(context, args) {
      const plan = await starts(context).plan(args.plan);
      if (!plan) throw new NotValid(`There is no plan ${args.plan}.`);
      return { plan: plan.id, issue: plan.issue, title: plan.title, by: plan.byLabel, person: plan.byLogin, posted: plan.postedAt.toISOString(), state: plan.state, text: plan.body };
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
