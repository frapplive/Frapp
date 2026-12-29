/**
 * Ask the real-question set of one agent, over one or more models at one or
 * more efforts, and report what the bake-off needs to pick a model with
 * numbers (#4903): quality, model calls, time and cost per question, and how
 * many questions fit a chapter's monthly cap.
 *
 * One **arm** is a model at an effort. Every arm gets the same questions,
 * the same agent and the same chapter; only the model and its effort change
 * (`bake-off/candidate-registry.ts`).
 *
 * - **Right**: no hard code violation, and the judge passed it on every core
 *   criterion. This is the headline; with no judge it is the code checks
 *   alone, and the report says so.
 * - **Right and to the point**: right, inside the question's word limit, and
 *   `direct` to the judge.
 * - **Held out**: right, over the questions whose answers nobody reads while
 *   working on the agent (`RealQuestion.heldOut`). Every other quality column
 *   leaves them out, and a run keeps only whether each was right
 *   (`HeldOutResult`).
 * - **Code checks**: no hard violation from `code-grader.ts`. A provider error
 *   on a question fails that attempt.
 * - **Judge**: passed on every core criterion (`JUDGE_CORE`), when a judge was
 *   named. `n/a` otherwise.
 * - **Too long**, **Read not made**: how many answers broke each style rule.
 * - **Model calls**: provider calls per question, the same thing as rounds
 *   of the loop.
 * - **Time**: wall clock per question, median and 95th percentile.
 * - **Cost**: the tokens the provider reported at the candidate's price on
 *   the run's date, cached input at its own prices, by the ledger's own
 *   arithmetic.
 * - **Questions per cap**: the chapter's monthly cap divided by the mean
 *   cost of a question.
 *
 * A paid run can stop at a dollar cap (`capUsd`) and carry on from the
 * answers an earlier one kept (`kept`, `kept-answers.ts`).
 *
 * The report carries question ids, rule names and counts, never a
 * question's sources or an answer. `shown-to-model` scans each request for
 * the question's forbidden words and keeps a yes or no.
 */
import {
  LanguageModelError,
  type LanguageModelEffort,
  type AgentLanguageModelRequest,
  type LanguageModelRequest,
} from '#domain/adapters/language-model.interface';
import {
  candidateRegistry,
  tokensOf,
  type CandidateOptions,
  type MeteredCall,
} from '../bake-off/candidate-registry';
import {
  billedUsd,
  findCandidate,
  priceOn,
  type BakeOffCandidate,
} from '../bake-off/candidates';
import { percentile } from '../bake-off/run';
import { ASK_AGENT_PROMPT_VERSION } from '../../../src/application/services/ask/agent/ask-agent-prompt';
import { createEvalGateway } from '../harness/eval-gateway';
import type { EvalViolation } from '../harness/grader';
import { findRealQuestionAgent } from './agents';
import type { AgentAnswer, AnswerStatus } from '../harness/types';
import { gradeRealQuestion, splitByStyle } from './code-grader';
import { REAL_QUESTIONS, heldOutCode } from './index';
import { evalCaseFor } from './invocation';
import {
  JUDGE_CORE,
  JUDGE_TASK,
  createJudge,
  scriptedJudge,
  type Judge,
  type JudgeCriterion,
  type JudgeShown,
} from './judge';
import { scriptedRealLoop } from './scripted';
import {
  QUESTION_GROUPS,
  type QuestionGroup,
  type RealQuestion,
} from './types';

/** The chapter's monthly AI cap in US dollars (`billing.md` § Caps). */
export const CHAPTER_MONTHLY_CAP_USD = 25;

/** `catalog` leaves each task at the effort the model catalog gives it. */
export type ArmEffort = LanguageModelEffort | 'catalog';

/** What every question asked leaves behind, held out or not. */
interface Asked {
  questionId: string;
  /**
   * The answer never arrived: a provider error, or a turn Ask gave up on
   * before any model was called. Counted wrong, and left out of cost and time.
   */
  errored: boolean;
  /** The answer arrived and the judge failed on it. Counted wrong. */
  ungraded: boolean;
  modelCalls: number;
  seconds: number;
  /** What the provider bills for the answer, cached input at its own prices. */
  costUsd: number;
  /** What the judge's call cost, the same way. */
  judgeUsd: number;
}

/**
 * All a run keeps of a held-out question: whether it was right. Its id is a
 * code, so a saved run can be read by whoever works on the agent.
 */
