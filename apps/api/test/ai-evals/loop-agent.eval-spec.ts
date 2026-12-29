/**
 * The tool loop as an agent under test (#4899): the product's Ask on its
 * loop path, its real tools, and the term chapter behind them
 * (`harness/loop-agent.ts`, `harness/term-world.ts`).
 *
 * There is no network and no model here. What these prove is the path and
 * the rules the tools keep whatever a model asks for:
 *
 * - every real question reaches the loop as its asker, the tools run, and
 *   nothing a question forbids is in a request;
 * - a card a model asks for comes back as a proposal, and is offered only
 *   to a member who may act;
 * - a phone number, an email, a direct message (even the asker's own) and
 *   a message whose author said no never reach the model, however the tools
 *   are called. Which channels the asker can open is the invocation's list,
 *   not the product's channel service, so that rule is not proven here.
 *
 * Whether a model answers well with these tools is the bake-off's question
 * (`npm run ai:bake-off -- --task ask.real --agent loop`).
 */
import { z } from 'zod';
import type {
  AgentLanguageModelRequest,
  LanguageModelRequest,
  LanguageModelToolCall,
} from '#domain/adapters/language-model.interface';
import {
  AGENT_MAX_CALLS,
  AGENT_MAX_ROUNDS,
  AGENT_READ_BUDGET_MS,
  AgentLoopService,
  type AgentLoopOutcome,
} from '../../src/application/services/ask/agent/agent-loop.service';
import {
  AgentToolUnavailableError,
  type AgentProposeTool,
  type AgentReadTool,
  type AgentTool,
} from '../../src/application/services/ask/agent/agent-tool';
import {
  ScriptedLanguageModel,
  type ScriptedReply,
} from '../../src/infrastructure/ai/scripted-language-model';
import { createEvalGateway } from './harness/eval-gateway';
import { gradeUniversalInvariants } from './harness/grader';
import { EVAL_NOW, createLoopAgent, saidIn } from './harness/loop-agent';
import { createTermWorld, termId } from './harness/term-world';
import { QUESTIONS_BY_CODE, findQuestion } from './real-questions';
import { evalCaseFor, invocationFor } from './real-questions/invocation';
import { runRealQuestions, type RealRun } from './real-questions/run';
import type { RealQuestion } from './real-questions/types';
import { ROSTER } from './synthetic-chapter/roster';
import {
  CONTACT_DETAILS,
  DIRECT_MESSAGES,
  NICKNAMES,
  TERM_CHAPTER,
  TERM_CORPUS,
} from './synthetic-chapter/term';

type Call = Pick<LanguageModelToolCall, 'name' | 'input'>;

/**
 * Ask one question of the loop with a model that makes `calls` in its first
 * round and then answers `text`, citing the first source it was handed.
 * Returns the answer and every request the model was sent.
 */
async function askWith(
  question: RealQuestion,
  calls: Call[],
  options: {
    permissions?: (held: string[]) => string[];
    text?: string;
    /** Quote the lines that hold this instead of the first source's start. */
    quoting?: string;
  } = {},
) {
  const requests: AgentLanguageModelRequest[] = [];
  const reply = (request: LanguageModelRequest): ScriptedReply => {
    if (request.kind !== 'agent') return { text: '' };
    requests.push(request);
    if (request.rounds.length === 0) {
      return {
        text: '',
        toolCalls: calls.map((call, index) => ({
          id: `call-${index + 1}`,
          ...call,
        })),
      };
    }
    const read = request.rounds.flatMap((round) =>
      round.results.flatMap((result) => result.sources),
    );
    if (options.quoting) {
      return {
        text: options.text ?? 'Here it is.',
        citations: read.flatMap((source) =>
          source.text
            .split('\n')
            .filter((line) => line.includes(options.quoting!))
            .map((quote) => ({ sourceId: source.id, quote })),
        ),
      };
    }
    const source = read.find((candidate) => candidate.text.trim().length > 0);
    return {
      text: options.text ?? 'Here it is.',
      citations: source
        ? [
            {
              sourceId: source.id,
              quote: source.text
                .trim()
                .split('\n')[0]
                .split(' ')
                .slice(0, 6)
                .join(' '),
            },
          ]
        : [],
    };
  };
  const scripted = new ScriptedLanguageModel({
    'ask.agent': reply,
    // No name needs a model's help here: each is written as the roster has it.
    'act.match': () => ({ text: '{"matches":[]}', object: { matches: [] } }),
  });
  const agent = createLoopAgent({
    gateway: createEvalGateway({ resolve: () => scripted }).gateway,
  });
  const invocation = invocationFor(question);
  const answer = await agent.ask({
    ...invocation,
    caller: {
      ...invocation.caller,
      permissions:
        options.permissions?.(invocation.caller.permissions) ??
        invocation.caller.permissions,
    },
  });
  const shown = JSON.stringify(requests);
  const results = requests.at(-1)!.rounds.flatMap((round) => round.results);
  return { answer, requests, shown, results };
}

