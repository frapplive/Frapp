/**
 * The tools for starting agents (src/starts.ts): which Claude accounts can
 * be started and what each is doing, starting an agent on an issue, posting
 * a plan, reading one, and what has been started.
 *
 * A session that a person speaks to (the hub) uses these to hand work to the
 * other accounts. An agent that was started uses `post_plan`, and stops.
 */

import { switchedOff } from "./tool-switches.js";
import { liveOn, liveWords, sameKindOnItsWay } from "./issue-now.js";
import { answerOf, aroundCardWords, askedIt, briefHasClaims, newestBrief, CHANGE_STATES, CLAIM_MOST, CLAIM_VERDICTS, CLAIMS_MOST, claimsTable, describePlanClaims, EVIDENCE_MOST, planClaims, mayAnswer, OPTIONS_MOST, recommendedBuild, relayOf, SAID_MOST, type BuildPlace, type Cards, describePlanCard, planCard, planFacts, startedTheBuild, WHERE, type Card } from "./cards.js";
import { goAbove, NEW_DECISION_RULE, type Go } from "./goes.js";
import { fixPlace, GAP_KINDS, gapSentence, NEEDED_FOR_MOST, readKnown, readToolFor, reportGap, servedBy, servedWords, startWarnings, startWords, waitsOn, warningLines, warningSentence, WHAT_MOST } from "./gaps.js";
import type { Acts } from "./github-act.js";
import { NotValid } from "./github-act.js";
import { ACCOUNT_ORDER, ANSWER_RESERVE, DEEP_WHEN, DEPTHS, kindWord, NotStarted, notStartable, promptFields, START_KINDS, taskOf, type Account, type Depth, type Plan, type StartRow, type Starts } from "./starts.js";
import { taskKey, taskModels } from "./health.js";
import { personFor } from "./home.js";
import { notWhileStarting, tool, type Tool, type ToolContext } from "./tool-kit.js";
import { accountUsage, usageForTool, usageOf, type AccountUsage } from "./usage.js";
import type { Item } from "./work.js";
import { accountState, canBeStarted, FIX_LABEL, JOURNEY_ENDS, JOURNEY_STAGES } from "./facts.js";
import { startFix } from "./fixes.js";
import { investigatesIt, startInvestigation } from "./investigations.js";
import { journeyAnswer, journeyOfPlan, JOURNEYS_MOST, listJourneys } from "./journeys.js";
import { standingWords } from "./plan-standing.js";
import { isPaused, type Placed, type Queue } from "./queue.js";
import { MOVE_REFUSED, movedNotice, moveStart } from "./moves.js";
import { pressesOn, type PressTarget } from "./presses.js";
import { atATime, STARTS_AN_HOUR } from "./settings.js";
import { writerOf } from "./agent-talk.js";
import { githubUrl } from "./github.js";
import { CHECK_MOST, CHECKS_MOST, DETAILS_MOST, LINE_MOST, readReport, REPORT_KINDS, reportComment, sendOnward, STATUS_MOST } from "./report.js";

/** What this family borrows from the tracker's tools, handed over so this file does not import the list it is part of. */
interface Kit {
  /** The issue a call is about, from the console's copy of GitHub. */
  target(context: ToolContext, number: number): Promise<Item>;
  /** The acts, once it is known a change can be made. */
  writer(context: ToolContext): Promise<Acts>;
}

const PLAN_MOST = 20_000;

/** The `depth` a start, a queue row or a plan takes (#7010). */
const depthInput = (what: string) => ({
  type: "string" as const,
  description: `${what} standard, or deep: the account's second saved task, on a stronger model, for ${DEEP_WHEN}. Only an account with a deep task takes a deep start; one without is refused in words, never started standard instead.`,
  enum: DEPTHS,
  optional: true as const,
});
/** The first line of a plan's comment, so a person and the next agent can tell it from talk. */
const PLAN_HEADING = "## Plan";

const starts = (context: ToolContext): Starts => {
  if (!context.starts) throw new NotStarted("Starting agents is not set up on this console.");
  return context.starts;
};

const queueOf = (context: ToolContext): Queue => {
  if (!context.queue) throw new NotStarted("Starting agents is not set up on this console.");
  return context.queue;
};

/** What a tool answers for a start the queue made, or one waiting in line (#7018). A session's page opens only for the Claude account it runs in, so only that account's person is given it. */
const placedFields = (placed: Placed, caller: { githubId: number }) =>
  placed.state === "started"
    ? {
        ...(placed.already ? { already: true } : {}),
        start: placed.started.id,
        account: placed.started.account,
        person: placed.started.accountLogin,
        ...(placed.started.sessionUrl && placed.started.accountGithubId === caller.githubId ? { session_url: placed.started.sessionUrl } : {}),
      }
    : { waiting: true, ...(placed.already ? { already: true } : {}), queue_row: placed.row, place: placed.place, ...(placed.reason ? { why: placed.reason } : {}) };

/** What a waiting start's `next` says. */
const WAITING_NEXT = "It waits in the start queue and starts on its own when a slot frees; queue_list shows its place. Send nothing again.";
/** A fix's: it never waits for a slot (#7417), only for an account with room, which `why` names. */
const FIX_WAITING_NEXT = "A fix never waits for a slot: it waits only until an account has room (\"why\" says what is full), then starts on its own. Send nothing again.";
/** The same for a row that waits after an issue still open (#7353): it has no place until that is done. */
const AFTER_NEXT = "It waits in the start queue until the issue it waits after is closed or a pull request closing it merged, then for a free slot; it starts on its own. Send nothing again.";
/** The same for a press whose row was in line before this call (a build's since #7187, any press since #7182): nothing new was queued. */
const ALREADY_NEXT = "This was already in the start queue, so nothing new was added and nothing about its row was changed (not its account, and not what it waits after): it starts on its own when a slot frees. Send nothing again.";
/** The same for a press handed a start that still holds its slot (#7182): nothing new was started. */
const RUNNING_NEXT = "That was already running, so nothing new was started and no second agent will be: \"status\" says where it stands, as the console's pages show it. Send nothing again.";

/** What a press handed an open row or start says, in the words the page's status chip uses (presses.ts, #7182). Empty for a new start. */
async function pressFields(context: ToolContext, placed: Placed, kind: PressTarget["kind"], issue: number): Promise<{ status?: string; status_words?: string }> {
  if (!placed.already) return {};
  const press = (await pressesOn(context.db, [{ kind, issue }], context.now, () => starts(context).accounts())).get(issue);
  return press ? { status: press.state, status_words: press.words } : {};
}

const waitingNext = (placed: Placed) => (placed.state === "waiting" && placed.already ? ALREADY_NEXT : placed.state === "waiting" && placed.place === null ? AFTER_NEXT : WAITING_NEXT);

/** A press handed a build that is paused at its account's limit (#7732) is told how to move it, rather than only that it runs. */
async function pausedHint(context: ToolContext, placed: Placed): Promise<{ paused?: string }> {
  if (placed.state !== "started" || !placed.already) return {};
  const holding = (await queueOf(context).runningStarts().catch(() => [])).find((one) => one.start === placed.started.id);
  return holding && isPaused(holding, context.now) ? { paused: `It is paused at ${holding.account}'s limit: move_start moves it to another account.` } : {};
}