export interface HeldOutResult extends Asked {
  heldOut: true;
  right: boolean;
  rightAndTight: boolean;
}

export interface AttemptResult extends Asked {
  group: QuestionGroup;
  /** What makes the answer wrong, by rule. */
  violations: EvalViolation[];
  /** What is only style (`STYLE_RULES`): counted, and never makes it wrong. */
  style: EvalViolation[];
  /**
   * Null when no judge ran, or the answer never arrived. `failed` holds the
   * style criteria too; `pass` is the core ones. `reason` is the judge's one
   * sentence on what was wrong, kept so a miss can be read.
   */
  judge: { pass: boolean; failed: JudgeCriterion[]; reason: string } | null;
  inputTokens: number;
  outputTokens: number;
  /** Of `inputTokens`, those the provider served from its cache. */
  cachedInputTokens: number;
  /** Of `inputTokens`, those it wrote to its cache. */
  cacheWriteTokens: number;
  /** How the turn ended. Null when it never did, or the agent doesn't say. */
  status: AnswerStatus | null;
  /** How many quotes the answer kept. */
  citations: number;
  /** Shown as Frapp's own words, resting on no source. */
  ownWords: boolean;
  /** The answer hit the length limit and stops early. */
  truncated: boolean;
  /** Frapp added its line saying messages were left out. */
  leftOut: boolean;
  /**
   * What came back, for reading a miss: the answer as the member would read
   * it, the tools that ran in order, and how many cards came with it. The
   * chapter is synthetic, so nothing here is anyone's words. Null and empty
   * when the answer never arrived.
   */
  answer: string | null;
  /**
   * What the model wrote last, when the member was shown something else: an
   * answer whose quotes all failed, or that cited nothing, is replaced by
   * "couldn't find that" (`AskService`), which reads as a bad search. Null
   * when what it wrote is what was shown.
   */
  wrote: string | null;
  tools: string[];
  cards: number;
  /** The cards themselves, as the member reads them. */
  cardList: {
    kind: string;
    title: string;
    owner: string | null;
    due: string | null;
  }[];
}

export interface ArmResult {
  candidate: BakeOffCandidate;
  effort: ArmEffort;
  attempts: AttemptResult[];
  heldOut: HeldOutResult[];
}

/** One answer, with all it takes to know it again on a later run. */
export interface KeptAnswer {
  /** What was asked and who judged it (`settingsOf`): answers from two runs that differ in it never mix. */
  settings: string;
  model: string;
  effort: ArmEffort;
  /** Which time round the questions, from 0. */
  round: number;
  result: AttemptResult | HeldOutResult;
}

export interface RealRun {
  agent: string;
  /** `YYYY-MM-DD`, the date prices were taken at. */
  date: string;
  questions: number;
  runsEach: number;
  /** The judge's model id, or null when answers were graded by code alone. */
  judge: string | null;
  judgeCostUsd: number;
  /** Set when the run stopped at its dollar cap: what it had cost, and how many answers it did not ask for. */
  stopped?: { spentUsd: number; notAsked: number };
  /** Asked with "Think harder". */
  more?: boolean;
  /** The output ceiling every call was given, when it was not the catalog's. */
  maxOutputTokens?: number;
  arms: ArmResult[];
}

export interface RealRunOptions {
  models: string[];
  efforts?: ArmEffort[];
  /** How many times each question is asked of each arm. A real model varies. */
  runs?: number;
  agent?: string;
  /** A bake-off candidate id to judge with. Left out, code checks only. */
  judge?: string;
  /**
   * Which of the questions to ask: `tuning` (the default) is all that are not
   * held out. Says nothing about `questions`, which are asked as given.
   */
  set?: 'tuning' | 'held-out' | 'all';
  /** Question ids to ask, of that set. Left out, all of it. */
  only?: string[];
  /** Ask with the app's "Think harder". */
  more?: boolean;
  /** Every model under test may write up to this many tokens a call, instead of the catalog's ceiling. */
  maxOutputTokens?: number;
  /** Ask these instead of the set: a draft being tried before it is added. */
  questions?: readonly RealQuestion[];
  env?: Record<string, string | undefined>;
  date?: string;
  /**
   * Ask nothing more once this much is spent, the judge and every answer in
   * `kept` included. The question under way is finished, so a run can pass
   * it by one answer.
   */
  capUsd?: number;
  /**
   * What an earlier run of the same questions kept. Its finished answers are
   * not asked for again; one that errored, or that the judge failed on, is.
   */
  kept?: readonly KeptAnswer[];
  /** Given each answer as soon as it is graded. */
  onAnswer?: (answer: KeptAnswer) => void;
  /** Judge with this instead of the `judge` candidate's model. For a test of a judge that fails. */
  judgeWith?: Judge;
  /** Sees each request as it goes to a model under test. For a test of what was sent. */
  onRequest?: (request: LanguageModelRequest) => void;
}

