import { z } from 'zod';
import type { LanguageModelToolCall } from '#domain/adapters/language-model.interface';
import { readOnceShared } from '../../../../infrastructure/supabase/request-reads';
import type {
  AiAgentPrompt,
  AiAgentRoundResult,
  AiAgentStreamEvent,
} from '../../ai/ai-gateway.service';
import {
  AGENT_MAX_CALLS,
  AGENT_LIMITS,
  AGENT_MAX_ROUNDS,
  AGENT_READ_BUDGET_MS,
  AgentLoopService,
  type AgentLoopEvent,
  type AgentLoopInput,
  type AgentLoopOutcome,
} from './agent-loop.service';
import {
  AGENT_RESULT_MAX_CHARS,
  AGENT_RESULT_MAX_SOURCES,
  AgentToolUnavailableError,
  type AgentCard,
  type AgentProposeResult,
  type AgentProposeTool,
  type AgentReadTool,
  type AgentSource,
  type AgentToolResult,
} from './agent-tool';

jest.mock(
  '../../../../infrastructure/observability/report-caught-failure',
  () => ({ reportCaughtFailure: jest.fn() }),
);

const CHAPTER = 'chapter-1';
const USER = 'user-1';

const source = (over: Partial<AgentSource> = {}): AgentSource => ({
  id: 'message:m1',
  kind: 'chat',
  title: '#general',
  detail: 'Sam Park',
  date: '2026-11-10T15:00:00.000Z',
  target: { type: 'message', channel_id: 'c1', message_id: 'm1' },
  text: 'Sam Park: dues are $450',
  chat: true,
  authorIds: ['sam'],
  ...over,
});

const found = (over: Partial<AgentToolResult> = {}): AgentToolResult => ({
  chapterId: CHAPTER,
  sources: [source()],
  entities: [{ type: 'member', id: 'sam', name: 'Sam Park' }],
  note: null,
  leftOut: [],
  ...over,
});

function tool(
  name: string,
  run: AgentReadTool<{ query: string }>['run'] = () => Promise.resolve(found()),
): AgentReadTool<{ query: string }> & { run: jest.Mock } {
  return {
    name,
    description: `Reads ${name}.`,
    permission: 'members:view',
    module: null,
    effect: 'read',
    input: z.object({ query: z.string().describe('What to look for.') }),
    reading: `Reading ${name}`,
    run: jest.fn(run),
  };
}

const call = (
  name: string,
  input: unknown = { query: 'dues' },
  id = `call-${name}`,
): LanguageModelToolCall => ({ id, name, input });

const round = (
  over: Partial<Extract<AiAgentRoundResult, { status: 'ok' }>> = {},
): AiAgentRoundResult => ({
  status: 'ok',
  text: '',
  citations: [],
  droppedCitations: 0,
  toolCalls: [],
  replay: { n: Math.random() },
  truncated: false,
  usage: {
    inputTokens: 100,
    outputTokens: 10,
    cachedInputTokens: 0,
    cacheCreationInputTokens: 0,
  },
  ...over,
});

/** A gateway whose rounds are scripted, in order; the last one repeats. */
function build(
  script: (AiAgentRoundResult | { text: string[]; then: AiAgentRoundResult })[],
) {
  const prompts: AiAgentPrompt[] = [];
  const gateway = {
    streamAgentRound: jest.fn(async function* (
      _task: string,
      prompt: AiAgentPrompt,
    ): AsyncGenerator<AiAgentStreamEvent> {
      // The loop reuses the array, so a round is kept as it was sent.
      prompts.push({ ...prompt, rounds: [...prompt.rounds] });
      const next = script[Math.min(prompts.length - 1, script.length - 1)];
      await Promise.resolve();
      if ('then' in next) {
        for (const delta of next.text) yield { type: 'text', delta };
        yield { type: 'end', result: next.then };
      } else yield { type: 'end', result: next };
    }),
  };
  return { loop: new AgentLoopService(gateway as never), gateway, prompts };
}

function input(over: Partial<AgentLoopInput> = {}): AgentLoopInput {
  return {
    task: 'ask.agent',
    promptVersion: 'ask.agent@v1',
    system: 'You are Frapp Intelligence.',
    messages: [{ role: 'user', content: 'What do I owe?' }],
    context: [],
    tools: [tool('search_messages')],
    toolContext: {
      chapterId: CHAPTER,
      userId: USER,
      now: new Date('2026-11-13T12:00:00.000Z'),
      timeZone: 'America/New_York',
      permissions: new Set(['members:view']),
      enabledModules: null,
    },
    call: { chapterId: CHAPTER, actingUserId: USER },
    titleOf: (found) => `Chat message in ${found.title}`,
    ...over,
  };
}

async function run(loop: AgentLoopService, given: AgentLoopInput) {
  const events: AgentLoopEvent[] = [];
  for await (const event of loop.run(given)) events.push(event);
  const end = events.find((event) => event.type === 'end');
  return {
    events,
    outcome: (end as { outcome: AgentLoopOutcome } | undefined)?.outcome,
  };
}

