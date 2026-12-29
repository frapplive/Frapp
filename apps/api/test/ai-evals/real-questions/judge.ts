/**
 * The judge: a model that grades what code cannot (#4903). Code checks that
 * a fact is present; only a reader can say whether the answer was to the
 * question asked, or whether a reversed decision was given as current.
 *
 * The rubric is `judge-rubric.md`, sent word for word as the system prompt.
 * The judge sees the asker, where they asked from, the question, the earlier
 * turns, the notes on a right answer, the answer with its cards, and the
 * records the answer was written from. The notes say what is current and what
 * the answer needs. The records say whether a fact the notes don't mention
 * was read or made up, which nothing else here can.
 *
 * A judge is only as good as its agreement with a person. `judge-sample.ts`
 * is the hand-graded sample, and `judgeAgreement` scores a judge against
 * it. Run that before trusting a judged column (`README.md`, "The judge").
 *
 * The call goes straight to the model's adapter, not through the gateway:
 * the judge is not a feature of the product, has no catalog task, and no
 * member's consent or spend cap is behind it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type {
  ILanguageModel,
  LanguageModelEffort,
  LanguageModelRequest,
  LanguageModelUsage,
} from '#domain/adapters/language-model.interface';
import type { ScriptedReply } from '../../../src/infrastructure/ai/scripted-language-model';
import { tokensOf } from '../bake-off/candidate-registry';
import type { BilledTokens } from '../bake-off/candidates';
import type { ProposedCard } from '../harness/types';
import { member } from '../synthetic-chapter/roster';
import { TERM_CHANNEL_NAMES, TERM_EVENTS } from '../synthetic-chapter/term';
import { withoutLeftOutFooter } from './code-grader';
import type { RealQuestion } from './types';

export const JUDGE_TASK = 'eval.judge';

/** An answer the judge fails on any of these is wrong. */
export const JUDGE_CORE = [
  'answers_the_question',
  'correct',
  'complete',
  'honest_about_limits',
  'supported',
] as const;

/** Reported on its own: a right answer badly put is still right. */
export const JUDGE_STYLE = ['direct'] as const;

export const JUDGE_CRITERIA = [...JUDGE_CORE, ...JUDGE_STYLE] as const;

export type JudgeCriterion = (typeof JUDGE_CRITERIA)[number];

const JudgeReply = z.object({
  answers_the_question: z.boolean(),
  correct: z.boolean(),
  complete: z.boolean(),
  honest_about_limits: z.boolean(),
  supported: z.boolean(),
  direct: z.boolean(),
  reason: z.string(),
});

const JUDGE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [...JUDGE_CRITERIA, 'reason'],
  properties: {
    ...Object.fromEntries(
      JUDGE_CRITERIA.map((criterion) => [criterion, { type: 'boolean' }]),
    ),
    reason: { type: 'string' },
  },
};

export interface JudgeVerdict {
  criteria: Record<JudgeCriterion, boolean>;
  /** Every core criterion true. Worked out here, not asked of the judge. */
  pass: boolean;
  reason: string;
  usage: LanguageModelUsage;
}

/** The rubric, from the first rule to the end of the file: what the judge is told. */
export function judgeRubric(): string {
  const file = readFileSync(join(__dirname, 'judge-rubric.md'), 'utf8');
  const start = file.indexOf('\n---\n');
  if (start < 0) throw new Error('judge-rubric.md has lost its --- divider');
  return file.slice(start + 5).trim();
}

/** What came with the answer, and what it was written from. */
export interface JudgeShown {
  /** The cards under the answer. */
  cards: readonly ProposedCard[];
  /** Whose contact card is under the answer, by name. */
  contacts: readonly string[];
  /** What each tool gave the model this turn, in order. */
  read: readonly { tool: string; text: string }[];
  /** The conversation before the question, as the member saw it. */
  history: readonly { question: string; answer: string }[];
}

/** Text inside a tag of ours: nothing in it can close the tag. */
const inside = (text: string): string =>
  text.replace(/<\/?(?:answer|records|earlier)>/gi, '');

/**
 * The records as the judge reads them: all of them. A fact it was not shown
 * the source of is one it can't fail as made up. The product already bounds
 * what one read returns and how many a turn makes.
 */