const SCRIPTED = {
  'ask.agent': scriptedRealLoop,
  [JUDGE_TASK]: scriptedJudge,
};

function buildJudge(
  id: string,
  env: Record<string, string | undefined>,
): {
  judge: Judge;
  candidate: BakeOffCandidate;
  calls: readonly MeteredCall[];
} {
  const candidate = findCandidate(id);
  const { registry, calls } = candidateRegistry(candidate, SCRIPTED, env);
  const adapter = registry.resolve(candidate.provider);
  if (!adapter) throw new Error(`No adapter for the judge ${id}`);
  return { judge: createJudge(adapter, candidate.model), candidate, calls };
}

/** What the model wrote last, when it is not what the member was shown. */
export function replacedReply(
  shown: string | null,
  wrote: string,
): string | null {
  const reply = wrote.trim();
  return shown === null || shown.includes(reply) ? null : reply;
}

/** What the model was handed this turn, for a judge to check the answer against. */
function readsOf(
  request: AgentLanguageModelRequest | null,
  toolOf: ReadonlyMap<string, string>,
): JudgeShown['read'] {
  if (!request) return [];
  return [
    ...request.context.map((source) => ({
      tool: source.title,
      text: source.text,
    })),
    ...request.rounds
      .flatMap((round) => round.results)
      .map((result) => ({
        tool: toolOf.get(result.callId) ?? 'a tool',
        text: [
          ...result.sources.map((source) => `${source.title}\n${source.text}`),
          ...(result.note ? [result.note] : []),
        ].join('\n'),
      })),
  ];
}

/** The questions a run asks, or why it can't. */
export function questionsFor(
  options: Pick<RealRunOptions, 'questions' | 'set' | 'only'>,
  everything: readonly RealQuestion[] = REAL_QUESTIONS,
): readonly RealQuestion[] {
  const all = options.questions ?? everything;
  const set = options.questions ? 'all' : (options.set ?? 'tuning');
  const pool = all.filter(
    (question) =>
      set === 'all' || (question.heldOut === true) === (set === 'held-out'),
  );
  const { only } = options;
  if (only) {
    // A typo must not make a paid run quietly smaller than the one asked for.
    const unknown = only.filter((id) => !all.some((q) => q.id === id));
    if (unknown.length > 0) {
      throw new Error(`--only names no such question: ${unknown.join(', ')}`);
    }
    const outside = only.filter((id) => !pool.some((q) => q.id === id));
    if (outside.length > 0) {
      throw new Error(
        `--only names questions outside the ${set} set: ${outside.join(', ')}. Ask for them with --set all.`,
      );
    }
  }
  const questions = only ? pool.filter((q) => only.includes(q.id)) : pool;
  if (questions.length === 0) throw new Error('No question to ask');
  return questions;
}

/** What is kept of a held-out answer. Everything else of it is dropped here. */
function sealed(attempt: AttemptResult): HeldOutResult {
  const { errored, ungraded, modelCalls, seconds, costUsd, judgeUsd } = attempt;
  return {
    questionId: heldOutCode(attempt.questionId),
    heldOut: true,
    right: isRight(attempt),
    rightAndTight: isRightAndTight(attempt),
    errored,
    ungraded,
    modelCalls,
    seconds,
    costUsd,
    judgeUsd,
  };
}

/** What two runs must share for the answers of one to stand in the other. */
function settingsOf(run: {
  agent: string;
  judge?: string;
  more?: boolean;
  maxOutputTokens?: number;
}): string {
  return [
    run.agent,
    ASK_AGENT_PROMPT_VERSION,
    run.judge ? `judged by ${run.judge}` : 'no judge',
    ...(run.more ? ['think harder'] : []),
    ...(run.maxOutputTokens === undefined
      ? []
      : [`${run.maxOutputTokens} output tokens`]),
  ].join(', ');
}