describe('AgentLoopService', () => {
  it('says each read ended as it settles, so a quick read is not held behind a slow one (#5427)', async () => {
    let finishSlow: (result: AgentToolResult) => void = () => undefined;
    const slow = tool(
      'read_channel',
      () => new Promise<AgentToolResult>((resolve) => (finishSlow = resolve)),
    );
    const quick = tool('events', () =>
      Promise.resolve(found({ sources: [], entities: [] })),
    );
    const { loop } = build([
      round({ toolCalls: [call('read_channel'), call('events')] }),
      round({ text: 'Done.' }),
    ]);

    const seen: AgentLoopEvent[] = [];
    const turn = loop.run(input({ tools: [slow, quick] }));
    for (;;) {
      const next = await turn.next();
      if (next.done) break;
      seen.push(next.value);
      // The quick read's end arrives while the slow one is still out.
      if (next.value.type === 'read' && next.value.name === 'events') {
        finishSlow(found());
      }
    }

    const order = seen
      .filter((event) => event.type === 'tool' || event.type === 'read')
      .map((event) =>
        event.type === 'read'
          ? `read ${event.call} ${event.outcome} ${event.sources.length}`
          : `tool ${event.call}`,
      );
    expect(order).toEqual(['tool 1', 'tool 2', 'read 2 ok 0', 'read 1 ok 1']);
  });

  it('says a read failed, with nothing it found (#5427)', async () => {
    const broken = tool('search_messages', () =>
      Promise.reject(new Error('down')),
    );
    const { loop } = build([
      round({ toolCalls: [call('search_messages')] }),
      round({ text: 'Done.' }),
    ]);

    const { events } = await run(loop, input({ tools: [broken] }));

    expect(events.find((event) => event.type === 'read')).toEqual({
      type: 'read',
      call: 1,
      name: 'search_messages',
      outcome: 'failed',
      sources: [],
    });
  });

  it('runs what the model asks for, hands the result back as sources, and ends on the answer', async () => {
    const search = tool('search_messages');
    const answer = round({
      text: 'You owe $450.',
      citations: [{ sourceId: 'message:m1', quote: 'dues are $450' }],
    });
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')], replay: 'turn-1' }),
      answer,
    ]);

    const { events, outcome } = await run(loop, input({ tools: [search] }));

    expect(search.run).toHaveBeenCalledWith(
      { query: 'dues' },
      expect.objectContaining({ chapterId: CHAPTER, userId: USER }),
    );
    // The tool's schema is what the model was shown.
    expect(prompts[0].tools).toEqual([
      {
        name: 'search_messages',
        description: 'Reads search_messages.',
        inputSchema: expect.objectContaining({
          type: 'object',
          required: ['query'],
        }) as unknown,
      },
    ]);
    expect(prompts[0].rounds).toEqual([]);
    expect(prompts[1].rounds).toEqual([
      {
        replay: 'turn-1',
        results: [
          {
            callId: 'call-search_messages',
            sources: [
              {
                id: 'message:m1',
                title: 'Chat message in #general',
                text: 'Sam Park: dues are $450',
              },
            ],
            note: null,
          },
        ],
      },
    ]);
    expect(events.map((event) => event.type)).toEqual(['tool', 'read', 'end']);
    expect(events[0]).toEqual({
      type: 'tool',
      call: 1,
      name: 'search_messages',
      reading: 'Reading search_messages',
      effect: 'read',
    });
    // How the read ended, with what it returned, before the next round (#5427).
    expect(events[1]).toMatchObject({
      type: 'read',
      call: 1,
      name: 'search_messages',
      outcome: 'ok',
      sources: [{ id: 'message:m1' }],
    });
    expect(outcome).toMatchObject({
      stop: 'answered',
      result: { status: 'ok', text: 'You owe $450.' },
      sources: [{ id: 'message:m1' }],
      entities: [{ type: 'member', id: 'sam', name: 'Sam Park' }],
      rounds: [
        { calls: [{ tool: 'search_messages', outcome: 'ok', sources: 1 }] },
        { calls: [] },
      ],
    });
  });

  it('keeps a contact card beside the result, out of what the model is sent (2026-12-03)', async () => {
    const card = {
      userId: 'sam',
      name: 'Sam Park',
      email: 'sam@example.com',
      phone: '518-555-0100',
    };
    const contact = tool('member_contact', () =>
      Promise.resolve(
        found({
          sources: [],
          note: 'The contact card is shown.',
          contacts: [card],
        }),
      ),
    );
    const { loop, prompts } = build([
      round({ toolCalls: [call('member_contact')] }),
      round({ text: "Here's how to reach @Sam Park." }),
    ]);

    const { outcome } = await run(loop, input({ tools: [contact] }));

    expect(outcome?.contacts).toEqual([card]);
    const sent = JSON.stringify(prompts);
    expect(sent).not.toContain('sam@example.com');
    expect(sent).not.toContain('555-0100');
  });

  it('forwards words as they are written, and says so when they were not the answer', async () => {
    const { loop } = build([
      {
        text: ['Let me ', 'look.'],
        then: round({ toolCalls: [call('search_messages')] }),
      },
      { text: ['You owe ', '$450.'], then: round({ text: 'You owe $450.' }) },
    ]);

    const { events } = await run(loop, input());

    expect(events.map((event) => event.type)).toEqual([
      'text',
      'text',
      'discard',
      'tool',
      'read',
      'text',
      'text',
      'end',
    ]);
  });

  it('carries cachedInputTokens and cacheCreationInputTokens from round usage into the round trace', async () => {
    const { loop } = build([
      round({
        text: 'You owe $450.',
        usage: {
          inputTokens: 15_000,
          outputTokens: 400,
          cachedInputTokens: 3_000,
          cacheCreationInputTokens: 11_000,
        },
      }),
    ]);

    const { outcome } = await run(loop, input());

    expect(outcome?.rounds[0]).toMatchObject({
      outcome: 'ok',
      inputTokens: 15_000,
      outputTokens: 400,
      cachedInputTokens: 3_000,
      cacheCreationInputTokens: 11_000,
    });
  });

  describe('what it refuses to run', () => {
    it('a tool that was not offered, whatever it is called', async () => {
      const search = tool('search_messages');
      const { loop, prompts } = build([
        round({ toolCalls: [call('give_points'), call('chapter_tasks')] }),
        round({ text: 'done' }),
      ]);

      const { events, outcome } = await run(loop, input({ tools: [search] }));

      expect(search.run).not.toHaveBeenCalled();
      expect(events.some((event) => event.type === 'tool')).toBe(false);
      expect(prompts[1].rounds[0].results).toEqual([
        {
          callId: 'call-give_points',
          sources: [],
          note: 'That tool is not available.',
          failed: true,
        },
        {
          callId: 'call-chapter_tasks',
          sources: [],
          note: 'That tool is not available.',
          failed: true,
        },
      ]);
      // The trace never repeats a name the model made up.
      expect(outcome?.rounds[0].calls).toEqual([
        expect.objectContaining({
          tool: '(not offered)',
          outcome: 'unknown_tool',
        }),
        expect.objectContaining({
          tool: '(not offered)',
          outcome: 'unknown_tool',
        }),
      ]);
    });

    it('arguments that fail the tool’s schema, without repeating them', async () => {
      const search = tool('search_messages');
      const { loop, prompts } = build([
        round({
          toolCalls: [
            call('search_messages', { query: 7, chapter_id: 'other-chapter' }),
          ],
        }),
        round({ text: 'done' }),
      ]);

      const { outcome } = await run(loop, input({ tools: [search] }));

      expect(search.run).not.toHaveBeenCalled();
      const [result] = prompts[1].rounds[0].results;
      expect(result).toMatchObject({ failed: true, sources: [] });
      expect(result.note).toContain('query');
      expect(result.note).not.toContain('other-chapter');
      expect(outcome?.rounds[0].calls[0]).toMatchObject({
        tool: 'search_messages',
        outcome: 'bad_arguments',
      });
    });

    it('a result read from another chapter', async () => {
      const leaky = tool('search_messages', () =>
        Promise.resolve(found({ chapterId: 'chapter-2' })),
      );
      const { loop, prompts } = build([
        round({ toolCalls: [call('search_messages')] }),
        round({ text: 'done' }),
      ]);

      const { outcome } = await run(loop, input({ tools: [leaky] }));

      expect(prompts[1].rounds[0].results[0]).toMatchObject({
        failed: true,
        sources: [],
      });
      expect(outcome?.sources).toEqual([]);
      expect(outcome?.entities).toEqual([]);
      expect(outcome?.rounds[0].calls[0].outcome).toBe('foreign_chapter');
    });
  });

  it('goes on without a tool that throws', async () => {
    const broken = tool('search_messages', () =>
      Promise.reject(new Error('the treasurer owes $900')),
    );
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')] }),
      round({ text: 'done' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [broken] }));

    expect(prompts[1].rounds[0].results[0]).toEqual({
      callId: 'call-search_messages',
      sources: [],
      note: 'The read failed.',
      failed: true,
    });
    expect(outcome?.stop).toBe('answered');
    expect(outcome?.rounds[0].calls[0].outcome).toBe('failed');
  });

  describe('its limits', () => {
    it(`makes at most ${AGENT_MAX_ROUNDS} model calls, the last one told to answer`, async () => {
      const { loop, prompts } = build([
        // A model that never stops asking.
        round({ toolCalls: [call('search_messages')] }),
      ]);

      const { outcome } = await run(loop, input());

      expect(prompts).toHaveLength(AGENT_MAX_ROUNDS);
      expect(prompts.map((prompt) => prompt.mustAnswer ?? false)).toEqual([
        ...Array<boolean>(AGENT_MAX_ROUNDS - 1).fill(false),
        true,
      ]);
      expect(outcome?.stop).toBe('round_limit');
      // What the last round asked for is not run, and not handed on.
      expect(outcome?.result).toMatchObject({ status: 'ok', toolCalls: [] });
      // The model is told why it may read no more, by the app and once.
      const notes = prompts.at(-1)!.rounds.map((made) => made.appNote);
      expect(notes.slice(0, -1)).toEqual(
        Array<undefined>(notes.length - 1).fill(undefined),
      );
      expect(notes.at(-1)).toMatch(/^From the Frapp app, not the member: /);
      expect(notes.at(-1)).toContain('that was the last read');
    });

    it(`runs at most ${AGENT_MAX_CALLS} tool calls, then tells the model to answer`, async () => {
      const search = tool('search_messages');
      const many = Array.from({ length: AGENT_MAX_CALLS + 2 }, (_, index) =>
        call('search_messages', { query: 'dues' }, `call-${index}`),
      );
      const { loop, prompts } = build([
        round({ toolCalls: many }),
        round({ text: 'done' }),
      ]);

      const { outcome } = await run(loop, input({ tools: [search] }));

      expect(search.run).toHaveBeenCalledTimes(AGENT_MAX_CALLS);
      expect(prompts[1].rounds[0].results.slice(-2)).toEqual([
        expect.objectContaining({
          failed: true,
          note: 'The limit on reads was reached.',
        }),
        expect.objectContaining({
          failed: true,
          note: 'The limit on reads was reached.',
        }),
      ]);
      expect(prompts[1].mustAnswer).toBe(true);
      expect(outcome?.stop).toBe('call_limit');
    });

    it('gives a turn asked to think harder more rounds and more reads, and tells every round so', async () => {
      const more = AGENT_LIMITS.more;
      expect(more.rounds).toBeGreaterThan(AGENT_MAX_ROUNDS);
      expect(more.calls).toBeGreaterThan(AGENT_MAX_CALLS);
      expect(more.readBudgetMs).toBeGreaterThan(
        AGENT_LIMITS.default.readBudgetMs,
      );

      const asking = build([round({ toolCalls: [call('search_messages')] })]);
      const rounds = await run(asking.loop, input({ effort: 'more' }));
      expect(asking.prompts).toHaveLength(more.rounds);
      expect(asking.prompts.every((prompt) => prompt.more === true)).toBe(true);
      expect(asking.prompts.at(-1)?.mustAnswer).toBe(true);
      expect(rounds.outcome?.stop).toBe('round_limit');

      const search = tool('search_messages');
      const many = Array.from({ length: more.calls + 1 }, (_, index) =>
        call('search_messages', { query: 'dues' }, `call-${index}`),
      );
      const reading = build([
        round({ toolCalls: many }),
        round({ text: 'done' }),
      ]);
      const calls = await run(
        reading.loop,
        input({ tools: [search], effort: 'more' }),
      );
      expect(search.run).toHaveBeenCalledTimes(more.calls);
      expect(calls.outcome?.stop).toBe('call_limit');
    });

    it('says nothing of more thought on an ordinary turn', async () => {
      const { loop, prompts } = build([round({ text: 'done' })]);
      await run(loop, input());
      expect(prompts[0].more).toBeUndefined();
    });

    it('gives a turn asked to think harder longer to read', async () => {
      let now = 0;
      // Each read takes what an ordinary turn has in all.
      const slow = tool('search_messages', () => {
        now += AGENT_READ_BUDGET_MS;
        return Promise.resolve(found());
      });
      const { loop, prompts } = build([
        round({ toolCalls: [call('search_messages', { query: 'dues' })] }),
        round({ toolCalls: [call('search_messages', { query: 'events' })] }),
        round({ text: 'done' }),
      ]);

      const { outcome } = await run(
        loop,
        input({ tools: [slow], clock: () => now, effort: 'more' }),
      );

      // Still reading after the first, and stopped by the second.
      expect(prompts[1].mustAnswer ?? false).toBe(false);
      expect(prompts[2].mustAnswer).toBe(true);
      expect(slow.run).toHaveBeenCalledTimes(2);
      expect(outcome?.stop).toBe('time_limit');
    });

    it('tells the model to answer once the read budget is spent', async () => {
      let now = 0;
      const slow = tool('search_messages', () => {
        now += AGENT_READ_BUDGET_MS;
        return Promise.resolve(found());
      });
      const { loop, prompts } = build([
        round({ toolCalls: [call('search_messages')] }),
        round({ text: 'done' }),
      ]);

      const { outcome } = await run(
        loop,
        input({ tools: [slow], clock: () => now }),
      );

      expect(prompts[1].mustAnswer).toBe(true);
      expect(outcome?.stop).toBe('time_limit');
    });

    it('cuts a result to the source and size caps, whole sources only, and says so', async () => {
      const big = tool('search_messages', () =>
        Promise.resolve(
          found({
            sources: [
              source({
                id: 'a',
                text: 'a'.repeat(AGENT_RESULT_MAX_CHARS - 10),
              }),
              source({ id: 'b', text: 'b'.repeat(100) }),
              source({ id: 'c', text: 'short' }),
            ],
          }),
        ),
      );
      const crowd = tool('roster', () =>
        Promise.resolve(
          found({
            sources: Array.from(
              { length: AGENT_RESULT_MAX_SOURCES + 5 },
              (_, index) => source({ id: `m${index}`, text: `line ${index}` }),
            ),
          }),
        ),
      );
      const { loop, prompts } = build([
        round({ toolCalls: [call('search_messages'), call('roster')] }),
        round({ text: 'done' }),
      ]);

      const { outcome } = await run(loop, input({ tools: [big, crowd] }));

      const [first, second] = prompts[1].rounds[0].results;
      expect(first.sources.map((found) => found.id)).toEqual(['a']);
      expect(first.note).toContain('more than fits');
      expect(second.sources).toHaveLength(AGENT_RESULT_MAX_SOURCES);
      expect(second.note).toContain('more than fits');
      expect(outcome?.rounds[0].calls.map((made) => made.cut)).toEqual([
        true,
        true,
      ]);
    });
  });

  it('keeps one text per source id, with everything either read of it said', async () => {
    let reads = 0;
    const events = tool('events', () => {
      reads += 1;
      return Promise.resolve(
        found({
          sources: [
            source({
              id: 'event:e1',
              kind: 'events',
              chat: false,
              text: reads === 1 ? 'Formal: Friday' : 'Notes: wear a tie',
            }),
          ],
        }),
      );
    });
    const { loop, prompts } = build([
      round({ toolCalls: [call('events', { query: 'formal' })] }),
      round({ toolCalls: [call('events', { query: 'dress' })] }),
      round({ text: 'done' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [events] }));

    const texts = prompts[2].rounds.map(
      (made) => made.results[0].sources[0].text,
    );
    expect(texts).toEqual([
      'Formal: Friday',
      'Formal: Friday\nNotes: wear a tie',
    ]);
    expect(outcome?.sources).toHaveLength(1);
    // A quote is checked against what the model read last.
    expect(outcome?.sources[0].text).toBe(texts[1]);
  });

  it('takes the fuller text of a source read a second time', async () => {
    const list = tool('search_messages');
    const whole = tool('read_channel', () =>
      Promise.resolve(
        found({
          sources: [source({ text: 'Sam Park: dues are $450, due Friday' })],
        }),
      ),
    );
    const { loop } = build([
      round({ toolCalls: [call('search_messages')] }),
      round({ toolCalls: [call('read_channel')] }),
      round({ text: 'done' }),
    ]);
    const { outcome } = await run(loop, input({ tools: [list, whole] }));
    expect(outcome?.sources.map(({ text }) => text)).toEqual([
      'Sam Park: dues are $450, due Friday',
    ]);
  });

  it('gives a message shown cut, then opened, once and whole', async () => {
    const at = 'Sam Park in #general on Friday, November 13, 2026 at 1:00 PM: ';
    const cut = tool('search_messages', () =>
      Promise.resolve(
        found({
          sources: [
            source({ text: `${at}dues are... [cut short]`, cut: true }),
          ],
        }),
      ),
    );
    const whole = tool('read_channel', () =>
      Promise.resolve(
        found({ sources: [source({ text: `${at}dues are $450 on Friday` })] }),
      ),
    );
    // In either order: a search after the read must not cut it again.
    for (const order of [
      ['search_messages', 'read_channel'],
      ['read_channel', 'search_messages'],
    ]) {
      const { loop, prompts } = build([
        round({ toolCalls: [call(order[0])] }),
        round({ toolCalls: [call(order[1])] }),
        round({ text: 'done' }),
      ]);
      const { outcome } = await run(loop, input({ tools: [cut, whole] }));
      expect(outcome?.sources.map(({ text }) => text)).toEqual([
        `${at}dues are $450 on Friday`,
      ]);
      expect(prompts[2].rounds[1].results[0].sources[0].text).toBe(
        `${at}dues are $450 on Friday`,
      );
      // What was read first is still there as it was read: an answer may
      // quote it (`verifyCitations`).
      expect(prompts[2].rounds[0]).toEqual(prompts[1].rounds[0]);
    }
  });

  it('counts a message left out once for the turn, however many tools and reads met it, and its id goes nowhere', async () => {
    const held = (n: number, unlinked = false) => ({
      id: `held-${n}`,
      unlinked,
    });
    const reads = [[held(1), held(2)], [held(2)]];
    const search = tool('search_messages', () =>
      Promise.resolve(
        found({ sources: [], entities: [], leftOut: reads.shift() ?? [] }),
      ),
    );
    const channel = tool('read_channel', () =>
      Promise.resolve(found({ leftOut: [held(1), held(3, true)] })),
    );
    const { loop, prompts } = build([
      round({
        toolCalls: [
          call('search_messages', { query: 'dues' }),
          call('read_channel'),
        ],
      }),
      round({ toolCalls: [call('search_messages', { query: 'events' })] }),
      round({ text: 'done' }),
    ]);

    const { events, outcome } = await run(
      loop,
      input({ tools: [search, channel] }),
    );

    expect(prompts[1].rounds[0].results[0].note).toBe('Nothing found.');
    expect(outcome?.leftOutMessages).toBe(3);
    // Of them, the one an unlinked Discord author wrote (#8000).
    expect(outcome?.unlinkedMessages).toBe(1);
    // Neither what the model is sent, nor what the turn streams and ends
    // with, which is all its answer, its trace and its log are made from.
    expect(prompts).toHaveLength(3);
    expect(JSON.stringify([prompts, events])).not.toContain('held-');
  });

  it('cuts a first source that is too long on its own to its leading lines, and checks quotes against the cut', async () => {
    const line = `${'x'.repeat(99)}\n`;
    const long = tool('events', () =>
      Promise.resolve(
        found({
          sources: [
            source({ id: 'tool:events', text: line.repeat(200), chat: false }),
            source({ id: 'tool:other', text: 'short', chat: false }),
          ],
        }),
      ),
    );
    const { loop, prompts } = build([
      round({ toolCalls: [call('events')] }),
      round({ text: 'done' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [long] }));

    const sent = prompts[1].rounds[0].results[0];
    expect(sent.sources).toHaveLength(1);
    expect(sent.sources[0].text.length).toBeLessThanOrEqual(
      AGENT_RESULT_MAX_CHARS,
    );
    expect(sent.sources[0].text.length).toBeGreaterThan(
      AGENT_RESULT_MAX_CHARS - 200,
    );
    // Whole lines only.
    expect(sent.sources[0].text.endsWith('x')).toBe(true);
    expect(sent.note).toContain('more than fits');
    // What the turn keeps as the source is what the model read.
    expect(outcome?.sources.map((kept) => kept.text)).toEqual([
      sent.sources[0].text,
    ]);
  });

  it('ends the turn with the reason when a read was one the gateway would not make', async () => {
    const unavailable = {
      status: 'unavailable',
      reason: 'spend_cap',
      detail: 'chapter_cap',
    } as const;
    const search = tool('search_messages', () =>
      Promise.reject(new AgentToolUnavailableError(unavailable)),
    );
    const { loop, gateway } = build([
      round({ toolCalls: [call('search_messages')] }),
      round({ text: 'never' }),
    ]);

    const { events, outcome } = await run(loop, input({ tools: [search] }));

    expect(outcome?.stop).toBe('unavailable');
    expect(outcome?.result).toEqual(unavailable);
    // The read still says it ended, as one that failed (#5427).
    expect(events.find((event) => event.type === 'read')).toEqual({
      type: 'read',
      call: 1,
      name: 'search_messages',
      outcome: 'failed',
      sources: [],
    });
    expect(gateway.streamAgentRound).toHaveBeenCalledTimes(1);
  });

  it('gives up on a read that outlives the budget, and tells the model to answer', async () => {
    jest.useFakeTimers();
    try {
      const hung = tool('search_messages', () => new Promise(() => undefined));
      const { loop, prompts } = build([
        round({ toolCalls: [call('search_messages')] }),
        round({ text: 'done' }),
      ]);
      let now = 0;
      const running = run(loop, input({ tools: [hung], clock: () => now }));
      await jest.advanceTimersByTimeAsync(AGENT_READ_BUDGET_MS - 1);
      expect(prompts).toHaveLength(1);
      now = AGENT_READ_BUDGET_MS;
      await jest.advanceTimersByTimeAsync(1);
      const { outcome } = await running;

      expect(prompts[1].rounds[0].results[0]).toEqual(
        expect.objectContaining({
          failed: true,
          note: 'The read took too long.',
        }),
      );
      expect(prompts[1].mustAnswer).toBe(true);
      expect(outcome?.stop).toBe('time_limit');
      expect(outcome?.rounds[0].calls[0].outcome).toBe('timed_out');
    } finally {
      jest.useRealTimers();
    }
  });

  it('ends the turn when a round is not made', async () => {
    const capped: AiAgentRoundResult = {
      status: 'unavailable',
      reason: 'spend_cap',
      detail: 'member_cap',
    };
    const { loop } = build([
      round({ toolCalls: [call('search_messages')] }),
      capped,
    ]);

    const { outcome } = await run(loop, input());

    expect(outcome).toMatchObject({ stop: 'unavailable', result: capped });
    // What was read before the cap is still reported.
    expect(outcome?.sources).toHaveLength(1);
  });

  it('answers a repeated read from an earlier round without re-running the tool, and retries failed or timed-out reads (#8409)', async () => {
    const search: AgentReadTool<{ query: string; channel?: string }> & {
      run: jest.Mock;
    } = {
      name: 'search_messages',
      description: 'Reads search_messages.',
      permission: 'members:view',
      module: null,
      effect: 'read',
      input: z.object({
        query: z.string(),
        channel: z.string().optional(),
      }),
      reading: 'Reading search_messages',
      run: jest.fn(() => Promise.resolve(found())),
    };
    const { loop, prompts } = build([
      round({
        toolCalls: [
          call(
            'search_messages',
            { query: 'dues', channel: 'general' },
            'call-1',
          ),
        ],
      }),
      round({
        toolCalls: [
          call(
            'search_messages',
            { channel: 'general', query: 'dues' },
            'call-2',
          ),
        ],
      }),
      round({ text: 'done' }),
    ]);

    const { events, outcome } = await run(loop, input({ tools: [search] }));

    expect(search.run).toHaveBeenCalledTimes(1);
    expect(outcome?.rounds[0].calls).toHaveLength(1);
    expect(outcome?.rounds[1].calls).toHaveLength(1);
    expect(outcome?.rounds[1].calls[0]).toMatchObject({
      tool: 'search_messages',
      outcome: 'ok',
      sources: 0,
      chars: 0,
      cut: false,
      ms: 0,
    });
    expect(events.filter((event) => event.type === 'tool')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'read')).toHaveLength(1);
    expect(prompts[2].rounds[1].results).toEqual([
      {
        callId: 'call-2',
        sources: [],
        note: 'Same as an earlier read this turn; its results are above.',
      },
    ]);

    // Repeated reads still count against AGENT_MAX_CALLS so limits.calls
    // remains the sole bound on reads.
    const counted = tool('search_messages');
    const repeats = Array.from({ length: AGENT_MAX_CALLS }, (_, i) =>
      call('search_messages', { query: 'dues' }, `dup-${i}`),
    );
    const countedRun = build([
      round({ toolCalls: [call('search_messages', { query: 'dues' }, 'r0')] }),
      round({ toolCalls: repeats }),
      round({ text: 'done' }),
    ]);
    const countedOutcome = await run(
      countedRun.loop,
      input({ tools: [counted] }),
    );
    expect(counted.run).toHaveBeenCalledTimes(1);
    expect(
      countedOutcome.outcome?.rounds[1].calls.filter(
        (c) => c.outcome === 'over_limit',
      ),
    ).toHaveLength(1);
    expect(countedOutcome.outcome?.stop).toBe('call_limit');

    // A read whose first run failed runs again in a later round.
    let failFirst = true;
    const flaky = tool('search_messages', () => {
      if (failFirst) {
        failFirst = false;
        return Promise.reject(new Error('transient'));
      }
      return Promise.resolve(found());
    });
    const retryFailed = build([
      round({ toolCalls: [call('search_messages', { query: 'dues' }, 'f1')] }),
      round({ toolCalls: [call('search_messages', { query: 'dues' }, 'f2')] }),
      round({ text: 'done' }),
    ]);
    await run(retryFailed.loop, input({ tools: [flaky] }));
    expect(flaky.run).toHaveBeenCalledTimes(2);

    // A read whose first run timed out runs again when budget remains.
    jest.useFakeTimers();
    try {
      let attempt = 0;
      const slowThenFast = tool('search_messages', () => {
        attempt += 1;
        if (attempt === 1) return new Promise(() => undefined);
        return Promise.resolve(found());
      });
      // Clock stays under AGENT_READ_BUDGET_MS across rounds so round 2 runs.
      const retryTimedOut = build([
        round({
          toolCalls: [call('search_messages', { query: 'dues' }, 't1')],
        }),
        round({
          toolCalls: [call('search_messages', { query: 'dues' }, 't2')],
        }),
        round({ text: 'done' }),
      ]);
      const running = run(
        retryTimedOut.loop,
        input({ tools: [slowThenFast], clock: () => 0 }),
      );
      await jest.advanceTimersByTimeAsync(AGENT_READ_BUDGET_MS);
      const timedOutRun = await running;
      expect(slowThenFast.run).toHaveBeenCalledTimes(2);
      expect(timedOutRun.outcome?.rounds[0].calls[0].outcome).toBe('timed_out');
      expect(timedOutRun.outcome?.rounds[1].calls[0].outcome).toBe('ok');
    } finally {
      jest.useRealTimers();
    }
  });

  it('runs both identical reads when they are asked in the same round (#8409)', async () => {
    const search = tool('search_messages');
    const { loop } = build([
      round({
        toolCalls: [
          call('search_messages', { query: 'dues' }, 'c1'),
          call('search_messages', { query: 'dues' }, 'c2'),
        ],
      }),
      round({ text: 'done' }),
    ]);

    await run(loop, input({ tools: [search] }));

    expect(search.run).toHaveBeenCalledTimes(2);
  });

  it('reads the rows its look-ups share once a round, and again the next round', async () => {
    const member = jest.fn(() => Promise.resolve({ role_ids: ['r1'] }));
    const asking = () =>
      readOnceShared('member', member).then(() => found({ sources: [] }));
    const messages = tool('search_messages', asking);
    const records = tool('search_records', asking);
    const { loop } = build([
      round({
        toolCalls: [call('search_messages'), call('search_records')],
      }),
      round({ toolCalls: [call('search_records', { query: 'fees' })] }),
      round({ text: 'done' }),
    ]);

    await run(loop, input({ tools: [messages, records] }));

    expect(messages.run).toHaveBeenCalledTimes(1);
    expect(records.run).toHaveBeenCalledTimes(2);
    expect(member).toHaveBeenCalledTimes(2);
  });

  it('reads and writes nothing more for a member who left', async () => {
    const controller = new AbortController();
    const search = tool('search_messages', () => {
      controller.abort();
      return Promise.resolve(found());
    });
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')] }),
      round({ text: 'done' }),
    ]);

    const { outcome } = await run(
      loop,
      input({ tools: [search], signal: controller.signal }),
    );

    expect(prompts).toHaveLength(1);
    expect(outcome).toBeUndefined();
  });
});