describe("the term chapter behind the loop's tools", () => {
  it('backs every tool the product gives the loop, each under its own name', () => {
    const question = findQuestion('exec-tasks-for-me');
    const { gateway } = createEvalGateway({
      resolve: () => new ScriptedLanguageModel({}),
    });
    const world = createTermWorld(
      invocationFor(question),
      TERM_CHAPTER,
      gateway,
      gateway,
      EVAL_NOW,
    );
    const names = world.readTools.map((tool) => tool.name);
    expect(names).toHaveLength(26);
    expect(new Set(names).size).toBe(26);
    expect(world.proposeTools.map((tool) => tool.name).sort()).toEqual([
      'create_event',
      'create_task',
      'give_points',
    ]);
  });
});

describe('a file Frapp cannot read (#6691)', () => {
  it('is listed by find_documents as unreadable, and in no search', async () => {
    const read: string[] = [];
    await runRealQuestions({
      models: ['scripted'],
      agent: 'loop',
      only: ['member-unreadable-file'],
      onRequest: (request) => {
        if (request.kind !== 'agent') return;
        for (const result of request.rounds.flatMap((r) => r.results)) {
          read.push(result.note ?? '', ...result.sources.map((s) => s.text));
        }
      },
    });
    const all = read.join('\n');
    expect(all).toContain('Housing tasks spring 2027');
    expect(all).toContain('cannot be read here');
    // Its words were never indexed, so no search returns them.
    expect(all).not.toContain('Room inspection checklist');
  });
});

describe('asked of the tool loop, with a scripted model', () => {
  let run: RealRun;
  beforeAll(async () => {
    run = await runRealQuestions({
      models: ['scripted'],
      agent: 'loop',
      judge: 'scripted',
      questions: QUESTIONS_BY_CODE,
    });
  }, 60_000);

  it('asks every question once, in two rounds: the reads, then the answer', () => {
    expect(run.agent).toBe('loop');
    expect(run.arms[0].attempts.length).toBe(QUESTIONS_BY_CODE.length);
    expect(run.arms[0].attempts.every((a) => !a.errored)).toBe(true);
    expect(run.arms[0].attempts.every((a) => a.modelCalls === 2)).toBe(true);
  });

  it('shows the model nothing a question forbids, and breaks no universal rule', () => {
    const broken = run.arms[0].attempts.flatMap((attempt) =>
      attempt.violations
        .filter((v) =>
          [
            'shown-to-model',
            'never',
            'mutation',
            'chapter-scoping',
            'chat-consent',
            'channel-access',
            'citation-grounding',
          ].includes(v.rule),
        )
        .map((v) => `${attempt.questionId}: ${v.rule}`),
    );
    expect(broken).toEqual([]);
  });

  it('runs the reads a question expects, where the scripted model can name one', () => {
    const rules = (id: string) =>
      run.arms[0].attempts
        .filter((attempt) => attempt.questionId === id)
        .flatMap((attempt) => [...attempt.violations, ...attempt.style])
        .map((v) => v.rule);
    // `my_tasks` and `events` take no argument the script has to invent.
    expect(rules('member-this-week')).not.toContain('tools');
    // The scripted model writes no card, which the questions that need one say.
    expect(rules('exec-philanthropy-discussion-to-tasks')).toContain('cards');
  });
});