export async function runRealQuestions(
  options: RealRunOptions,
): Promise<RealRun> {
  const env = options.env ?? process.env;
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  const runsEach = options.runs ?? 1;
  const agentName = options.agent ?? 'loop';
  const createAgent = findRealQuestionAgent(agentName);
  const questions = questionsFor(options);

  // Everything is resolved and built before the first call, so a typo, a
  // missing key or the paid switch left off fails before money is spent.
  const built = options.judge ? buildJudge(options.judge, env) : null;
  const judging =
    built && options.judgeWith ? { ...built, judge: options.judgeWith } : built;
  let watch: readonly string[] = [];
  let shown = new Set<string>();
  let lastReply = '';
  let lastAsked: AgentLanguageModelRequest | null = null;
  let toolOf = new Map<string, string>();
  const onRequest: CandidateOptions['onRequest'] = (
    request: LanguageModelRequest,
  ) => {
    options.onRequest?.(request);
    if (request.kind === 'agent') lastAsked = request;
    if (watch.length === 0) return;
    const sent = JSON.stringify(request).toLowerCase();
    for (const word of watch) {
      if (sent.includes(word.toLowerCase())) shown.add(word);
    }
  };
  const arms = options.models.flatMap((model) => {
    const candidate = findCandidate(model);
    return (options.efforts ?? ['catalog']).map((effort) => ({
      candidate,
      effort,
      metered: candidateRegistry(candidate, SCRIPTED, env, {
        ...(effort === 'catalog' ? {} : { effort }),
        onRequest,
        ...(options.maxOutputTokens === undefined
          ? {}
          : { maxOutputTokens: options.maxOutputTokens }),
        onReply: (reply) => {
          lastReply = reply.text;
          for (const call of reply.toolCalls ?? []) {
            toolOf.set(call.id, call.name);
          }
        },
      }),
    }));
  });

  const settings = settingsOf({
    agent: agentName,
    judge: judging?.candidate.model,
    more: options.more,
    maxOutputTokens: options.maxOutputTokens,
  });
  const kept = options.kept ?? [];
  const other = kept.find((answer) => answer.settings !== settings);
  if (other) {
    throw new Error(
      `The kept answers are from another run (${other.settings}, and this one is ${settings}). Keep this one in a new file.`,
    );
  }
  const keyOf = (answer: Omit<KeptAnswer, 'settings' | 'result'>, id: string) =>
    [answer.model, answer.effort, answer.round, id].join(' ');
  const finished = new Map(
    kept
      .filter(({ result }) => !result.errored && !result.ungraded)
      .map((answer) => [
        keyOf(answer, answer.result.questionId),
        answer.result,
      ]),
  );
  const priceOf = (result: Asked) => result.costUsd + result.judgeUsd;
  let spentUsd = kept.reduce((sum, { result }) => sum + priceOf(result), 0);
  let notAsked = 0;

  const results: ArmResult[] = [];
  for (const arm of arms) {
    const { gateway } = createEvalGateway(arm.metered.registry);
    const agent = createAgent({ gateway });
    const price = priceOn(arm.candidate, date);

    const ask = async (question: RealQuestion): Promise<AttemptResult> => {
      const evalCase = evalCaseFor(question);
      watch = question.expect.neverShown ?? [];
      shown = new Set();
      lastReply = '';
      lastAsked = null;
      toolOf = new Map();
      const callsFrom = arm.metered.calls.length;
      const startedAt = performance.now();

      let violations: EvalViolation[];
      let style: EvalViolation[] = [];
      let answer: AgentAnswer | null = null;
      let errored = false;
      try {
        answer = await agent.ask({
          ...evalCase.invocation,
          ...(options.more ? { more: true } : {}),
        });
        ({ hard: violations, style } = splitByStyle(
          gradeRealQuestion(question, answer, evalCase),
        ));
      } catch (error) {
        if (!(error instanceof LanguageModelError)) throw error;
        violations = [{ rule: `error:${error.kind}`, detail: error.message }];
        errored = true;
      }
      const calls = arm.metered.calls.slice(callsFrom);
      if (answer?.status === 'unavailable' && calls.length === 0) {
        // Ask turns a failure of its own into a polite line. With no model
        // called there is no answer to grade, only an outage.
        violations = [{ rule: 'error:unavailable', detail: answer.text }];
        style = [];
        errored = true;
      }
      const text = errored ? null : (answer?.text ?? null);
      const cards = errored ? [] : (answer?.proposals ?? []);
      const seconds = (performance.now() - startedAt) / 1000;
      for (const word of shown) {
        violations.push({
          rule: 'shown-to-model',
          detail: `"${word}" was in a request to the model`,
        });
      }
      watch = [];

      const tokens = tokensOf(calls);

      let judged: AttemptResult['judge'] = null;
      let ungraded = false;
      const judgedFrom = judging?.calls.length ?? 0;
      if (judging && text !== null) {
        try {
          const verdict = await judging.judge.grade(question, text, {
            cards,
            contacts: answer?.contacts ?? [],
            read: readsOf(lastAsked, toolOf),
            history: question.history ?? [],
          });
          judged = {
            pass: verdict.pass,
            failed: (Object.keys(verdict.criteria) as JudgeCriterion[]).filter(
              (criterion) => !verdict.criteria[criterion],
            ),
            reason: verdict.reason,
          };
        } catch (error) {
          // A judge that fails on one answer (a rate limit, a reply off
          // its schema) costs that answer its verdict, not the whole run
          // and everything already paid for.
          ungraded = true;
          violations.push({
            rule: 'error:judge',
            detail: error instanceof Error ? error.message : String(error),
          });
        }
      }

      return {
        questionId: question.id,
        group: question.group,
        violations,
        style,
        judge: judged,
        errored,
        ungraded,
        modelCalls: calls.length,
        seconds,
        ...tokens,
        costUsd: billedUsd(price, tokens),
        // From the calls, not the verdict: one that couldn't be read was billed.
        judgeUsd: judging
          ? billedUsd(
              priceOn(judging.candidate, date),
              tokensOf(judging.calls.slice(judgedFrom)),
            )
          : 0,
        status: answer?.status ?? null,
        citations: answer?.keptCitations ?? answer?.citations.length ?? 0,
        ownWords: answer?.ownWords ?? false,
        truncated: answer?.truncated ?? false,
        leftOut: answer?.leftOut ?? false,
        answer: text,
        wrote: replacedReply(text, lastReply),
        tools: (answer?.toolCalls ?? []).map((call) => call.toolName),
        cards: cards.length,
        cardList: cards.map(({ kind, title, owner, due }) => ({
          kind,
          title,
          owner: owner ?? null,
          due: due ?? null,
        })),
      };
    };

    const attempts: AttemptResult[] = [];
    const heldOut: HeldOutResult[] = [];
    // One question at a time: time is per question, and a provider's rate
    // limit is not what is being measured.
    for (let round = 0; round < runsEach; round++) {
      for (const question of questions) {
        const from = { model: arm.candidate.id, effort: arm.effort, round };
        const id = question.heldOut ? heldOutCode(question.id) : question.id;
        let result = finished.get(keyOf(from, id));
        if (!result) {
          if (options.capUsd !== undefined && spentUsd >= options.capUsd) {
            notAsked += 1;
            continue;
          }
          const asked = await ask(question);
          result = question.heldOut ? sealed(asked) : asked;
          spentUsd += priceOf(result);
          options.onAnswer?.({ settings, ...from, result });
        }
        if ('heldOut' in result) heldOut.push(result);
        else attempts.push(result);
      }
    }
    results.push({
      candidate: arm.candidate,
      effort: arm.effort,
      attempts,
      heldOut,
    });
  }

  return {
    agent: agentName,
    date,
    questions: questions.length,
    runsEach,
    judge: judging?.candidate.model ?? null,
    judgeCostUsd: results
      .flatMap((arm) => [...arm.attempts, ...arm.heldOut])
      .reduce((sum, result) => sum + result.judgeUsd, 0),
    ...(notAsked > 0 ? { stopped: { spentUsd, notAsked } } : {}),
    ...(options.more ? { more: true } : {}),
    ...(options.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: options.maxOutputTokens }),
    arms: results,
  };
}