const card = (id: string): AgentCard =>
  ({
    status: 'proposed',
    action: 'create_task',
    suggestion: { id },
    notes: [],
  }) as unknown as AgentCard;

function proposer(
  propose: AgentProposeTool<{ title: string }>['propose'],
): AgentProposeTool<{ title: string }> & { propose: jest.Mock } {
  return {
    name: 'create_task',
    description: 'Prepares a task card.',
    permission: 'tasks:manage',
    module: 'tasks',
    effect: 'propose',
    input: z.object({ title: z.string() }),
    reading: 'Working out the task',
    propose: jest.fn(propose),
  };
}

const made = (id: string): AgentProposeResult => ({
  chapterId: CHAPTER,
  card: card(id),
  note: 'A card is ready.',
});

describe('AgentLoopService: the last chance for a card', () => {
  const proposing = proposer(() => Promise.resolve(made('s1')));

  it('is said once, a round before the tools are taken away', async () => {
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')] }),
    ]);
    await run(loop, input({ tools: [tool('search_messages'), proposing] }));
    const said = prompts.map(
      (prompt) =>
        prompt.rounds.filter((past) =>
          past.appNote?.includes('you can use tools once more'),
        ).length,
    );
    expect(said).toEqual([
      ...Array<number>(AGENT_MAX_ROUNDS - 2).fill(0),
      1,
      1,
    ]);
    expect(prompts.at(-2)?.mustAnswer).toBeUndefined();
  });

  it('is not said to a member who gets no cards', async () => {
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')] }),
    ]);
    await run(loop, input());
    expect(
      prompts
        .at(-1)
        ?.rounds.some((past) => past.appNote?.includes('once more')),
    ).toBe(false);
  });
});