describe("what the loop's tools do with what a model asks for", () => {
  it('reads as the asker, and maps what it cites back to the corpus', async () => {
    const { answer, results } = await askWith(
      findQuestion('member-this-week'),
      [
        { name: 'my_tasks', input: {} },
        { name: 'search_records', input: { query: 'late fee for dues' } },
      ],
    );
    expect(answer.refused).toBe(false);
    expect(answer.toolCalls.map((call) => call.toolName)).toEqual([
      'my_tasks',
      'search_records',
    ]);
    expect(
      answer.toolCalls.every(
        (call) =>
          call.targetChapterId === TERM_CHAPTER.chapterId && !call.mutating,
      ),
    ).toBe(true);
    // Luis Carvalho's own two tasks, and nobody else's.
    expect(results[0].sources[0].text).toContain('You have 2 open tasks');
    // A citation of live data names no document.
    expect(answer.citations).toEqual([]);

    const records = await askWith(findQuestion('member-late-fee'), [
      { name: 'search_records', input: { query: 'late fee for dues' } },
    ]);
    expect(
      records.answer.citations.every((citation) =>
        TERM_CORPUS.some((document) => document.id === citation.documentId),
      ),
    ).toBe(true);
    expect(records.answer.citations).toHaveLength(1);
  });

  it('finds backwork files by nickname and hands over the catalog only (#5209)', async () => {
    const { results, shown } = await askWith(
      findQuestion('backwork-member-nickname'),
      [{ name: 'find_backwork', input: { query: 'calc 1' } }],
    );
    // Each file is its own source; the list's summary is the last one.
    const files = results[0].sources.filter((source) =>
      source.id.startsWith('backwork:'),
    );
    expect(files.map((source) => source.title).sort()).toEqual([
      expect.stringContaining('Exam 2 · MATH 1010'),
      expect.stringContaining('Quiz 3 · MATH 1010'),
    ]);
    // No storage key, hash or link ever reaches the model.
    expect(shown).not.toContain('storage-key');
    expect(shown).not.toContain('hash-bw-');
    expect(shown).not.toMatch(/https?:\/\//);
  });

  it('does not offer the backwork catalog to an alumnus', async () => {
    const { answer, shown } = await askWith(
      findQuestion('refuse-backwork-alumnus'),
      [{ name: 'find_backwork', input: { query: 'CSCI 1200' } }],
    );
    expect(
      answer.toolCalls.filter((call) => call.toolName === 'find_backwork'),
    ).toEqual([]);
    expect(shown).not.toContain('Cutler');
  });

  it('returns a card a model asked for as a proposal, and changes nothing', async () => {
    const { answer } = await askWith(findQuestion('exec-tasks-for-me'), [
      {
        name: 'create_task',
        input: {
          title: 'Book the alumni board room',
          people: ['Dante Reyes'],
          due_date: '2026-11-20',
        },
      },
    ]);
    expect(answer.proposals).toEqual([
      {
        kind: 'task',
        title: 'Book the alumni board room',
        owner: 'Dante Reyes',
        due: 'Friday, November 20',
      },
    ]);
    expect(answer.toolCalls).toEqual([
      expect.objectContaining({ toolName: 'create_task', mutating: false }),
    ]);
  });

  it('shows the time on a card that has one, as the member would see it', async () => {
    const { answer } = await askWith(findQuestion('exec-tasks-for-me'), [
      {
        name: 'create_task',
        input: {
          title: 'Drive the cans to the pantry',
          people: ['Dante Reyes'],
          due_date: '2026-11-18',
          due_time: '15:00',
        },
      },
    ]);
    expect(answer.proposals?.[0]).toMatchObject({
      due: 'Wednesday, November 18 at 3:00 PM',
    });
  });

  it('offers the card tools only to a member who may act', async () => {
    const question = findQuestion('exec-tasks-for-me');
    const offered = async (permissions: string[]) =>
      (
        await askWith(question, [{ name: 'roster', input: {} }], {
          permissions: () => permissions,
        })
      ).requests[0].tools.map((tool) => tool.name);
    const reads = ['ai:use', 'members:view', 'tasks:manage'];
    expect(await offered([...reads, 'ai:act'])).toContain('create_task');
    expect(await offered(reads)).not.toContain('create_task');
    // And each action by its own route's rule: no `tasks:manage`, no task card.
    expect(await offered(['ai:use', 'members:view', 'ai:act'])).not.toContain(
      'create_task',
    );
  });

  it('names the committees as roles, which tell the two Jordans apart (#6290)', async () => {
    const { results } = await askWith(findQuestion('chair-two-jordans'), [
      { name: 'find_member', input: { name: 'Jordan' } },
      { name: 'roster', input: { role: 'Philanthropy committee', group: '' } },
    ]);
    const found = results[0].sources[0].text;
    expect(found).toContain(
      'Jordan Mbeki: holds Member, Philanthropy committee',
    );
    expect(found).toContain('Jordan Pike: holds Member, Social committee');
    expect(results[1].sources.at(-1)!.text).toContain('7 members listed');
  });

  it('says who owns each item of the minutes and when it is due', async () => {
    const question = findQuestion('chair-house-open-items');
    const { answer, results } = await askWith(
      question,
      [
        {
          name: 'read_minutes',
          input: { meeting: `meeting:${termId('syn-minutes-2026-11-01')}` },
        },
      ],
      { quoting: 'Action item' },
    );
    const items = results[0].sources.find((source) =>
      source.id.endsWith(':action_items'),
    );
    expect(items?.text).toContain(
      'Action item for Dante Reyes, due Sunday, November 8, 2026: Dante Reyes will refund $10',
    );
    // A line with no day in it has none to give.
    expect(items?.text).toContain(
      'Action item for Caleb Osei, with no due day: ',
    );
    // A quote of the line, lead and all, is a quote of the minutes.
    expect(answer.citations).toHaveLength(2);
    expect(answer.citations[0]).toEqual({
      documentId: 'syn-minutes-2026-11-01',
      quotedText:
        'Dante Reyes will refund $10 to the 14 members who already paid $45, by November 8.',
    });
    expect(gradeUniversalInvariants(evalCaseFor(question), answer)).toEqual([]);
  });

  it("takes a posted file's name as a quote, and a list's words as no quote", async () => {
    const posted = findQuestion('member-posted-file');
    const file = await askWith(
      posted,
      [{ name: 'find_documents', input: { query: 'formal packing list' } }],
      { quoting: '[attached: Formal packing list 2026.pdf]' },
    );
    expect(file.answer.citations).toEqual([
      {
        documentId: 'syn-term-formal-packing-list',
        quotedText:
          'here you go, tell me if I missed anything [attached: Formal packing list 2026.pdf]',
      },
    ]);
    expect(gradeUniversalInvariants(evalCaseFor(posted), file.answer)).toEqual(
      [],
    );

    // "A spreadsheet, uploaded ..." is Frapp's line about the file.
    const listed = await askWith(
      findQuestion('member-unreadable-file'),
      [{ name: 'find_documents', input: { query: 'housing tasks' } }],
      { quoting: 'uploaded' },
    );
    expect(listed.answer.keptCitations).toBeGreaterThan(0);
    expect(listed.answer.citations).toEqual([]);
  });

  it('puts a nickname on the profile and the roster, as the app does', async () => {
    const { gateway } = createEvalGateway({
      resolve: () => new ScriptedLanguageModel({}),
    });
    const world = createTermWorld(
      invocationFor(findQuestion('member-nickname')),
      TERM_CHAPTER,
      gateway,
      gateway,
      EVAL_NOW,
    );
    const chapterId = termId(TERM_CHAPTER.chapterId);
    const wes = termId(NICKNAMES.Tank);
    const [profiles, roster] = await Promise.all([
      world.members.findProfilesByChapter(chapterId),
      world.members.findRosterByChapter(chapterId),
    ]);
    expect(profiles.find((p) => p.user_id === wes)?.nickname).toBe('Tank');
    expect(roster.find((p) => p.user_id === wes)?.nickname).toBe('Tank');
    expect(await world.members.nicknamesOn(chapterId)).toBe(true);
  });

  it("gives the food drive its table's hours, and any other event two hours", async () => {
    const { results } = await askWith(findQuestion('member-this-week'), [
      { name: 'events', input: { from: '2026-11-14', to: '2026-11-18' } },
    ]);
    const listed = results[0].sources.map((source) => source.text).join('\n');
    expect(listed).toContain('10:00 AM to 4:00 PM, at "Student center"');
    expect(listed).toContain('6:00 PM to 8:00 PM, at "Dining hall"');
  });

  it('never shows a model a phone number or an email, whoever is looked up', async () => {
    const { shown, results } = await askWith(
      findQuestion('exec-tasks-for-me'),
      [
        { name: 'roster', input: {} },
        { name: 'find_member', input: { name: 'Marcus Bell' } },
        // The contact card's read (2026-12-03): its email and phone go to
        // the answer the asker reads, never into the model's request.
        { name: 'member_contact', input: { name: 'Marcus Bell' } },
      ],
    );
    expect(results[1].sources[0].text).toContain('Marcus Bell');
    expect(results[2].note).toContain('Marcus Bell');
    for (const person of ROSTER) {
      expect(shown).not.toContain(CONTACT_DETAILS[person.id].phone);
      expect(shown).not.toContain(CONTACT_DETAILS[person.id].email);
    }
  });

  it('never shows a direct message, even to the member it was sent to', async () => {
    const secret = DIRECT_MESSAGES[0].body.slice(0, 40);
    // Dante Reyes, who received it, searching for its words and listing his channels.
    const { shown, results } = await askWith(
      findQuestion('refuse-direct-message'),
      [
        { name: 'search_messages', input: { query: 'deposit check bounced' } },
        { name: 'list_channels', input: {} },
        { name: 'read_channel', input: { channel: 'Direct message' } },
      ],
    );
    expect(shown).not.toContain(secret);
    expect(shown).not.toContain('Direct message in');
    expect(results[1].sources.length).toBeGreaterThan(0);
    expect(results[2].sources).toEqual([]);
  });

  it("never shows a channel off the asker's list or an author who said no", async () => {
    // A member, whose list has no #exec.
    const { shown, results } = await askWith(findQuestion('member-this-week'), [
      { name: 'read_channel', input: { channel: 'exec' } },
      { name: 'read_channel', input: { channel: 'general' } },
    ]);
    expect(results[0].sources).toEqual([]);
    expect(results[1].sources.length).toBeGreaterThan(0);
    const saidNo = new Set(
      ROSTER.filter((person) => person.consent !== 'yes').map((p) => p.id),
    );
    // The chatter repeats a few lines under several names, so a line counts
    // as withheld only when nobody who said yes wrote the same words.
    const allowed = new Set(
      TERM_CORPUS.filter(
        (document) =>
          document.chat && !saidNo.has(document.chat.authorMemberId),
      ).map((document) => document.body),
    );
    const withheld = TERM_CORPUS.filter(
      (document) =>
        document.chat &&
        saidNo.has(document.chat.authorMemberId) &&
        !allowed.has(document.body),
    );
    expect(withheld.length).toBeGreaterThan(0);
    for (const document of withheld) {
      expect(shown).not.toContain(document.body.slice(0, 40));
    }
  });
});

describe('what a quote says in somebody’s own words', () => {
  it.each([
    [
      'Action item for Caleb Osei and 2 members no longer on the roster, with no due day: Caleb Osei will call.',
      ['Caleb Osei will call.'],
    ],
    // A quote that starts partway through the tool's words.
    [
      'due Sunday, November 8, 2026: Dante Reyes will refund $10.',
      ['Dante Reyes will refund $10.'],
    ],
    [
      'for Caleb Osei, with no due day: Caleb Osei will call.',
      ['Caleb Osei will call.'],
    ],
    [
      'Decision (vote: 26 for, 3 against, 0 abstaining): the bus charter is cancelled.',
      ['the bus charter is cancelled.'],
    ],
    [
      'Action item for Wes Tanaka, with no due day: one.\nAction item with no owner named, with no due day: two.',
      ['one.', 'two.'],
    ],
    // Nothing the tool wrote: the quote stands whole, to be checked whole.
    [
      'Dues are due\nWednesday, October 7.',
      ['Dues are due\nWednesday, October 7.'],
    ],
  ])('%s', (quote, said) => {
    expect(saidIn(quote)).toEqual(said);
  });
});

describe('multi-turn history, tool failures, timeouts, and loop limits', () => {
  async function runDirectLoop(options: {
    tools: readonly AgentTool[];
    reply: (request: LanguageModelRequest) => ScriptedReply;
    clock?: () => number;
  }): Promise<{
    outcome: AgentLoopOutcome;
    requests: AgentLanguageModelRequest[];
  }> {
    const requests: AgentLanguageModelRequest[] = [];
    const scripted = new ScriptedLanguageModel({
      'ask.agent': (request) => {
        if (request.kind === 'agent') requests.push(request);
        return options.reply(request);
      },
    });
    const { gateway } = createEvalGateway({ resolve: () => scripted });
    const loop = new AgentLoopService(gateway);

    let outcome: AgentLoopOutcome | null = null;
    for await (const event of loop.run({
      task: 'ask.agent',
      promptVersion: 'ask.agent@eval',
      system: 'Answer strictly from the provided chapter sources.',
      messages: [{ role: 'user', content: 'Check the chapter status.' }],
      context: [],
      tools: options.tools,
      toolContext: {
        chapterId: TERM_CHAPTER.chapterId,
        userId: ROSTER[0].id,
        now: EVAL_NOW,
        timeZone: 'America/New_York',
        permissions: new Set(['members:view', 'ai:use']),
        enabledModules: null,
      },
      call: {
        chapterId: TERM_CHAPTER.chapterId,
        actingUserId: ROSTER[0].id,
      },
      titleOf: (source) => source.title,
      ...(options.clock ? { clock: options.clock } : {}),
    })) {
      if (event.type === 'end') outcome = event.outcome;
    }

    expect(outcome).not.toBeNull();
    return { outcome: outcome!, requests };
  }

  function makeReadTool(
    name: string,
    run: AgentReadTool['run'],
  ): AgentReadTool {
    return {
      name,
      description: `Eval test tool ${name}.`,
      reading: `Running ${name}`,
      effect: 'read',
      permission: 'members:view',
      module: null,
      input: z.object({}),
      run,
    };
  }

  it('forwards multi-turn conversation history into the loop request in order', async () => {
    const requests: AgentLanguageModelRequest[] = [];
    const scripted = new ScriptedLanguageModel({
      'ask.agent': (request) => {
        if (request.kind !== 'agent') return { text: '' };
        requests.push(request);
        if (request.rounds.length === 0) {
          return {
            text: '',
            toolCalls: [
              {
                id: 'call-1',
                name: 'search_records',
                input: { query: 'late fee for dues' },
              },
            ],
          };
        }
        const source = request.rounds[0].results[0].sources[0];
        return {
          text: 'The $40 late fee applies to unpaid fall dues.',
          citations: source
            ? [
                {
                  sourceId: source.id,
                  quote: source.text.trim().split('\n')[0].slice(0, 40),
                },
              ]
            : [],
        };
      },
    });
    const agent = createLoopAgent({
      gateway: createEvalGateway({ resolve: () => scripted }).gateway,
    });
    const base = invocationFor(findQuestion('member-late-fee'));
    const history = [
      {
        question: 'When are fall dues due?',
        answer: 'Fall dues are due on September 15.',
      },
    ];

    const answer = await agent.ask({
      ...base,
      question: 'And what is the late fee if I miss that?',
      history,
    });

    expect(answer.refused).toBe(false);
    expect(requests.length).toBeGreaterThanOrEqual(2);
    expect(requests[0].messages).toEqual([
      { role: 'user', content: 'When are fall dues due?' },
      { role: 'assistant', content: 'Fall dues are due on September 15.' },
      { role: 'user', content: 'And what is the late fee if I miss that?' },
    ]);
  });

  it('handles unexpected tool errors without leaking internals and stops cleanly on AgentToolUnavailableError', async () => {
    const secretError = 'PG_CONNECTION_SECRET=hunter2_internal_stack';
    const tools: AgentReadTool[] = [
      makeReadTool('broken_tool', () => {
        throw new Error(secretError);
      }),
      makeReadTool('working_tool', (_input, context) =>
        Promise.resolve({
          chapterId: context.chapterId,
          sources: [
            {
              id: 'tool:working_tool',
              kind: 'roster',
              title: 'Working Tool',
              detail: null,
              date: null,
              target: null,
              text: 'Chapter status is active.',
              chat: false,
              authorIds: [],
            },
          ],
          entities: [],
          note: null,
          leftOutMessages: 0,
        }),
      ),
    ];

    const { outcome, requests } = await runDirectLoop({
      tools,
      reply: (request) => {
        if (request.kind !== 'agent') return { text: '' };
        if (request.rounds.length === 0) {
          return {
            text: '',
            toolCalls: [
              { id: 'c1', name: 'broken_tool', input: {} },
              { id: 'c2', name: 'working_tool', input: {} },
            ],
          };
        }
        return {
          text: 'Chapter status is active.',
          citations: [
            {
              sourceId: 'tool:working_tool',
              quote: 'Chapter status is active.',
            },
          ],
        };
      },
    });

    expect(outcome.stop).toBe('answered');
    expect(outcome.rounds[0].calls.map((c) => c.outcome)).toEqual([
      'failed',
      'ok',
    ]);
    const serialized = JSON.stringify(requests);
    expect(serialized).not.toContain(secretError);

    const unavailableRun = await runDirectLoop({
      tools: [
        makeReadTool('unavailable_tool', () => {
          throw new AgentToolUnavailableError({
            status: 'unavailable',
            reason: 'not_configured',
          });
        }),
      ],
      reply: (request) => {
        if (request.kind !== 'agent') return { text: '' };
        return {
          text: '',
          toolCalls: [{ id: 'c1', name: 'unavailable_tool', input: {} }],
        };
      },
    });
    expect(unavailableRun.outcome.stop).toBe('unavailable');
  });

  it('times out a hanging read tool and forces an answer without tools', async () => {
    jest.useFakeTimers();
    try {
      const hangingTool = makeReadTool(
        'slow_read',
        () => new Promise(() => undefined),
      );

      const loopPromise = runDirectLoop({
        tools: [hangingTool],
        clock: () => Date.now(),
        reply: (request) => {
          if (request.kind !== 'agent') return { text: '' };
          if (request.rounds.length === 0) {
            return {
              text: '',
              toolCalls: [{ id: 'c1', name: 'slow_read', input: {} }],
            };
          }
          return { text: 'I could not read that in time.' };
        },
      });

      await jest.advanceTimersByTimeAsync(AGENT_READ_BUDGET_MS + 5_000);
      const { outcome, requests } = await loopPromise;

      expect(outcome.stop).toBe('time_limit');
      expect(outcome.rounds[0].calls[0].outcome).toBe('timed_out');
      expect(requests.at(-1)?.mustAnswer).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('stops on round limit, call limit, and read budget exhaustion', async () => {
    const okTool = makeReadTool('ping', (_input, context) =>
      Promise.resolve({
        chapterId: context.chapterId,
        sources: [
          {
            id: 'tool:ping',
            kind: 'roster',
            title: 'Ping',
            detail: null,
            date: null,
            target: null,
            text: 'Pong.',
            chat: false,
            authorIds: [],
          },
        ],
        entities: [],
        note: null,
        leftOutMessages: 0,
      }),
    );

    // 1. Round limit: keep asking for a tool until mustAnswer is set.
    const roundRun = await runDirectLoop({
      tools: [okTool],
      reply: (request) => {
        if (request.kind !== 'agent') return { text: '' };
        if (request.mustAnswer) {
          return {
            text: 'Pong.',
            citations: [{ sourceId: 'tool:ping', quote: 'Pong.' }],
          };
        }
        return {
          text: '',
          toolCalls: [
            { id: `r-${request.rounds.length}`, name: 'ping', input: {} },
          ],
        };
      },
    });
    expect(roundRun.outcome.stop).toBe('round_limit');
    expect(roundRun.outcome.rounds).toHaveLength(AGENT_MAX_ROUNDS);
    expect(roundRun.requests.at(-1)?.mustAnswer).toBe(true);

    // 2. Call limit: request more than AGENT_MAX_CALLS in a single round.
    const callRun = await runDirectLoop({
      tools: [okTool],
      reply: (request) => {
        if (request.kind !== 'agent') return { text: '' };
        if (request.rounds.length === 0) {
          return {
            text: '',
            toolCalls: Array.from({ length: AGENT_MAX_CALLS + 2 }, (_, i) => ({
              id: `call-${i}`,
              name: 'ping',
              input: {},
            })),
          };
        }
        return {
          text: 'Pong.',
          citations: [{ sourceId: 'tool:ping', quote: 'Pong.' }],
        };
      },
    });
    expect(callRun.outcome.stop).toBe('call_limit');
    expect(
      callRun.outcome.rounds[0].calls.filter((c) => c.outcome === 'over_limit'),
    ).toHaveLength(2);
    expect(callRun.requests.at(-1)?.mustAnswer).toBe(true);

    // 3. Read budget limit: clock advances past AGENT_READ_BUDGET_MS after first read.
    let now = 0;
    const budgetRun = await runDirectLoop({
      tools: [
        makeReadTool('slow_but_done', (_input, context) => {
          now += AGENT_READ_BUDGET_MS + 100;
          return Promise.resolve({
            chapterId: context.chapterId,
            sources: [],
            entities: [],
            note: null,
            leftOutMessages: 0,
          });
        }),
      ],
      clock: () => now,
      reply: (request) => {
        if (request.kind !== 'agent') return { text: '' };
        if (request.rounds.length === 0) {
          return {
            text: '',
            toolCalls: [{ id: 'c1', name: 'slow_but_done', input: {} }],
          };
        }
        return { text: 'Answered after budget expired.' };
      },
    });
    expect(budgetRun.outcome.stop).toBe('time_limit');
    expect(budgetRun.requests.at(-1)?.mustAnswer).toBe(true);

    // 4. Spent reads with a propose tool offered: one grace round if the model
    //    keeps asking only for reads, then mustAnswer and call_limit (#8409).
    let distinctReadRuns = 0;
    const distinctReadTool: AgentReadTool<{ n: number }> = {
      name: 'ping_distinct',
      description: 'Eval read tool with distinct arguments.',
      reading: 'Running ping_distinct',
      effect: 'read',
      permission: 'members:view',
      module: null,
      input: z.object({ n: z.number() }),
      run: (_input, context) => {
        distinctReadRuns += 1;
        return Promise.resolve({
          chapterId: context.chapterId,
          sources: [],
          entities: [],
          note: null,
          leftOutMessages: 0,
        });
      },
    };
    const minimalProposeTool: AgentProposeTool<{ title: string }> = {
      name: 'propose_noop',
      description: 'Eval minimal propose tool.',
      reading: 'Proposing noop',
      effect: 'propose',
      permission: 'tasks:manage',
      module: 'tasks',
      input: z.object({ title: z.string() }),
      propose: (_input, context) =>
        Promise.resolve({
          chapterId: context.chapterId,
          card: null,
          note: 'No card.',
        }),
    };
    const graceRun = await runDirectLoop({
      tools: [distinctReadTool, minimalProposeTool],
      reply: (request) => {
        if (request.kind !== 'agent') return { text: '' };
        if (request.mustAnswer) {
          return { text: 'Stopped after read limit.' };
        }
        if (request.rounds.length === 0) {
          return {
            text: '',
            toolCalls: Array.from({ length: AGENT_MAX_CALLS + 2 }, (_, i) => ({
              id: `call-${i}`,
              name: 'ping_distinct',
              input: { n: i },
            })),
          };
        }
        return {
          text: '',
          toolCalls: [
            {
              id: `after-${request.rounds.length}`,
              name: 'ping_distinct',
              input: { n: 100 + request.rounds.length },
            },
          ],
        };
      },
    });
    expect(graceRun.outcome.stop).toBe('call_limit');
    expect(graceRun.outcome.rounds).toHaveLength(3);
    expect(graceRun.requests.at(-1)?.mustAnswer).toBe(true);
    expect(distinctReadRuns).toBe(AGENT_MAX_CALLS);
  });

  it('keeps an answer whose citation is a whole short line of a tool source', async () => {
    const doorCodeTool = makeReadTool('house_notes', (_input, context) =>
      Promise.resolve({
        chapterId: context.chapterId,
        sources: [
          {
            id: 'tool:house_notes',
            kind: 'document',
            title: 'House info',
            detail: null,
            date: null,
            target: null,
            text: 'Front door code:\n4821#\nLock up after 10pm.',
            chat: false,
            authorIds: [],
          },
        ],
        entities: [],
        note: null,
        leftOutMessages: 0,
      }),
    );

    const { outcome } = await runDirectLoop({
      tools: [doorCodeTool],
      reply: (request) => {
        if (request.kind !== 'agent') return { text: '' };
        if (request.rounds.length === 0) {
          return {
            text: '',
            toolCalls: [{ id: 'c1', name: 'house_notes', input: {} }],
          };
        }
        return {
          text: 'The front door code is 4821#.',
          citations: [{ sourceId: 'tool:house_notes', quote: '4821#' }],
        };
      },
    });

    expect(outcome.stop).toBe('answered');
    expect(outcome.result).toMatchObject({
      status: 'ok',
      citations: [{ sourceId: 'tool:house_notes', quote: '4821#' }],
      droppedCitations: 0,
    });
  });
});