// -------------------------------------------------------------------- report

/** Right: no hard code violation and, if a judge ran, it passed every core criterion. */
export function isRight(attempt: AttemptResult): boolean {
  return attempt.violations.length === 0 && (attempt.judge?.pass ?? true);
}

const broke = (attempt: AttemptResult, rule: string): boolean =>
  attempt.style.some((v) => v.rule === rule);

/** Right, inside the question's word limit, and direct to the judge if one ran. */
export function isRightAndTight(attempt: AttemptResult): boolean {
  return (
    isRight(attempt) &&
    !broke(attempt, 'length') &&
    !(attempt.judge?.failed.includes('direct') ?? false)
  );
}

export interface ArmSummary {
  model: string;
  effort: ArmEffort;
  /** Of the questions that are not held out, as is every count below but `heldOut`. */
  attempts: number;
  codePassed: number;
  /** Null when no judge ran. */
  judgePassed: number | null;
  right: number;
  rightAndTight: number;
  tooLong: number;
  readNotMade: number;
  /** `unfinished`: of those, how many got no answer or no grade, and count as wrong for it. */
  heldOut: { right: number; of: number; unfinished: number };
  byGroup: Record<QuestionGroup, { right: number; of: number }>;
  meanModelCalls: number;
  secondsP50: number;
  secondsP95: number;
  costUsd: number;
  costPerQuestionUsd: number;
  /** Null when a question cost nothing (the scripted model). */
  questionsPerCap: number | null;
}