/** An account's one state as a tool says it, with the time or the step that goes with it. */
const accountStateFields = (account: Account, now: Date) => {
  const now_ = accountState(account, now);
  return {
    state: now_.state,
    ...(now_.state === "out_of_usage" ? { until: now_.until.toISOString() } : {}),
    ...(now_.state === "not_picking_up" ? { since: now_.since.toISOString() } : {}),
    ...(now_.state === "needs_setup" ? { step: now_.step } : {}),
  };
};

/** Each of an account's tasks (#7010): null for one not stored; what it runs on, as its agents said it, and whether it runs the current prompt. */
const depthsOf = (account: Account, models: ReadonlyMap<string, string>) =>
  Object.fromEntries(
    DEPTHS.map((depth) => {
      const task = taskOf(account, depth);
      return [
        depth,
        task
          ? {
              stored: task.setAt?.toISOString() ?? null,
              runs_on: models.get(taskKey(account.githubId, account.label, depth)) ?? null,
              ...promptFields(task),
              ...(task.refusedFor ? { refused: task.refusedFor } : {}),
            }
          : null,
      ];
    }),
  ) as Record<Depth, unknown>;

const accountOf = (account: Account, usage: AccountUsage, now: Date, models: ReadonlyMap<string, string>) => ({
  name: account.label,
  person: account.login,
  // One state, in the glossary's words (facts.ts `accountState`): ready, out_of_usage (until), not_picking_up (since), needs_setup (step).
  ...accountStateFields(account, now),
  can_be_started: canBeStarted(account, now),
  // Not picking up starts (#7087): when the oldest start it never took was made; null while it picks them up.
  silent_since: account.silentSince?.toISOString() ?? null,
  working_on: account.working,
  started_in_the_last_hour: account.startedLastHour,
  room_this_hour: account.ready ? account.room : 0,
  plan_room_this_hour: account.ready ? account.planRoom : 0,
  ...promptFields(account),
  depths: depthsOf(account, models),
  ...usageForTool(usage, now),
});

const startOf = (start: StartRow) => ({
  start: start.id,
  kind: start.kind,
  depth: start.depth,
  issue: start.issue,
  title: start.title,
  account: start.account,
  started_by: start.byAgent ? `${start.by} (${start.byAgent})` : start.by,
  outcome: start.outcome,
  ...(start.reason ? { reason: start.reason } : {}),
  at: start.at.toISOString(),
});

/**
 * A step's plan that raises no new decision builds on the go above it (#7017): its card is answered with its recommended
 * building option as the go's giver, through the one path a press takes (cards.ts `answer`), so parked, blockers, pacing
 * and the meter hold as they do for a press. It stays a card when the recommended option does not build, when the go's
 * giver may not answer it, or when the answer is refused; the answer says which.
 */
async function buildOnGo(context: ToolContext, go: Go, plan: number): Promise<{ used: true; on: number; by: string; state: "started" | "waiting" } | { used: false; on: number; why: string }> {
  const card = context.cards ? await context.cards.forPlan(plan) : null;
  if (!context.cards || !card || card.state !== "open") return { used: false, on: go.issue, why: "Its card could not be read, so it waits for a person." };
  const option = recommendedBuild(card);
  if (option === null) return { used: false, on: go.issue, why: "Its recommended option does not build, so it waits for a person." };
  const giver = personFor({ allowlist: context.people }, { githubId: go.byGithubId, login: go.byLogin });
  if (!mayAnswer(card, giver)) return { used: false, on: go.issue, why: `${go.byLogin} may not answer a card from this account, so it waits for a person.` };
  try {
    const answered = await context.cards.answer(card.id, { option, heldStaysOpen: true }, { githubId: giver.githubId, login: giver.login, owner: giver.owner, go: go.id });
    if (!answered.done) return { used: false, on: go.issue, why: "Its card was already answered." };
    return { used: true, on: go.issue, by: go.byLogin, state: answered.started ? "started" : "waiting" };
  } catch (error) {
    // Never thrown: the plan is already posted (post_plan), and its card waits for a person instead.
    if (error instanceof NotStarted || error instanceof NotValid) return { used: false, on: go.issue, why: `Not started on the go: ${error.message}` };
    return { used: false, on: go.issue, why: "Not started on the go: the console failed to answer its card, so it waits for a person." };
  }
}

/** The account an agent named: by its name, and by its person when two people use the same name. */
function named(all: readonly Account[], name: string, person: string | undefined, caller: { githubId: number }): Account {
  const same = all.filter((account) => account.label.toLowerCase() === name.trim().toLowerCase() && (!person || account.login.toLowerCase() === person.trim().toLowerCase()));
  const found = same.length > 1 ? same.filter((account) => account.githubId === caller.githubId) : same;
  if (found.length === 1 && found[0]) return found[0];
  if (!same.length) throw new NotValid(`No connected Claude account is named "${name.slice(0, 40)}". list_accounts names them.`);
  throw new NotValid(`More than one person has an account named "${name.slice(0, 40)}". Say whose with "person".`);
}

/** What a build is to make of the card's answer. An answer that held the plan is not the yes: the yes came later, from the issue's page or a tool. */
function cardNote(card: Card, state: Plan["state"]): string {
  if (card.state !== "answered") return "Nobody has answered this card.";
  if (startedTheBuild(card))
    return card.relayedBy
      ? `This answer is the yes that started the build: it was picked in chat and relayed by ${card.relayedBy.label}${card.said ? ', and "said" is what the person said' : ""}. The option picked is part of it.`
      : "This answer is the yes that started the build: the option picked is part of it.";
  const { picked, text } = answerOf(card);
  if (!picked && !text) return "The yes was given from the issue's page or by start_agent, with no option picked.";
  if (state !== "built") return "This answer started nothing, and the plan no longer waits for a yes. It can still be built from its issue's page or with start_agent.";
  return text
    ? "These words were typed before the yes, which was given later from the issue's page or by start_agent. They held the plan then: read them as what the person wanted changed, and build the plan with that in mind."
    : "This option held the plan. The yes was given later, from the issue's page or by start_agent: the option is not part of it.";
}

/**
 * The plan's card a build passes a person's go on to (#7019): open, and one the person this connection acts for may answer,
 * from a session that is not the one that asked. Null otherwise: a plan with no card, one already answered (a build after
 * "Hold", or one already in line), a card of another person's account (whose chat builds it as it could before, closing
 * the card under its own name), and the plan's own session, which the start queue refuses for saying yes to itself.
 * The issue page's Build press does not come here: it is the person's own.
 */
async function cardToAnswer(context: ToolContext, plan: number): Promise<Card | null> {
  const card = await context.cards?.forPlan(plan);
  if (!card || card.state !== "open") return null;
  if (!mayAnswer(card, personFor({ allowlist: context.people }, context.caller))) return null;
  if (askedIt(card, context.session ? { session: context.session.id, link: context.session.sessionLink, githubId: context.caller.githubId } : null)) return null;
  return card;
}

/** Refuses a build on a plan whose card waits, unless the person's pick comes with it (#7019). */
function pickNamed(card: Card | null, option: number | undefined): void {
  if (card && option === undefined) throw new NotValid(aroundCardWords(card));
  if (card && option !== undefined && !card.options[option - 1]) throw new NotValid(`Card ${card.id} has no option ${option}. ${aroundCardWords(card)}`);
}

/**
 * Passes the person's go on to the plan's card (#7019): answers it with the option and their words, which puts the build in
 * the start queue with what the call named (an account, an issue it waits after). Null when the card was answered meanwhile,
 * so the call goes on as any build on an answered card does.
 */