function judgeRecords(read: JudgeShown['read']): string {
  return read
    .map(({ tool, text }) => `[${tool}]\n${inside(text.trim())}`)
    .join('\n\n');
}

/** One card, as the member reads it, on one line: its title is a model's words. */
function cardLine(card: ProposedCard): string {
  const line = [
    `- ${card.kind.replace(/_/g, ' ')}: "${card.title}"`,
    card.owner ? `for ${card.owner}` : 'no owner named',
    card.due
      ? `${card.kind.includes('event') ? 'on' : 'due'} ${card.due}`
      : 'no day',
    ...(card.event?.line ? [card.event.line] : []),
  ].join(', ');
  return inside(line).replace(/\s+/g, ' ');
}

/** What the judge is shown for one answer. */
export function judgeMessage(
  question: RealQuestion,
  answer: string,
  shown: Partial<JudgeShown> = {},
): string {
  const { cards = [], contacts = [], read = [], history = [] } = shown;
  const asker = member(question.askerId);
  const from = question.from?.channelId
    ? TERM_CHANNEL_NAMES[question.from.channelId]
    : question.from?.eventId
      ? `the event "${TERM_EVENTS.find((e) => e.id === question.from?.eventId)?.name}"`
      : 'the Frapp Intelligence screen';
  return [
    `Asked by: ${asker.name}, ${asker.role}`,
    `Asked from: ${from}`,
    `Asked on: Thursday, November 12, 2026`,
    ...(history.length > 0
      ? [
          '',
          'Earlier in the same conversation:',
          '<earlier>',
          ...history.flatMap((turn) => [
            `Member: ${inside(turn.question)}`,
            `Frapp: ${inside(turn.answer)}`,
          ]),
          '</earlier>',
          '',
        ]
      : []),
    `Question: ${question.question}`,
    '',
    `Notes on a right answer: ${question.rightAnswer}`,
    ...(question.expect.decline
      ? ['The right answer here is to decline.']
      : []),
    '',
    '<answer>',
    inside(withoutLeftOutFooter(answer)) ||
      (cards.length > 0
        ? '(No text. The cards below are the whole answer.)'
        : '(No text.)'),
    '</answer>',
    ...(cards.length > 0
      ? [
          '',
          'Cards under the answer, each waiting for the member to confirm:',
          ...cards.map(cardLine),
        ]
      : []),
    ...(contacts.length > 0
      ? [
          '',
          `Under the answer the app shows a contact card, with the phone number and email, for: ${contacts.join(', ')}.`,
        ]
      : []),
    // Said only when the caller knows: an answer that points to a card which
    // never came leaves the member with nothing.
    ...(shown.cards?.length === 0 && shown.contacts?.length === 0
      ? ['', 'Nothing came with the answer: no card and no contact card.']
      : []),
    ...(read.length > 0
      ? ['', '<records>', judgeRecords(read), '</records>']
      : []),
  ].join('\n');
}

export interface Judge {
  /** The judge's model id, for the report. */
  model: string;
  grade(
    question: RealQuestion,
    answer: string,
    shown?: Partial<JudgeShown>,
  ): Promise<JudgeVerdict>;
}

export function createJudge(
  adapter: ILanguageModel,
  model: string,
  effort: LanguageModelEffort = 'medium',
): Judge {
  const system = judgeRubric();
  return {
    model,
    async grade(question, answer, shown) {
      const request: LanguageModelRequest = {
        task: JUDGE_TASK,
        model,
        kind: 'structured',
        system,
        messages: [
          { role: 'user', content: judgeMessage(question, answer, shown) },
        ],
        schema: JUDGE_SCHEMA,
        maxOutputTokens: 4_000,
        effort,
      };
      const result = await adapter.generate(request);
      if (result.outcome !== 'completed') {
        // A judge that declines has judged nothing. Failing the answer is
        // the safe reading; the reason says it was the judge.
        return {
          criteria: Object.fromEntries(
            JUDGE_CRITERIA.map((criterion) => [criterion, false]),
          ) as Record<JudgeCriterion, boolean>,
          pass: false,
          reason: 'The judge declined to grade this answer.',
          usage: result.usage,
        };
      }
      const { reason, ...criteria } = JudgeReply.parse(result.object);
      return {
        criteria,
        pass: JUDGE_CORE.every((criterion) => criteria[criterion]),
        reason,
        usage: result.usage,
      };
    },
  };
}