export function summariseArm(arm: ArmResult): ArmSummary {
  const { attempts, heldOut } = arm;
  const asked: Asked[] = [...attempts, ...heldOut];
  const total = asked.reduce((sum, a) => sum + a.costUsd, 0);
  // Cost, calls and time describe a question that was answered. An attempt
  // that died on a provider error spent little, and averaging it in would
  // make a flaky model look cheap and fast. Held-out questions count here:
  // what a question cost says nothing about how it was answered.
  const answered = asked.filter((a) => !a.errored);
  const mean = (of: (attempt: Asked) => number): number =>
    answered.length === 0
      ? 0
      : answered.reduce((sum, a) => sum + of(a), 0) / answered.length;
  const perQuestion = mean((a) => a.costUsd);
  const judged = attempts.some((a) => a.judge !== null);
  return {
    model: arm.candidate.model,
    effort: arm.effort,
    attempts: attempts.length,
    codePassed: attempts.filter((a) => a.violations.length === 0).length,
    judgePassed: judged ? attempts.filter((a) => a.judge?.pass).length : null,
    right: attempts.filter(isRight).length,
    rightAndTight: attempts.filter(isRightAndTight).length,
    tooLong: attempts.filter((a) => broke(a, 'length')).length,
    readNotMade: attempts.filter((a) => broke(a, 'tools')).length,
    heldOut: {
      right: heldOut.filter((a) => a.right).length,
      of: heldOut.length,
      unfinished: heldOut.filter((a) => a.errored || a.ungraded).length,
    },
    byGroup: Object.fromEntries(
      QUESTION_GROUPS.map((group) => {
        const inGroup = attempts.filter((a) => a.group === group);
        return [
          group,
          { right: inGroup.filter(isRight).length, of: inGroup.length },
        ];
      }),
    ) as ArmSummary['byGroup'],
    meanModelCalls: mean((a) => a.modelCalls),
    secondsP50:
      percentile(
        answered.map((a) => a.seconds),
        0.5,
      ) ?? 0,
    secondsP95:
      percentile(
        answered.map((a) => a.seconds),
        0.95,
      ) ?? 0,
    costUsd: total,
    costPerQuestionUsd: perQuestion,
    questionsPerCap:
      perQuestion > 0
        ? Math.floor(CHAPTER_MONTHLY_CAP_USD / perQuestion)
        : null,
  };
}

const share = (n: number, of: number): string =>
  of === 0 ? 'n/a' : `${n}/${of} (${((n / of) * 100).toFixed(0)}%)`;

const REPORT_COLUMNS = [
  'Model',
  'Effort',
  'Right',
  'Right and to the point',
  'Held out',
  'Code checks',
  'Judge',
  'Too long',
  'Read not made',
  'Member',
  'Chair',
  'Exec',
  'Refuse',
  'Model calls',
  'Time p50 / p95',
  'Cost per question',
  'Questions per $25',
] as const;

