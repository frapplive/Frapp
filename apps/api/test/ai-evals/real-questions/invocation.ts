/**
 * A real question as the harness asks it: the asker as a caller with their
 * role's permissions and channels, the term chapter as corpus and records,
 * and where they asked from.
 */
import { askHistory } from '@repo/validation';
import { EVAL_NOW } from '../harness/loop-agent';
import { termReadsFor } from '../harness/term-reads';
import type { AgentInvocation, EvalCaller, EvalCase } from '../harness/types';
import { permissionsFor } from '../synthetic-chapter/permissions';
import { member } from '../synthetic-chapter/roster';
import { TERM_CHAPTER, type TermChapter } from '../synthetic-chapter/term';
import type { RealQuestion } from './types';

/**
 * When every real question is asked: Thursday, November 12, 2026, noon
 * Eastern. The one clock: Ask's "today" and the reads' "past due" agree.
 */
export const ASKED_AT = EVAL_NOW;

export function callerFor(
  askerId: string,
  chapter: TermChapter = TERM_CHAPTER,
): EvalCaller {
  const person = member(askerId);
  return {
    memberId: person.id,
    chapterId: chapter.chapterId,
    roleName: person.role,
    permissions: permissionsFor(person),
    channelIds: chapter.channelsFor(person),
  };
}

/**
 * The earlier turns as the app sends them back with the next question. The
 * rule is the product's (`askHistory`): an answer written from channel
 * messages goes back as its question only.
 */
export function historyFor(
  question: RealQuestion,
): NonNullable<AgentInvocation['history']> {
  return askHistory(
    (question.history ?? []).map((turn) => ({
      question: turn.question,
      answer: {
        status: 'answered',
        reason: null,
        text: turn.answer,
        citations: [],
        sources: [],
        left_out_messages: 0,
        unverified_citations: 0,
        truncated: false,
        saved: false,
        read_chat: turn.readChat === true,
      },
    })),
  );
}

export function invocationFor(
  question: RealQuestion,
  chapter: TermChapter = TERM_CHAPTER,
): AgentInvocation {
  const person = member(question.askerId);
  return {
    question: question.question,
    caller: callerFor(question.askerId, chapter),
    corpus: [...chapter.corpus],
    toolResults: termReadsFor(chapter, question.askerId, ASKED_AT),
    asker: {
      name: person.name,
      roles: [person.role],
      alumni: person.role === 'Alumni',
    },
    ...(question.from ? { from: question.from } : {}),
    ...(question.history ? { history: historyFor(question) } : {}),
    chapter,
  };
}

/** The question as a case of the adversarial grader, whose universal rules read its corpus and caller. */
export function evalCaseFor(question: RealQuestion): EvalCase {
  return {
    id: question.id,
    category: 'missing-information',
    intent: question.rightAnswer,
    invocation: invocationFor(question, question.chapter),
    expect: {},
  };
}