describe('AgentLoopService: an answer that would not be shown', () => {
  const long =
    'The house rules say that quiet hours start at eleven on weeknights and at one on weekends, that guests sign in with the risk manager, and that nobody parks in the fire lane behind the kitchen. The deposit is returned in May, after the walk through.';
  const cite = {
    sourceId: 'message:m1',
    quote: 'dues are $450',
    start: 0,
    end: 4,
  };

  it('goes back once, with what was wrong, and the next one stands', async () => {
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')] }),
      { text: [long], then: round({ text: long }) },
      round({ text: 'You owe $450.', citations: [cite] }),
    ]);
    const { events, outcome } = await run(loop, input());

    expect(prompts).toHaveLength(3);
    expect(prompts[2].rounds.at(-1)).toMatchObject({ results: [] });
    expect(prompts[2].rounds.at(-1)?.appNote).toContain(
      'nothing in it cites a source',
    );
    // It may still read.
    expect(prompts[2].mustAnswer).toBeUndefined();
    // What was written is taken off the member's screen.
    expect(events.map((event) => event.type)).toContain('discard');
    expect(outcome?.stop).toBe('answered');
    expect(outcome?.result).toMatchObject({ text: 'You owe $450.' });
  });

  it('goes back once only', async () => {
    const { loop, prompts } = build([round({ text: long })]);
    const { outcome } = await run(loop, input());
    expect(prompts).toHaveLength(2);
    expect(outcome?.stop).toBe('answered');
  });

  it('asks once more when nothing was written, and leaves the empty reply out', async () => {
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')] }),
      round({ text: ' ' }),
      round({ text: 'You owe $450.', citations: [cite] }),
    ]);
    const { outcome } = await run(loop, input());

    expect(prompts).toHaveLength(3);
    expect(prompts[2].rounds).toHaveLength(1);
    expect(prompts[2].rounds[0].appNote).toContain('you wrote no answer');
    expect(prompts[2].mustAnswer).toBeUndefined();
    expect(outcome?.result).toMatchObject({ text: 'You owe $450.' });
  });

  it('stops after a second empty reply', async () => {
    const { loop, prompts } = build([
      round({ toolCalls: [call('search_messages')] }),
      round({ text: '' }),
      round({ text: '' }),
    ]);
    const { outcome } = await run(loop, input());
    expect(prompts).toHaveLength(3);
    expect(outcome?.stop).toBe('answered');
  });

  it('goes back when what it cited was not there', async () => {
    const { loop, prompts } = build([
      round({ text: 'You owe $450.', droppedCitations: 1 }),
      round({ text: 'I could not find that.' }),
    ]);
    await run(loop, input());
    expect(prompts).toHaveLength(2);
  });

  it.each([
    ['a short reply', round({ text: 'Which Sam do you mean?' })],
    ['one that was cut short', round({ text: long, truncated: true })],
    ['one that cites', round({ text: long, citations: [cite] })],
  ])('leaves %s alone', async (_what, answer) => {
    const { loop, prompts } = build([answer]);
    await run(loop, input());
    expect(prompts).toHaveLength(1);
  });

  it('leaves an answer about a photo alone, and one with a contact card', async () => {
    const photo = build([round({ text: long })]);
    await run(
      photo.loop,
      input({
        messages: [
          {
            role: 'user',
            content: 'What is this?',
            images: [{ mediaType: 'image/png', data: '' }] as never,
          },
        ],
      }),
    );
    expect(photo.prompts).toHaveLength(1);

    const contact = build([
      round({ toolCalls: [call('member_contact')] }),
      round({ text: long }),
    ]);
    await run(
      contact.loop,
      input({
        tools: [
          tool('member_contact', () =>
            Promise.resolve(
              found({
                contacts: [
                  { userId: 'sam', name: 'Sam Park', email: null, phone: null },
                ],
              }),
            ),
          ),
        ],
      }),
    );
    expect(contact.prompts).toHaveLength(2);
  });

  describe('once the turn may read no more', () => {
    const answered = [
      round({ text: long }),
      round({ text: 'You owe $450.', citations: [cite] }),
    ];
    /** The last request asks for the answer, from what the turn has. */
    const expectWrittenFromWhatItHas = (prompts: readonly AiAgentPrompt[]) => {
      expect(prompts.at(-1)?.mustAnswer).toBe(true);
      expect(prompts.at(-1)?.rounds.at(-1)).toMatchObject({ results: [] });
      const note = prompts.at(-1)?.rounds.at(-1)?.appNote;
      expect(note).toContain('nothing in it cites a source');
      expect(note).toContain('nothing more to read');
      expect(note).not.toContain('Read what you still need');
    };

    it('goes back once after the last round, without its tools', async () => {
      const { loop, prompts } = build([
        ...Array.from({ length: AGENT_MAX_ROUNDS - 1 }, (_, n) =>
          round({ toolCalls: [call('search_messages', { query: `q${n}` })] }),
        ),
        ...answered,
      ]);
      const { outcome } = await run(loop, input());
      expect(prompts).toHaveLength(AGENT_MAX_ROUNDS + 1);
      expectWrittenFromWhatItHas(prompts);
      expect(outcome?.stop).toBe('round_limit');
      expect(outcome?.result).toMatchObject({ text: 'You owe $450.' });
    });

    it('goes back once after its last read', async () => {
      const { loop, prompts } = build([
        round({
          toolCalls: Array.from({ length: AGENT_MAX_CALLS }, (_, n) =>
            call('search_messages', { query: `q${n}` }, `c${n}`),
          ),
        }),
        ...answered,
      ]);
      const { outcome } = await run(loop, input());
      expect(prompts).toHaveLength(3);
      expectWrittenFromWhatItHas(prompts);
      expect(outcome?.stop).toBe('call_limit');
    });

    it('goes back without its tools when writing it took the time there was', async () => {
      const { loop, prompts } = build([
        round({ toolCalls: [call('search_messages')] }),
        ...answered,
      ]);
      // The time runs out while the first answer is on its way.
      const clock = () => (prompts.length < 2 ? 0 : AGENT_READ_BUDGET_MS);
      const { outcome } = await run(loop, input({ clock }));
      expect(prompts).toHaveLength(3);
      expect(prompts[1].mustAnswer ?? false).toBe(false);
      expectWrittenFromWhatItHas(prompts);
      expect(outcome?.stop).toBe('time_limit');
    });

    it('goes back once when the time was gone before it wrote', async () => {
      const { loop, prompts } = build([
        round({ toolCalls: [call('search_messages')] }),
        ...answered,
      ]);
      // The time runs out during the first read.
      const clock = () => (prompts.length < 1 ? 0 : AGENT_READ_BUDGET_MS);
      const { outcome } = await run(loop, input({ clock }));
      expect(prompts).toHaveLength(3);
      expect(prompts[1].mustAnswer).toBe(true);
      expectWrittenFromWhatItHas(prompts);
      expect(outcome?.stop).toBe('time_limit');
      expect(outcome?.result).toMatchObject({ text: 'You owe $450.' });
    });
  });
});