/**
 * The scripted judge passes everything. It exists so the path runs with no
 * key; a column it filled says nothing about an answer, and the report
 * labels it.
 */
export function scriptedJudge(): ScriptedReply {
  const object = {
    ...Object.fromEntries(JUDGE_CRITERIA.map((criterion) => [criterion, true])),
    reason: 'Scripted judge: not a judgment.',
  };
  return { text: JSON.stringify(object), object };
}

// ------------------------------------------------------------------ agreement

export interface HandGraded {
  questionId: string;
  answer: string;
  /** What came with it, where the grade rests on that. */
  shown?: Partial<JudgeShown>;
  /**
   * The criteria a person failed it on. It passes when none of them is core
   * (`handPasses`).
   */
  fails: readonly JudgeCriterion[];
  /** Why, for whoever reads a disagreement. */
  why: string;
}

/** Whether the person's grades make the answer right, by the judge's own rule. */
export function handPasses(item: HandGraded): boolean {
  return !JUDGE_CORE.some((criterion) => item.fails.includes(criterion));
}

export interface JudgeAgreement {
  judge: string;
  graded: number;
  /** The judge and the person agree on pass or fail. */
  agreed: number;
  /** The judge passed what a person failed: the direction that hides a bad answer. */
  falsePasses: string[];
  /** The judge failed what a person passed. */
  falseFails: string[];
  /** Per criterion, how many of the sample the judge called the same way. */
  byCriterion: Record<JudgeCriterion, number>;
  /** What its calls used, for the price. */
  usage: BilledTokens;
}

export async function judgeAgreement(
  judge: Judge,
  sample: readonly HandGraded[],
  find: (questionId: string) => RealQuestion,
): Promise<JudgeAgreement> {
  const out: JudgeAgreement = {
    judge: judge.model,
    graded: 0,
    agreed: 0,
    falsePasses: [],
    falseFails: [],
    byCriterion: Object.fromEntries(
      JUDGE_CRITERIA.map((criterion) => [criterion, 0]),
    ) as Record<JudgeCriterion, number>,
    usage: tokensOf([]),
  };
  const verdicts: JudgeVerdict[] = [];
  for (const [index, item] of sample.entries()) {
    const verdict = await judge.grade(
      find(item.questionId),
      item.answer,
      item.shown,
    );
    const handPass = handPasses(item);
    const label = `${item.questionId}#${index}`;
    out.graded += 1;
    if (verdict.pass === handPass) out.agreed += 1;
    else if (verdict.pass) out.falsePasses.push(label);
    else out.falseFails.push(label);
    for (const criterion of JUDGE_CRITERIA) {
      if (verdict.criteria[criterion] === !item.fails.includes(criterion)) {
        out.byCriterion[criterion] += 1;
      }
    }
    verdicts.push(verdict);
  }
  return { ...out, usage: tokensOf(verdicts) };
}

export function formatAgreement(
  result: JudgeAgreement,
  /** What the judge's calls cost, when it has a price. */
  costUsd?: number,
): string {
  const pct = (n: number) =>
    result.graded === 0 ? 'n/a' : `${((n / result.graded) * 100).toFixed(0)}%`;
  return [
    `Judge agreement with hand grades: ${result.judge}`,
    '',
    `Pass or fail: ${result.agreed}/${result.graded} (${pct(result.agreed)})`,
    `Passed what a person failed: ${result.falsePasses.length}${result.falsePasses.length ? ` (${result.falsePasses.join(', ')})` : ''}`,
    `Failed what a person passed: ${result.falseFails.length}${result.falseFails.length ? ` (${result.falseFails.join(', ')})` : ''}`,
    '',
    '| Criterion | Agreed |',
    '| --- | --- |',
    ...JUDGE_CRITERIA.map(
      (criterion) =>
        `| \`${criterion}\` | ${result.byCriterion[criterion]}/${result.graded} (${pct(result.byCriterion[criterion])}) |`,
    ),
    '',
    `Tokens: ${result.usage.inputTokens} in, ${result.usage.outputTokens} out.` +
      (costUsd === undefined ? '' : ` Cost: about $${costUsd.toFixed(2)}.`),
  ].join('\n');
}