async function answerFor(context: ToolContext, card: Card, option: number, said: string | undefined, place: BuildPlace, depth?: Depth) {
  const person = personFor({ allowlist: context.people }, context.caller);
  // The depth the call named (#7010) goes with the pick, as a person's switch on the card does.
  const answered = await (context.cards as Cards).answer(card.id, { option: option - 1, said: said ?? null, ...(depth ? { depth } : {}) }, {
    githubId: person.githubId,
    login: person.login,
    owner: person.owner,
    agent: { connectionId: context.caller.connectionId, label: context.caller.label, session: context.session?.id ?? null, link: context.session?.sessionLink ?? null },
  }, place);
  return answered.done ? answered : null;
}

/** What a call answers when the person's pick on the card starts nothing ("Hold"): the card is answered, and no build was put in line. */
const pickedNothing = (card: Card, issue: number) => ({
  card: card.id,
  issue,
  answer: { ...answerOf(card), by: card.answeredBy, ...relayOf(card) },
  started: false,
  next: 'The person\'s pick starts nothing, so no build was put in line. It is kept on the card, and the plan reads "Closed, no build".',
});

/**
 * Whether an issue's newest brief holds a claims table (#7617): the newest comment headed as an agent brief, else the
 * issue's body, read through the console's GitHub App. False when they cannot be read: the card then says nothing,
 * which is how every card read before this.
 */
async function briefHolds(context: ToolContext, found: Item): Promise<boolean> {
  const read = found.comments ? await context.comments(found.number, found.comments).catch(() => null) : null;
  return briefHasClaims([newestBrief(found.body, read?.comments.map((comment) => comment.body) ?? [])]);
}

/** The inputs a build takes to pass a person's go on to the plan's card (#7019). */
const GO_INPUTS = {
  option: { type: "integer", description: "For a build whose plan's card is open: the number of the option the person picked, from 1, as list_cards or the refusal names them.", min: 1, max: OPTIONS_MOST, optional: true },
  said: { type: "string", description: "With option: what the person said, a link to their message or their words, kept on the card.", max: SAID_MOST, optional: true },
} as const;