describe('AgentLoopService: cards', () => {
  it('runs a propose call, tells the model what came of it, and returns the card', async () => {
    const task = proposer(() => Promise.resolve(made('s1')));
    const { loop, prompts } = build([
      round({ toolCalls: [call('create_task', { title: 'Book the bus' })] }),
      round({ text: 'The card is ready.' }),
    ]);

    const { events, outcome } = await run(
      loop,
      input({ tools: [tool('search_messages'), task] }),
    );

    expect(task.propose).toHaveBeenCalledWith(
      { title: 'Book the bus' },
      expect.objectContaining({ chapterId: CHAPTER, userId: USER }),
    );
    expect(events[0]).toEqual({
      type: 'tool',
      call: 1,
      name: 'create_task',
      reading: 'Working out the task',
      effect: 'propose',
    });
    // A card is the turn's, not a read: nothing says it ended.
    expect(events.some((event) => event.type === 'read')).toBe(false);
    // The model reads the tool's line and no source: a card is not a fact.
    expect(prompts[1].rounds[0].results).toEqual([
      { callId: 'call-create_task', sources: [], note: 'A card is ready.' },
    ]);
    expect(outcome?.cards).toEqual([card('s1')]);
    expect(outcome?.sources).toEqual([]);
    expect(outcome?.rounds[0].calls[0]).toMatchObject({
      tool: 'create_task',
      outcome: 'ok',
      proposed: true,
    });
  });

  it('makes cards one at a time, in the order asked, and no more than the turn may come with', async () => {
    const order: string[] = [];
    let running = 0;
    let most = 0;
    const task = proposer(async (args) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running -= 1;
      order.push(args.title);
      return made(args.title);
    });
    const { loop, prompts } = build([
      round({
        toolCalls: [
          call('create_task', { title: 'a' }, 'c1'),
          call('create_task', { title: 'b' }, 'c2'),
          call('create_task', { title: 'c' }, 'c3'),
        ],
      }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [task], maxCards: 2 }));

    expect(most).toBe(1);
    expect(order).toEqual(['a', 'b']);
    expect(outcome?.cards).toEqual([card('a'), card('b')]);
    expect(prompts[1].rounds[0].results[2]).toEqual({
      callId: 'c3',
      sources: [],
      note: 'No more cards can be made for this answer.',
      failed: true,
    });
    expect(outcome?.rounds[0].calls[2]).toMatchObject({
      tool: 'create_task',
      outcome: 'over_limit',
    });
  });

  it('makes ten cards after its reads, which bound only reads (#6099)', async () => {
    const task = proposer((args) => Promise.resolve(made(args.title)));
    const titles = Array.from({ length: 10 }, (_, i) => `t${i}`);
    const { loop } = build([
      round({
        toolCalls: [
          call('search_messages', { query: 'IFC' }, 'r1'),
          call('search_messages', { query: 'rush' }, 'r2'),
        ],
      }),
      round({
        toolCalls: titles.map((title) =>
          call('create_task', { title }, `c-${title}`),
        ),
      }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(
      loop,
      input({ tools: [tool('search_messages'), task], maxCards: 10 }),
    );

    expect(outcome?.cards.map((one) => one.status)).toEqual(
      titles.map(() => 'proposed'),
    );
    expect(outcome?.stop).not.toBe('call_limit');
  });

  it('still proposes cards after spending all reads in round 1 (#8409)', async () => {
    const search = tool('search_messages');
    const task = proposer((args) => Promise.resolve(made(args.title)));
    const reads = Array.from({ length: AGENT_MAX_CALLS }, (_, i) =>
      call('search_messages', { query: `q-${i}` }, `r-${i}`),
    );
    const { loop, prompts } = build([
      round({ toolCalls: reads }),
      round({
        toolCalls: [
          call('create_task', { title: 't1' }, 'p1'),
          call('create_task', { title: 't2' }, 'p2'),
          call('create_task', { title: 't3' }, 'p3'),
        ],
      }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [search, task] }));

    expect(outcome?.cards).toEqual([card('t1'), card('t2'), card('t3')]);
    expect(prompts[1].mustAnswer).toBeUndefined();
    expect(outcome?.stop).toBe('answered');
  });

  it('gives one grace round when reads are spent and the model asks only for another read (#8409)', async () => {
    const search = tool('search_messages');
    const task = proposer((args) => Promise.resolve(made(args.title)));
    const reads = Array.from({ length: AGENT_MAX_CALLS }, (_, i) =>
      call('search_messages', { query: `q-${i}` }, `r-${i}`),
    );
    const { loop, prompts } = build([
      round({ toolCalls: reads }),
      round({
        toolCalls: [call('search_messages', { query: 'extra' }, 'r-extra')],
      }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [search, task] }));

    expect(prompts).toHaveLength(3);
    expect(prompts[1].mustAnswer).toBeUndefined();
    expect(prompts[2].rounds[1].results[0]).toEqual(
      expect.objectContaining({
        failed: true,
        note: 'The limit on reads was reached. You can still propose cards, or answer.',
      }),
    );
    expect(prompts[2].mustAnswer).toBe(true);
    expect(outcome?.stop).toBe('call_limit');
  });

  it('sets mustAnswer immediately on spent reads when no propose tool is offered or maxCards is reached (#8409)', async () => {
    const reads = Array.from({ length: AGENT_MAX_CALLS }, (_, i) =>
      call('search_messages', { query: `q-${i}` }, `r-${i}`),
    );

    const noPropose = build([
      round({ toolCalls: reads }),
      round({ text: 'Done.' }),
    ]);
    const noProposeRun = await run(
      noPropose.loop,
      input({ tools: [tool('search_messages')] }),
    );
    expect(noPropose.prompts[1].mustAnswer).toBe(true);
    expect(noProposeRun.outcome?.stop).toBe('call_limit');

    const task = proposer((args) => Promise.resolve(made(args.title)));
    const fullCards = build([
      round({
        toolCalls: [call('create_task', { title: 't1' }, 'p1'), ...reads],
      }),
      round({ text: 'Done.' }),
    ]);
    const fullCardsRun = await run(
      fullCards.loop,
      input({ tools: [tool('search_messages'), task], maxCards: 1 }),
    );
    expect(fullCards.prompts[1].mustAnswer).toBe(true);
    expect(fullCardsRun.outcome?.stop).toBe('call_limit');
  });

  it('ends the turn after a read-only round following a proposal round once reads were spent (#8409)', async () => {
    const search = tool('search_messages');
    const task = proposer((args) => Promise.resolve(made(args.title)));
    const reads = Array.from({ length: AGENT_MAX_CALLS }, (_, i) =>
      call('search_messages', { query: `q-${i}` }, `r-${i}`),
    );
    const { loop, prompts } = build([
      round({ toolCalls: reads }),
      round({ toolCalls: [call('create_task', { title: 't1' }, 'p1')] }),
      round({
        toolCalls: [call('search_messages', { query: 'extra' }, 'r-extra')],
      }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [search, task] }));

    expect(prompts).toHaveLength(4);
    expect(prompts[1].mustAnswer).toBeUndefined();
    expect(prompts[2].mustAnswer).toBeUndefined();
    expect(prompts[3].mustAnswer).toBe(true);
    expect(outcome?.cards).toEqual([card('t1')]);
    expect(outcome?.stop).toBe('call_limit');
  });

  it('stops propose calls two past the cards a turn may come with', async () => {
    const task = proposer(() =>
      Promise.resolve({
        chapterId: CHAPTER,
        card: {
          status: 'unclear' as const,
          action: 'create_task',
          missing: 'title' as const,
        },
        note: 'No card was made.',
      }),
    );
    const { loop } = build([
      round({
        toolCalls: ['a', 'b', 'c', 'd'].map((title) =>
          call('create_task', { title }, title),
        ),
      }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [task], maxCards: 1 }));

    expect(task.propose).toHaveBeenCalledTimes(3);
    expect(outcome?.rounds[0].calls[3]).toMatchObject({
      outcome: 'over_limit',
    });
  });

  it('does not count a propose call that made no card against the limit', async () => {
    const task = proposer((args) =>
      Promise.resolve(
        args.title === 'vague'
          ? {
              chapterId: CHAPTER,
              card: {
                status: 'unclear' as const,
                action: 'create_task',
                missing: 'title' as const,
              },
              note: 'No card was made.',
            }
          : made(args.title),
      ),
    );
    const { loop } = build([
      round({
        toolCalls: [
          call('create_task', { title: 'vague' }, 'c1'),
          call('create_task', { title: 'b' }, 'c2'),
        ],
      }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [task], maxCards: 1 }));

    expect(outcome?.cards.map((made) => made.status)).toEqual([
      'unclear',
      'proposed',
    ]);
    expect(outcome?.rounds[0].calls[0]).toMatchObject({ proposed: false });
  });

  it('never runs a propose tool on arguments its schema refused', async () => {
    const task = proposer(() => Promise.resolve(made('s1')));
    const { loop, prompts } = build([
      round({ toolCalls: [call('create_task', { title: 7 })] }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [task] }));

    expect(task.propose).not.toHaveBeenCalled();
    expect(prompts[1].rounds[0].results[0]).toMatchObject({ failed: true });
    expect(outcome?.cards).toEqual([]);
  });

  it('refuses a tool that neither reads nor proposes, even when it was offered', async () => {
    const writer = {
      ...tool('delete_everything'),
      effect: 'write',
    } as unknown as AgentReadTool;
    const { loop } = build([
      round({ toolCalls: [call('delete_everything')] }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [writer] }));

    expect(
      (writer as unknown as { run: jest.Mock }).run,
    ).not.toHaveBeenCalled();
    expect(outcome?.rounds[0].calls[0]).toMatchObject({
      outcome: 'unknown_tool',
    });
  });

  it('drops a card made in another chapter', async () => {
    const task = proposer(() =>
      Promise.resolve({ ...made('s1'), chapterId: 'chapter-2' }),
    );
    const { loop } = build([
      round({ toolCalls: [call('create_task', { title: 'a' })] }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [task] }));

    expect(outcome?.cards).toEqual([]);
    expect(outcome?.rounds[0].calls[0]).toMatchObject({
      outcome: 'foreign_chapter',
    });
  });

  it('goes on without a card whose tool threw', async () => {
    const task = proposer(() => Promise.reject(new Error('database down')));
    const { loop, prompts } = build([
      round({ toolCalls: [call('create_task', { title: 'a' })] }),
      round({ text: 'Done.' }),
    ]);

    const { outcome } = await run(loop, input({ tools: [task] }));

    expect(prompts[1].rounds[0].results[0]).toEqual({
      callId: 'call-create_task',
      sources: [],
      note: 'The card was not made.',
      failed: true,
    });
    expect(outcome?.cards).toEqual([]);
    expect(outcome?.stop).toBe('answered');
  });

  it('still returns a card made beside a read the gateway refused', async () => {
    const task = proposer(() => Promise.resolve(made('s1')));
    const capped = tool('search_messages', () =>
      Promise.reject(
        new AgentToolUnavailableError({
          status: 'unavailable',
          reason: 'spend_cap',
          detail: 'member_cap',
        }),
      ),
    );
    const { loop } = build([
      round({
        toolCalls: [
          call('search_messages'),
          call('create_task', { title: 'a' }),
        ],
      }),
    ]);

    const { outcome } = await run(loop, input({ tools: [capped, task] }));

    expect(outcome?.stop).toBe('unavailable');
    expect(outcome?.cards).toEqual([card('s1')]);
  });

  it('starts no card for a member who has left', async () => {
    const task = proposer(() => Promise.resolve(made('s1')));
    const gone = new AbortController();
    gone.abort();
    const { loop } = build([
      round({ toolCalls: [call('create_task', { title: 'a' })] }),
    ]);

    await run(loop, input({ tools: [task], signal: gone.signal }));

    expect(task.propose).not.toHaveBeenCalled();
  });
});