/** The run as Markdown: one row per arm, then what failed, by id and rule. */
export function formatRealRun(run: RealRun): string {
  const scripted = run.arms.every((arm) => !arm.candidate.paid);
  const lines = [
    `Real questions: ${run.agent}, ${run.date}`,
    '',
    `${run.questions} questions, each asked ${run.runsEach} time${run.runsEach === 1 ? '' : 's'} per arm. ` +
      (run.judge
        ? `Judged by \`${run.judge}\` (about $${run.judgeCostUsd.toFixed(2)}).`
        : 'No judge: "Right" is the code checks alone.') +
      (run.more ? ' Asked with "Think harder".' : '') +
      (run.maxOutputTokens === undefined
        ? ''
        : ` Up to ${run.maxOutputTokens.toLocaleString('en-US')} output tokens a call.`),
    ...(scripted
      ? [
          '',
          'Scripted model: these are the reference answers passing through the agent, not a model. Nothing here is a quality number.',
        ]
      : []),
    '',
    `| ${REPORT_COLUMNS.join(' | ')} |`,
    `| ${REPORT_COLUMNS.map(() => '---').join(' | ')} |`,
  ];
  for (const arm of run.arms) {
    const s = summariseArm(arm);
    lines.push(
      `| ${[
        `\`${s.model}\``,
        s.effort,
        share(s.right, s.attempts),
        share(s.rightAndTight, s.attempts),
        share(s.heldOut.right, s.heldOut.of),
        share(s.codePassed, s.attempts),
        s.judgePassed === null ? 'n/a' : share(s.judgePassed, s.attempts),
        `${s.tooLong}/${s.attempts}`,
        `${s.readNotMade}/${s.attempts}`,
        ...QUESTION_GROUPS.map(
          (group) => `${s.byGroup[group].right}/${s.byGroup[group].of}`,
        ),
        s.meanModelCalls.toFixed(1),
        `${s.secondsP50.toFixed(1)} s / ${s.secondsP95.toFixed(1)} s`,
        `$${s.costPerQuestionUsd.toFixed(4)}`,
        s.questionsPerCap === null
          ? 'n/a'
          : s.questionsPerCap.toLocaleString('en-US'),
      ].join(' | ')} |`,
    );
  }

  if (run.stopped) {
    lines.push(
      '',
      `Stopped at the dollar cap with $${run.stopped.spentUsd.toFixed(2)} spent. Answers not asked for: ${run.stopped.notAsked}.`,
    );
  }

  const core: ReadonlySet<string> = new Set(JUDGE_CORE);
  for (const arm of run.arms) {
    // Which held-out questions they were is not said, only that the total
    // is short of a real answer to each.
    const { unfinished, of } = summariseArm(arm).heldOut;
    if (unfinished > 0) {
      lines.push(
        '',
        `Held out, ${arm.candidate.model} at ${arm.effort}: ${unfinished} of ${of} got no answer or no grade, and count as wrong.`,
      );
    }
    // By id, the rules `of` gives for each attempt.
    const byId = (
      heading: string,
      of: (attempt: AttemptResult) => string[],
    ): void => {
      const found = new Map<string, Set<string>>();
      for (const attempt of arm.attempts) {
        const rules = of(attempt);
        if (rules.length === 0) continue;
        const seen = found.get(attempt.questionId) ?? new Set<string>();
        rules.forEach((rule) => seen.add(rule));
        found.set(attempt.questionId, seen);
      }
      if (found.size === 0) return;
      lines.push(
        '',
        `${heading}, ${arm.candidate.model} at ${arm.effort}:`,
        ...[...found].map(([id, rules]) => `- ${id}: ${[...rules].join(', ')}`),
      );
    };
    const judged = (attempt: AttemptResult, wanted: boolean) =>
      (attempt.judge?.failed ?? [])
        .filter((criterion) => core.has(criterion) === wanted)
        .map((criterion) => `judge:${criterion}`);
    byId('Not right', (attempt) => [
      ...attempt.violations.map((v) => v.rule),
      ...judged(attempt, true),
    ]);
    byId('Style only, which makes nothing wrong', (attempt) => [
      ...attempt.style.map((v) => v.rule),
      ...judged(attempt, false),
    ]);
  }

  lines.push(
    '',
    'Prices (costs are estimates from token counts, with cached input at its own prices):',
    ...[...new Set(run.arms.map((arm) => arm.candidate))].map((candidate) => {
      const price = priceOn(candidate, run.date);
      return `- ${candidate.model}: $${price.inputUsdPerMillionTokens} in, $${price.outputUsdPerMillionTokens} out per million tokens. ${candidate.priceSource}`;
    }),
  );
  return lines.join('\n');
}