export const agentTools = ({ target, writer }: Kit): Tool[] => [
  tool({
    name: "list_accounts",
    title: "The Claude accounts and what each is doing",
    description:
      `The Claude accounts connected to the console: the state of each (ready, out_of_usage with until, not_picking_up with since, or needs_setup with its step), whether an agent can be started in it, which issues its agents have said they are working on, and how many more starts it takes this hour (the most is ${STARTS_AN_HOUR}${ANSWER_RESERVE > 0 ? `, of which the last ${ANSWER_RESERVE} are kept for Hub answers, so plan_room_this_hour is what a plan or build may use` : "; plan_room_this_hour is what a plan or build may use"}). ` +
      "Each also has the work the console saw in it today and in the last 7 days (starts by kind, with `deep` counting again those of them that ran on its deep task, so it is not added to the total; sessions, tool calls, hours at work) and when it last hit its usage limit: to pick an account yourself, take one that is not at its limit and has done the least lately. " +
      "Each says whether its task runs the current saved prompt (prompt_current), the version its newest start reported (prompt_version, null when none has) and the current one; an old prompt still plans and builds, but its person should paste the new one. " +
      'Each has "depths": its standard task and its deep task (#7010, a second saved task on a stronger model; null when its person has not added one), each with when it was stored, what its agents said it runs on (runs_on, null until one has), and its prompt. The hour\'s room is the account\'s, shared by both. ' +
      'Also the plans not yet built (plans_waiting), each with its number for get_plan and start_agent and, while it waits for a yes, its card for answer_card, whether it still waits for a person\'s yes (waits_for_a_yes) and where it stands: "Plan N waits for a yes", "Build queued, place N", "Build held in the queue", "Build starting", or "Closed, no build" when its card was answered with something that builds nothing. Only one that waits for a yes is waiting on a person.',
    writes: false,
    input: {},
    async run(context) {
      const desk = starts(context);
      const [accounts, plans, usage, models] = await Promise.all([desk.accounts(), desk.plansWaiting(), accountUsage(context.db, context.now), taskModels(context.db, context.now)]);
      return {
        accounts: accounts.map((account) => accountOf(account, usageOf(usage, account, context.now), context.now, models)),
        // Not yet built is not the same as waiting for a yes (#7187): each says where it stands, by the rule the pages read.
        plans_waiting: plans.map((plan) => ({
          plan: plan.id,
          issue: plan.issue,
          title: plan.title,
          by: plan.byLabel,
          posted: plan.postedAt.toISOString(),
          depth: plan.depth,
          waits_for_a_yes: plan.standing.kind === "waits",
          // The card answer_card, start_agent or queue_add pass the person's go on to (#7019).
          ...(plan.standing.kind === "waits" && plan.card !== null ? { card: plan.card } : {}),
          stands: standingWords(plan.id, plan.standing).words,
        })),
      };
    },
  }),
  tool({
    name: "start_agent",
    keyed: true,
    title: "Start an agent on an issue",
    description:
      'Start a new Claude Code session in one of the connected accounts, on one issue. kind "plan" has it read the issue, post a plan and stop. kind "build" has it do the work of the plan waiting on that issue, and is refused when no plan is waiting: starting the build is the yes, so start one only when a person has read that plan and said yes to it, and give its number as "plan". ' +
      'While the plan\'s card is open, a build passes the person\'s go on to it: give "option" (the option they picked, as list_cards numbers it) and "said" (their words, or a link to their message). The card is answered with them and keeps them, and the build starts as this call says. Without "option" the build is refused, naming the card\'s options. ' +
      `Leave "account" out to let the console choose: ${ACCOUNT_ORDER.join(", ")} first, then an account that checked in within the hour; one at its usage limit or not picking up starts (silent_since in list_accounts) is passed over; named, the start waits in the start queue until that account can take it (queue_list shows it). When fewer agents are running than the console's "At a time" allows, it starts now; otherwise it waits in line and starts on its own (the answer then says waiting and its place). ` +
      'When an agent is live on the issue (it says it is starting or working and called the console in the last few minutes, or a start on it has not checked in yet), the start is refused with who is on it: ask the person you act for, and send again: true only if they want a second agent on it. Your own session does not count. A stuck claim is not live. A start of the same kind on the issue that is still in line or holds a slot is never doubled, whatever "again" says: the call is handed it, with "already": true and its "status" (#7182).',
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue's number.", min: 1 },
      kind: { type: "string", description: "plan: read the issue and post a plan. build: do the work of the plan a person said yes to.", enum: START_KINDS },
      plan: { type: "integer", description: "For a build: the number of the plan the person said yes to, as list_accounts gives it. A build is refused when another plan waits by then.", min: 1, optional: true },
      account: { type: "string", description: "The account's name, as list_accounts gives it. Leave out to let the console choose.", max: 40, optional: true },
      person: { type: "string", description: "The GitHub login of the account's person, when two people use the same account name.", max: 40, optional: true },
      again: { type: "boolean", description: "True to start even though an agent is live on the issue. Leave out otherwise: the start is then refused, naming who is on it.", optional: true },
      depth: depthInput("Which of the account's tasks to start. Left out, a build runs at the depth its plan recommended and a plan runs standard."),
      ...GO_INPUTS,
    },
    about: "issue",
    async run(context, args) {
      const desk = starts(context);
      const found = await target(context, args.issue);
      const refusal = notStartable(found, args.kind);
      if (refusal) throw new NotStarted(refusal);
      // A start needs the App's key to open its stored token: while the console is starting, the agent is told to come back.
      notWhileStarting(await context.writing());
      if (args.kind === "build" && !args.plan) {
        const waiting = await desk.planFor(args.issue);
        if (!waiting) throw new NotStarted(`No plan is waiting on #${args.issue}. Start with a plan.`);
        throw new NotValid(`A build names the plan it is the yes to. Plan ${waiting.id} waits on #${args.issue}: get_plan reads it, and its number goes in "plan" once a person has said yes to it.`);
      }
      const card = args.kind === "build" && args.plan ? await cardToAnswer(context, args.plan) : null;
      pickNamed(card, args.option);
      // An agent live on it makes a second start deliberate (#6950), the same test the issue's page asks with.
      if (!args.again) {
        const live = await liveOn(context.db, desk, args.issue, context.now, context.session?.id ?? null);
        // A start of the same kind still on its way is refused as a second press anyway (starts.ts), with its own reason.
        if (live.length && !sameKindOnItsWay(live, args.kind))
          throw new NotStarted(`${liveWords(live, context.now)}, on #${args.issue}. Ask the person you act for; if they want a second agent on it, send again: true.`);
      }
      const account = args.account ? named(await desk.accounts(), args.account, args.person, context.caller) : null;
      // The person's go on an open card is its answer (#7019): their pick and words are kept on it, and the build goes where this call says.
      const answered = card && args.option !== undefined ? await answerFor(context, card, args.option, args.said, { account: account ? { githubId: account.githubId, label: account.label } : null }, args.depth) : null;
      if (answered && card && !answered.placed) return pickedNothing(answered.card, args.issue);
      // Through the start queue (#7018): it starts now when a slot is free, else waits in line.
      const placed = answered?.placed ?? await queueOf(context).add({
        kind: args.kind,
        issue: args.issue,
        plan: args.kind === "build" ? args.plan : null,
        account: account ? { githubId: account.githubId, label: account.label } : null,
        by: { githubId: context.caller.githubId, login: context.caller.login },
        agent: { connectionId: context.caller.connectionId, label: context.caller.label, session: context.session?.id ?? null },
        ...(args.depth ? { depth: args.depth } : {}),
      });
      // A warning, never a refusal: what the issue's or plan's words say it needs that the account lacks (gaps.ts).
      // The start has been made by now, so nothing read for the warning may turn it into a failed call. A start still in line has no account yet.
      const started = placed.state === "started" ? placed.started : null;
      const warnings = started
        ? await (async () => {
            const plan = args.kind === "build" && args.plan ? await desk.plan(args.plan) : await desk.planFor(args.issue).then((waiting) => (waiting ? desk.plan(waiting.id) : null));
            return warningLines(startWarnings(await readKnown(context.db), { githubId: started.accountGithubId, label: started.account }, startWords(found, plan?.body ?? null))).map(warningSentence);
          })().catch(() => [] as string[])
        : [];
      return {
        ...placedFields(placed, context.caller),
        ...(await pressFields(context, placed, args.kind, args.issue)),
        kind: args.kind,
        issue: args.issue,
        // The depth it runs at: the start's own, or what a new row in line was asked for; a row already in line keeps its own.
        ...(started ? { depth: started.depth } : args.depth && !placed.already ? { depth: args.depth } : {}),
        ...(warnings.length ? { warnings } : {}),
        ...(await pausedHint(context, placed)),
        next: !started ? waitingNext(placed) : placed.already ? RUNNING_NEXT : args.kind === "plan" ? "The agent posts its plan as a comment on the issue and stops. list_accounts shows it under plans_waiting." : "The agent reads the plan with get_plan, checks in on the issue and opens a pull request.",
      };
    },
  }),
  tool({
    name: "move_start",
    keyed: true,
    title: "Move a paused build to another account",
    description:
      "Move a build that is paused at its account's usage limit (said, or by the account's own usage meter) to another account (#7732), so its work goes on now instead of when the limit lifts. Its slot is freed, and the same plan's build goes first in line for the account named, or for any account with room but the one it left; the plan needs no second yes. When the paused session had pushed a branch, the new build picks up from it. The paused session is told to stop and push nothing on its next call. Only for the person you act for when they asked for that start, or for the owner; only for a build queue_list lists under paused_builds (the Work page draws each as Paused at its account's limit). Never on your own judgement: only when the person asked for it.",
    writes: true,
    input: {
      start: { type: "integer", description: "The paused build's start number, as queue_list's paused_builds gives it.", min: 1 },
      account: { type: "string", description: "The account to move it to, as list_accounts names it. Leave out for any account with room.", max: 40, optional: true },
      person: { type: "string", description: "The GitHub login of the account's person, when two people use the same account name.", max: 40, optional: true },
    },
    async run(context, args) {
      notWhileStarting(await context.writing());
      const account = args.account ? named(await starts(context).accounts(), args.account, args.person, context.caller) : null;
      const owner = personFor({ allowlist: context.people }, context.caller).owner;
      const moved = await moveStart(
        context.db,
        queueOf(context),
        args.start,
        { githubId: context.caller.githubId, login: context.caller.login, owner },
        account ? { githubId: account.githubId, label: account.label } : null,
        context.now,
      );
      if ("refused" in moved) throw new NotStarted(MOVE_REFUSED[moved.refused]);
      return {
        moved: moved.start,
        from: moved.from,
        to: moved.to ?? "any with room",
        queue_row: moved.row,
        ...(moved.started ? { start: moved.started.id, account: moved.started.account } : { waiting: true, ...(moved.reason ? { why: moved.reason } : {}) }),
        branch: moved.branch,
        pull: moved.pull,
        told: moved.told,
        words: movedNotice(moved),
      };
    },
  }),
  tool({
    name: "queue_add",
    keyed: true,
    title: "Add a plan or build to the start queue",
    description:
      'Add a start to the start queue (#7018): the console runs a few agents at a time (the "At a time" setting) and starts the top row of the line whenever a slot frees, Admin first. kind "plan" plans the issue; kind "build" is the yes to the plan waiting on it (give its number as "plan"), so add one only when a person has said yes to that plan. ' +
      'Give "after" to hold the row until that issue is closed or a pull request that closes it merged. A plan goes to the bottom of the line; a build takes the place its plan\'s row was given when the plan was posted (right under the plan\'s own start), or the top when it has none. ' +
      "While the plan's card is open, a build passes the person's go on to it: give \"option\" (the option they picked) and \"said\" (their words, or a link to their message); the card is answered with them and keeps them, and \"after\" holds the build as it would any row. Without \"option\" the build is refused, naming the card's options. A build asked for again on a plan whose build is already in line is handed that row (\"already\": true), not refused. " +
      "When a slot is free it starts at once, as start_agent does. Whoever asked, or the owner, can take a waiting row out of the line with Remove on the Work page or Cancel on the issue's page. Only the owner reorders the line, on the Work page; holding a row is not built. Call it only when the person you act for asked for it.",
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue's number.", min: 1 },
      kind: { type: "string", description: "plan: read the issue and post a plan. build: do the work of the plan a person said yes to.", enum: START_KINDS },
      plan: { type: "integer", description: "For a build: the number of the plan the person said yes to.", min: 1, optional: true },
      after: { type: "integer", description: "Hold the row until this issue is closed, or a pull request that closes it merged.", min: 1, optional: true },
      depth: depthInput("Which of the account's tasks the row starts. Left out, a build runs at the depth its plan recommended and a plan runs standard."),
      ...GO_INPUTS,
    },
    about: "issue",
    async run(context, args) {
      const found = await target(context, args.issue);
      const refusal = notStartable(found, args.kind);
      if (refusal) throw new NotStarted(refusal);
      notWhileStarting(await context.writing());
      if (args.kind === "build" && !args.plan) throw new NotValid("A build names the plan it is the yes to, in \"plan\".");
      const card = args.kind === "build" && args.plan ? await cardToAnswer(context, args.plan) : null;
      pickNamed(card, args.option);
      if (args.after === args.issue) throw new NotValid("A row cannot wait for its own issue.");
      // An unknown "after" would hold the row for ever.
      if (args.after) await target(context, args.after);
      const answered = card && args.option !== undefined ? await answerFor(context, card, args.option, args.said, { after: args.after ?? null }, args.depth) : null;
      if (answered && card && !answered.placed) return pickedNothing(answered.card, args.issue);
      const placed = answered?.placed ?? await queueOf(context).add({
        kind: args.kind,
        issue: args.issue,
        plan: args.kind === "build" ? args.plan : null,
        after: args.after ?? null,
        account: null,
        by: { githubId: context.caller.githubId, login: context.caller.login },
        agent: { connectionId: context.caller.connectionId, label: context.caller.label, session: context.session?.id ?? null },
        ...(args.depth ? { depth: args.depth } : {}),
      });
      // A build that was already in line keeps the row it had: this call's "after" was not applied to it, so it is not said back.
      const already = placed.state === "waiting" && placed.already === true;
      return { ...placedFields(placed, context.caller), kind: args.kind, issue: args.issue, ...(args.depth && !already ? { depth: args.depth } : {}), ...(args.after && !already ? { after: args.after } : {}), next: placed.state === "waiting" ? waitingNext(placed) : "Started now: a slot was free." };
    },
  }),
  tool({
    name: "queue_list",
    title: "The start queue",
    description:
      'The start queue (#7018): how many agents run now and how many may ("At a time"), and every row still in line, top first, with its place (null for a row that waits after an issue still open: it waits on that, not on a slot, #7353), kind, issue, state and why it waits. running_starts names each start that holds a slot now (#7196), with why: no session of it has reached the console yet (it then holds the slot for two hours from its start), or its newest session called lately and has not stopped, and nobody released it from the Work page (#7353), and tied_by says how that session was matched to the start (get_start, link, or account_and_issue). needs_yes is a build whose plan waits for a person\'s yes; waiting is in line; held is kept back by the owner; starting is being started now. A row with "after" waits until that issue is closed or a pull request closing it merged. paused_builds lists the builds move_start may move (#7732): each paused at its account\'s usage limit (said, or by the account\'s own usage meter, #7769), stopped there by its own check-in, or cut off mid-run there, with its account and, when known, when the limit lifts.',
    writes: false,
    input: {},
    async run(context) {
      const queue = queueOf(context);
      const [line, running, cap, movable] = await Promise.all([queue.line(), queue.runningStarts(), atATime(context.db), queue.movableStarts()]);
      return {
        running: running.length,
        at_a_time: cap,
        running_starts: running.map((one) => ({
          start: one.start,
          kind: kindWord(one.kind),
          ...(one.issue !== null ? { issue: one.issue } : {}),
          // A scheduled job (#7584) has no issue: it is named by its job.
          ...(one.job ? { job: one.job, title: one.title } : {}),
          account: one.account,
          started: one.startedAt.toISOString(),
          why: one.why,
          ...(one.session ? { tied_by: one.session.tiedBy } : {}),
        })),
        paused_builds: movable.map((one) => ({
          start: one.start,
          ...(one.issue !== null ? { issue: one.issue } : {}),
          account: one.account,
          ...(one.limitUntil ? { until: one.limitUntil.toISOString() } : {}),
          stopped: one.session?.state === "limit_hit",
        })),
        line: line.map((row) => ({
          place: row.place,
          row: row.id,
          kind: kindWord(row.kind),
          ...(row.issue !== null ? { issue: row.issue, title: row.title } : {}),
          ...(row.job ? { job: row.job, title: row.title } : {}),
          ...(row.message !== null ? { message: row.message } : {}),
          ...(row.plan !== null ? { plan: row.plan } : {}),
          ...(row.depth ? { depth: row.depth } : {}),
          state: row.state,
          ...(row.reason ? { why: row.reason } : {}),
          ...(row.after !== null ? { after: row.after } : {}),
          ...(row.account ? { account: row.account } : {}),
          asked_by: row.byAgent ? `${row.by} (${row.byAgent})` : row.by,
          added: row.createdAt.toISOString(),
        })),
      };
    },
  }),
  tool({
    name: "fix_conflicts",
    keyed: true,
    title: "Fix a pull request's conflicts or failed checks",
    description:
      'Start an agent on an open pull request that conflicts with its base or has failed checks, the same as a person pressing "Fix conflicts" or "Fix checks" on it (#7052). There is no plan and no card: it merges main and settles the conflicts, or triages and fixes the failed checks, or both (conflicts first), pushes, waits for green, and queues the pull request only when the person you act for opened it. ' +
      "Call it only when the person you act for asked for it: it pushes to the branch, and a page's press is that person's own yes. " +
      "Refused for a draft, a merged or closed pull request, one that neither conflicts nor has failed checks (or whose only other blocker is changes asked for), one opened by someone with no Claude connection to the console (an outside pull request's code is not run), one that closes a parked issue, and one another agent is live on (your own session does not count). A second fix on it while the first is in line or running is not refused: it is handed that one, with \"already\": true and its \"status\", and no second agent is started (#7182). The account is the one whose agent worked on its branch when it has room, else the one the console would choose.",
    writes: true,
    input: { pull: { type: "integer", description: "The pull request's number.", min: 1 } },
    about: "pull",
    async run(context, args) {
      // A start needs the App's key to open its stored token: while the console is starting, the agent is told to come back.
      notWhileStarting(await context.writing());
      const { placed, job, mayQueue } = await startFix(context.db, queueOf(context), args.pull, { githubId: context.caller.githubId, login: context.caller.login }, context.now, {
        connectionId: context.caller.connectionId,
        label: context.caller.label,
        session: context.session?.id ?? null,
      });
      return {
        ...placedFields(placed, context.caller),
        ...(await pressFields(context, placed, "chore", args.pull)),
        pull: args.pull,
        job,
        doing: FIX_LABEL[job],
        may_queue: mayQueue,
        next: placed.state === "waiting" ? (placed.already ? ALREADY_NEXT : FIX_WAITING_NEXT) : placed.already ? RUNNING_NEXT : "The agent checks in on the pull request, pushes the fix and stops. Its row reads Fixing until it pushes.",
      };
    },
  }),
  tool({
    name: "investigate",
    keyed: true,
    title: "Investigate an incident",
    description:
      'Start an agent on an open incident, the same as a person pressing "Investigate" on it (#7059). There is no plan and no card first: it reads the incident, its alert history and linked runs, finds the root cause with evidence, and posts it as a plan whose card offers the kinds of fix, recommended first. It changes nothing itself, never closes the incident, and a code fix is built only on a person\'s pick. ' +
      "Call it only when the person you act for asked for it. Refused for an issue that is not an open incident, one already being investigated or whose finding from the last 24 hours waits for an answer, and one another agent is live on (your own session does not count). A second investigation while the first is in line or running is not refused: it is handed that one, with \"already\": true and its \"status\", and no second agent is started (#7182).",
    writes: true,
    input: { issue: { type: "integer", description: "The incident's number.", min: 1 } },
    about: "issue",
    async run(context, args) {
      // A start needs the App's key to open its stored token: while the console is starting, the agent is told to come back.
      notWhileStarting(await context.writing());
      const placed = await startInvestigation(context.db, queueOf(context), args.issue, { githubId: context.caller.githubId, login: context.caller.login }, context.now, {
        connectionId: context.caller.connectionId,
        label: context.caller.label,
        session: context.session?.id ?? null,
      });
      return {
        ...placedFields(placed, context.caller),
        ...(await pressFields(context, placed, "investigate", args.issue)),
        kind: "investigate",
        issue: args.issue,
        next: placed.state === "waiting" ? waitingNext(placed) : placed.already ? RUNNING_NEXT : "The agent checks in on the incident and posts its finding as a plan with a card. Its row reads Investigating until then, and Finding ready after.",
      };
    },
  }),
  tool({
    name: "post_plan",
    keyed: true,
    title: "Post your plan for an issue",
    description:
      `For an agent that was started to plan: post the plan as a comment on the issue, and record that it waits for a yes. Say what you will change and where, how you will prove it works, what you are unsure of, and what you will not touch. The plan reaches a person as a card they answer in one press, so give the choices you see as "options" (2 to 4, such as "Build it as written", "Build step 1 only", "Hold: needs a decision on X"), one of them recommended, with "recommended_because", and "builds" true on each one that is a yes. Leave them out and the card offers "Build it" and "Hold". A person can always type their own answer. So a person sees what a yes changes without reading the plan, give "outcome" (the headline), "changes" (before → after rows) and "you_will_see"; and "pull" or "size". Give "depth": "deep" to recommend the build run on the account's stronger task, for ${DEEP_WHEN}; everything else is standard. Set "files_steps" when the plan's work is its issue's sub-issues (it files them or works through them): a yes on its card is then a go for their plans. On a step of an issue that has a go, "new_decision" is required: ${NEW_DECISION_RULE} Send the brief's "Already known" table as "claims". Then call report with kind "plan", check in as waiting_for_review and stop: a build is started separately, by a person, the session they speak to, or a go.`,
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue's number.", min: 1 },
      plan: { type: "string", description: "The plan, in Markdown.", max: PLAN_MOST },
      files_steps: { type: "boolean", description: "True when the plan's work is its issue's sub-issues (it files them, or works through them): a yes on its card is then a go, and each step's plan that raises no new decision builds on it with no card.", optional: true },
      new_decision: { type: "boolean", description: `Required on a plan for an issue whose parent (or an issue above that) has a go; ignored elsewhere. ${NEW_DECISION_RULE}`, optional: true },
      question: { type: "string", description: 'What the card asks, in about twelve plain words. Left out, it asks "Build the plan for #N?".', max: 400, optional: true },
      options: {
        type: "list",
        description: "The answers a person picks from: 2 to 4, exactly one recommended. Left out, the card offers Build it and Hold.",
        most: 8,
        optional: true,
        of: {
          label: { type: "string", description: "The words on the button, 40 characters at most.", max: 200 },
          effect: { type: "string", description: "One sentence on what happens if this is picked.", max: 1000 },
          recommended: { type: "boolean", description: "True for the one option you recommend.", optional: true },
          builds: { type: "boolean", description: "True when picking this is the yes that starts the build of this plan; at least one option must be. False, or left out, starts nothing: the plan then reads \"Closed, no build\" and waits on nobody, though it can still be built from its issue's page. The card shows a person which options start the build.", optional: true },
        },
      },
      recommended_because: { type: "string", description: "One line on why the recommended option is the one you recommend. Needed with options.", max: 1000, optional: true },
      outcome: { type: "string", description: 'What is true once the work lands, in one plain line of 100 characters at most: "Bring Hub answers part 2 up to date with main, then land it". Not a question. The card\'s headline, and needed for changes, you_will_see, pull and size to show.', max: 100, optional: true },
      changes: {
        type: "list",
        description: "What changes, one row per thing, its state now and after: at most 6. Each of what, now and after is a short label of 40 characters at most, never a sentence. For a fix-up, the pull request's conflict, checks, migration, queue; for new work, the pieces a person sees.",
        most: 6,
        optional: true,
        of: {
          what: { type: "string", description: 'The thing that changes: "Checks", "Message list". A short label, never a sentence.', max: 40 },
          now: { type: "string", description: 'Its state now: "2 failed", "Windows bar with arrows". A short label, not why.', max: 40 },
          after: { type: "string", description: 'Its state after: "All pass", "Thin bar, only on hover". A short label, not how.', max: 40 },
          now_state: { type: "string", description: "The symbol drawn for now, when the state is one of these.", enum: CHANGE_STATES, optional: true },
          after_state: { type: "string", description: "The symbol drawn for after.", enum: CHANGE_STATES, optional: true },
        },
      },
      you_will_see: { type: "strings", description: "What a person will see once it lands: at most 3 lines of about eight words (60 characters).", most: 3, max: 60, optional: true },
      pull: { type: "integer", description: "The pull request the plan works on. Left out, the card shows the open one that closes the issue, if any.", min: 1, optional: true },
      size: {
        type: "object",
        description: "For work not yet in a pull request: how big it will be. A pull request's own files and lines are read from GitHub.",
        optional: true,
        of: {
          files: { type: "integer", description: "About how many files change.", min: 0, max: 10_000, optional: true },
          lines: { type: "integer", description: "About how many lines change.", min: 0, max: 1_000_000, optional: true },
          migrations: { type: "integer", description: "How many migrations it adds.", min: 0, max: 100, optional: true },
          where: { type: "string", description: "Who sees it: console (the developer console only) or members (the members' app).", enum: WHERE, optional: true },
        },
      },
      depth: depthInput("The depth you recommend for the build:"),
      claims: {
        type: "list",
        description: `What you found of the brief's "Already known: verify, don't redo" table, one row per claim, in its order (at most ${CLAIMS_MOST}): the row's number, the claim in one line, CONFIRMED, REFUTED or UNCHECKED, and one line of evidence. The card and get_plan show them first, a REFUTED one marked, and the comment opens with them as a table, so do not repeat the table in "plan". Left out on an issue whose brief has that table, the card says the plan sent none.`,
        most: CLAIMS_MOST,
        optional: true,
        of: {
          n: { type: "integer", description: "The row's number in the brief's table.", min: 1, max: 99 },
          claim: { type: "string", description: "The claim, in one line.", max: CLAIM_MOST },
          verdict: { type: "string", description: "CONFIRMED, REFUTED or UNCHECKED.", enum: CLAIM_VERDICTS },
          evidence: { type: "string", description: "One line of evidence: the file and line, or the command and what it showed.", max: EVIDENCE_MOST },
        },
      },
    },
    about: "issue",
    async run(context, args) {
      const desk = starts(context);
      const acts = await writer(context);
      const found = await target(context, args.issue);
      // On an incident, only the session an investigation was started in posts a plan: its finding (#7059).
      const investigating = found.labels.includes("incident") && (await investigatesIt(context.db, context.session?.id ?? null, found.number));
      // Posting is not a start: a plan agent whose issue became blocked while it planned still posts (#7181).
      const refusal = investigating ? notStartable(found, "investigate") : notStartable({ ...found, blockedBy: [] });
      if (refusal) throw new NotStarted(refusal);
      if (!args.plan.trim()) throw new NotValid("The plan is empty.");
      const words = args.plan.trim();
      // Checked before the comment is made: a card that is refused leaves nothing behind on the issue.
      const card = planCard(found.number, { question: args.question, options: args.options, reason: args.recommended_because }, { mayBuildNothing: investigating });
      const facts = planFacts({ outcome: args.outcome, changes: args.changes, you_will_see: args.you_will_see, pull: args.pull, size: args.size });
      const claims = planClaims(args.claims);
      // A step of an issue with a go (#7017) says whether it raises a decision that go did not settle: asked before anything is posted.
      const go = investigating ? null : await goAbove(context.db, found.number);
      if (go && args.new_decision === undefined) throw new NotValid(`#${go.issue} above this issue has a go from ${go.byLogin}, so say whether this plan raises a new decision. ${NEW_DECISION_RULE}`);
      // With no claims sent, whether the brief had a table to check: read before posting, and never a reason to refuse.
      const missing = claims.length ? false : await briefHolds(context, found);
      await acts.comment(context.asker, found.number, claims.length ? `${PLAN_HEADING}\n\n${claimsTable(claims)}\n\n${words}` : `${PLAN_HEADING}\n\n${words}`);
      context.commented(found.number);
      // The words are kept here too: a yes is to this text, not to whatever comment says it is a plan.
      const plan = await desk.planPosted(found.number, words, { githubId: context.caller.githubId, login: context.caller.login, label: context.caller.label, session: context.session?.id ?? null }, card, args.depth ?? "standard");
      // The plan, its comment and its card are made; a failure here leaves the card in the layout without them, so the
      // post is not reported as failed (a second post would make a second plan).
      const factsKept = await describePlanCard(context.db, plan, facts).then(
        () => true,
        () => false,
      );
      const claimsKept = await describePlanClaims(context.db, plan, claims, missing).then(
        () => true,
        () => false,
      );
      // The plan is posted: from here a failure is said in the answer, never thrown, since a second post would make a second plan.
      const saidKept =
        args.files_steps !== undefined || (go && args.new_decision !== undefined)
          ? await context.db.query("update console.agent_plans set files_steps = $2, new_decision = $3 where id = $1", [plan, args.files_steps ?? null, go ? (args.new_decision ?? null) : null]).then(
              () => true,
              () => false,
            )
          : true;
      const onGo = go && args.new_decision === false && !found.labels.includes("incident") ? await buildOnGo(context, go, plan) : null;
      return {
        issue: found.number,
        plan,
        state: "waiting",
        depth: args.depth ?? "standard",
        card: { question: card.question, options: card.options.map((option) => option.label) },
        ...(factsKept ? {} : { facts_kept: false, facts_note: "The card was posted without its outcome, changes and size: they could not be stored. Its question and options show." }),
        ...(claims.length ? { claims: claims.length, refuted: claims.filter((row) => row.verdict === "REFUTED").map((row) => row.n) } : {}),
        ...(missing ? { claims_missing: true, claims_note: 'The issue\'s brief has a claims table and this plan sent no "claims", so its card says so. Nothing else changes.' } : {}),
        ...(claimsKept ? {} : { claims_kept: false, claims_kept_note: "The claims are in the comment, but could not be stored on the card or for get_plan." }),
        ...(onGo ? { go: onGo } : {}),
        ...(saidKept ? {} : { steps_kept: false, steps_note: '"files_steps" and "new_decision" could not be stored, so a yes to this plan gives no go. The plan and its card were posted.' }),
        next:
          onGo?.used === true
            ? `Its build was started on ${go?.byLogin ?? "the"}'s go of #${go?.issue ?? ""}, with no card. Check in as waiting_for_review and stop. Do not start the build yourself.`
            : 'Call report with kind "plan" so whoever briefed you is told, then check in as waiting_for_review and stop. Do not start the build yourself.',
      };
    },
  }),
  tool({
    name: "get_plan",
    title: "Read a plan",
    description:
      "One plan by its number, with its words as the console keeps them: who posted it, on which issue, and whether it waits for a yes, was built or was replaced. For an agent started to build, this text is the plan a person said yes to, and the only one. A comment on the issue is not. `claims` is what the plan found of its brief's claims, ahead of its words (`claims_missing` when the brief had a claims table and the plan sent none). `card` is the question the plan was posted with and how a person answered it, and its `note` says what of that is part of the yes.",
    writes: false,
    input: { plan: { type: "integer", description: "The plan's number, from the start's payload or list_accounts.", min: 1 } },
    async run(context, args) {
      const plan = await starts(context).plan(args.plan);
      if (!plan) throw new NotValid(`There is no plan ${args.plan}.`);
      const card = await context.cards?.forPlan(plan.id);
      return {
        plan: plan.id,
        issue: plan.issue,
        title: plan.title,
        by: plan.byLabel,
        person: plan.byLogin,
        posted: plan.postedAt.toISOString(),
        state: plan.state,
        // The depth it recommends for its build (#7010).
        depth: plan.depth,
        // What the plan found of its brief's claims (#7617), ahead of its words; claims_missing when its brief had a table it sent none for.
        ...(card?.claims.length ? { claims: card.claims } : {}),
        ...(card?.claimsMissing && !card.claims.length ? { claims_missing: true } : {}),
        text: plan.body,
        ...(card ? { card: { card: card.id, question: card.question, ...answerOf(card), answered_by: card.answeredBy, answered_at: card.answeredAt?.toISOString() ?? null, ...relayOf(card), started_the_build: startedTheBuild(card), note: cardNote(card, plan.state) } } : {}),
        // What became of it since (journeys.ts); null for a plan posted moments ago, before its journey was worked out.
        journey: await journeyOfPlan(context.db, plan.id).then((journey) => (journey ? journeyAnswer(journey) : null)),
      };
    },
  }),
  tool({
    name: "list_journeys",
    title: "What became of each plan",
    description:
      `Every plan's journey, newest plan first (at most ${JOURNEYS_MOST}): when it was approved and by whom, each build start in whatever account it ran, its pull requests ("Fixes", "Part of", or the build's own branch for a stacked one), and where it stands: ` +
      `${JOURNEY_STAGES.join(", ")}, or, once it stopped short of a merge, an end: ${JOURNEY_ENDS.join(", ")}. A rebuild after a dead account is the same journey. ` +
      'Give "end" to list, for example, every plan whose build ended without a pull request; "none" keeps the ones still going.',
    writes: false,
    input: {
      stage: { type: "string", description: "Only journeys at this stage.", enum: JOURNEY_STAGES, optional: true },
      end: { type: "string", description: 'Only journeys that ended this way, or "none" for the ones still going.', enum: [...JOURNEY_ENDS, "none"] as const, optional: true },
      since: { type: "string", description: "Only plans posted at or after this time, ISO 8601 (2026-12-01T00:00:00Z).", max: 40, optional: true },
    },
    async run(context, args) {
      const since = args.since === undefined ? undefined : new Date(args.since);
      if (since && Number.isNaN(since.getTime())) throw new NotValid(`"since" is not a time: ${args.since}. Give it as ISO 8601, such as 2026-12-01T00:00:00Z.`);
      const journeys = await listJourneys(context.db, { stage: args.stage, end: args.end, since });
      return { journeys: journeys.map(journeyAnswer), most: JOURNEYS_MOST };
    },
  }),
  tool({
    name: "report",
    keyed: true,
    title: "Report back on an issue",
    description:
      'Report back on an issue in one call, in the shape docs/guides/agent-handoff.md § Reporting back gives (#7617): kind plan, question, pr, done or stopped, a one-sentence status, the claims whose verdict changed, what changed (a pull request link, or left out for "nothing yet"), the checks run with their results, what needs a person (the exact ask, and whether only the owner can answer), what the brief left unclear, and "details" for what was tried and the options. ' +
      "It writes the issue comment (the full report; for kind plan, post_plan's comment already is the report, so none is written), sends one line to the connection that started this session (the one that briefed you; when a person started it the answer says nobody was told, and you send_message whoever briefed you yourself), and posts one line to the Hub channel the issue's epic maps to, the general developer channel when it has none, while the Hub is on (it is off for now, #7172, and the answer says so). " +
      "Use it instead of add_comment and send_message when your state changes: a plan (after post_plan), a question for a person, a pull request open and green, or done or stopped. Never to narrate progress. Every line passes the secret check: a token-shaped value is refused and nothing is written.",
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue the report is on.", min: 1 },
      kind: { type: "string", description: "plan: a plan was posted with post_plan (no second comment is written). question: you are blocked or asking. pr: your pull request is open and green. done: the work is done. stopped: you stopped short of it, and status says why.", enum: REPORT_KINDS },
      status: { type: "string", description: "One sentence: where it stands.", max: STATUS_MOST },
      claims: {
        type: "list",
        description: "The brief's claims whose verdict changed since the plan, by their number in the brief: CONFIRMED, REFUTED or UNCHECKED, with one line of evidence.",
        most: CLAIMS_MOST,
        optional: true,
        of: {
          n: { type: "integer", description: "The row's number in the brief's table.", min: 1, max: 99 },
          verdict: { type: "string", description: "CONFIRMED, REFUTED or UNCHECKED.", enum: CLAIM_VERDICTS },
          evidence: { type: "string", description: "One line of evidence.", max: EVIDENCE_MOST },
        },
      },
      changed: { type: "string", description: 'The pull request link, or what changed. Left out, the report says "nothing yet".', max: LINE_MOST, optional: true },
      checks_run: { type: "strings", description: 'Each check run and its result, one line each: "npm run test -w apps/console → 1,204 passed".', most: CHECKS_MOST, max: CHECK_MOST, optional: true },
      needs_a_person: { type: "string", description: "The exact ask, and whether only the owner can answer. Left out, the report says none.", max: LINE_MOST, optional: true },
      brief_gaps: { type: "string", description: "What the brief left unclear or missing. Left out, the report says none.", max: LINE_MOST, optional: true },
      details: { type: "string", description: "Markdown under the report's lines, on several lines: for a question, what was tried and the options; for done or stopped, what the next agent needs.", max: DETAILS_MOST, optional: true },
    },
    about: "issue",
    async run(context, args) {
      // Every part is checked before the comment: a refused report leaves nothing behind.
      const report = readReport({ kind: args.kind, status: args.status, claims: args.claims, changed: args.changed, checks_run: args.checks_run, needs_a_person: args.needs_a_person, brief_gaps: args.brief_gaps, details: args.details });
      const found = await target(context, args.issue);
      if (found.isPull) throw new NotValid(`#${found.number} is a pull request. Report on the issue it closes.`);
      // A plan's comment is post_plan's, opening with its claims: a second one would only repeat it (agent-handoff.md § Reporting back).
      const comment = args.kind !== "plan";
      if (comment) {
        const acts = await writer(context);
        await acts.comment(context.asker, found.number, reportComment(found.number, report));
        context.commented(found.number);
      } else notWhileStarting(await context.writing());
      // The comment is the record: from here nothing is thrown, since a second report would make a second comment.
      const url = githubUrl(found.number, false);
      const writerNow = { ...writerOf(context.caller, context.session?.id ?? null), connectionId: context.caller.connectionId, label: context.caller.label };
      const sent = await sendOnward(context.db, writerNow, { issue: found.number, epic: found.epic?.number ?? null, url, report }, context.now).catch(() => ({
        inbox: { sent: false as const, why: "Not sent: the console failed after the comment was written." },
        hub: { posted: false as const, why: "Not posted: the console failed after the comment was written." },
      }));
      return {
        issue: found.number,
        kind: args.kind,
        comment,
        url,
        inbox: sent.inbox,
        hub: sent.hub.posted ? sent.hub : sent.hub.why,
        next: args.kind === "done" || args.kind === "stopped" ? 'Check in with state "done" and stop.' : args.kind === "pr" ? 'Check in as "waiting_for_review".' : args.kind === "plan" ? 'Check in as "waiting_for_review" and stop.' : 'Check in as "blocked" with a note naming what you wait for.',
      };
    },
  }),
  tool({
    name: "report_gap",
    title: "Say what you could not reach",
    description:
      "Call this the moment something you need is not there: a connector is missing, a call is denied, a host is refused, a tool or command is not installed, a secret is not set, or a repository is out of reach. Call it before you work around it or stop. The console shows the account's person one flag for it (the same gap from many sessions is one flag), naming where it is put right, so it does not go unheard. Name the thing, never a secret's value.",
    writes: true,
    input: {
      kind: { type: "string", description: "What is missing: a connector, a permission, a network host, a tool or command, a secret, or a repository.", enum: GAP_KINDS },
      what: { type: "string", description: 'Its short name: "Sentry", "api.example.com", "gh", "SENTRY_AUTH_TOKEN", "frapplive/other-repo". A name, never a token or a value.', max: WHAT_MOST },
      needed_for: { type: "string", description: "One line on what you needed it for.", max: NEEDED_FOR_MOST },
      could_go_on: { type: "boolean", description: "True when you can carry on without it (more slowly, or with less proof); false when it stops you." },
      issue: { type: "integer", description: "The issue it was needed for. Left out, the issue this session checked in on.", min: 1, optional: true },
    },
    about: "issue",
    async run(context, args) {
      // An issue the copy does not hold would be a dead link on every page that shows the gap.
      if (args.issue !== undefined) await target(context, args.issue);
      const issue = args.issue ?? context.session?.workingOn ?? null;
      const { gap, already } = await reportGap(
        context.db,
        { githubId: context.caller.githubId, login: context.caller.login, label: context.caller.label },
        { kind: args.kind, what: args.what, neededFor: args.needed_for, couldGoOn: args.could_go_on, issue },
        context.now,
      );
      // Not a family the owner switched off for this person: they could not use it.
      const served = servedBy(gap.what, await switchedOff(context.db, context.caller.githubId));
      const covered = readToolFor({ kind: args.kind, what: args.what, neededFor: args.needed_for }, Boolean(context.staging?.()));
      return {
        reported: true,
        ...(covered ? { use_instead: covered.tool, use_instead_why: covered.say } : {}),
        gap: gap.id,
        reports: gap.reports,
        already_flagged: already,
        person_sees: gapSentence(gap),
        fixed_in: fixPlace(gap.kind),
        // What the console already serves (#7762): read it through these tools instead of waiting on the grant.
        ...(served ? { use_instead: served, served: servedWords(served) } : {}),
        waits_on: waitsOn(gap.kind) === "owner" ? "the owner" : `${context.caller.login}, whose account it is`,
        next:
          (args.could_go_on
            ? "Carry on without it, and say in your pull request or report what you could not check because of it."
            : 'Keep building whatever does not depend on it; if nothing is left, check in as "blocked" with a note naming it, and stop.') +
          (waitsOn(gap.kind) === "owner" ? " Only the owner can grant this, so also file it as a [human] issue for the owner, as AGENTS.md's file-follow-up says." : ""),
      };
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
