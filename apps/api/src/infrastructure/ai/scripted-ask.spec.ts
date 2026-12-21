import type { LanguageModelRequest } from '#domain/adapters/language-model.interface';
import { scriptedAskAgent } from './scripted-ask';
import type { ScriptedReply } from './scripted-language-model';

type Said = Extract<ScriptedReply, { text: string }>;
type Message = { role: 'user' | 'assistant'; content: string };

const LIVE = ['roster', 'events', 'my_points', 'points_standings', 'my_tasks'];

/** A first round: what the scripted loop asks to read for `messages`. */
const reads = (
  messages: Message[] | string,
  offered: readonly string[] = LIVE,
): string[] =>
  (
    (
      scriptedAskAgent({
        kind: 'agent',
        messages:
          typeof messages === 'string'
            ? [{ role: 'user', content: messages }]
            : messages,
        tools: offered.map((name) => ({
          name,
          description: '',
          inputSchema: {},
        })),
        context: [],
        rounds: [],
      } as unknown as LanguageModelRequest) as Said
    ).toolCalls ?? []
  ).map((call) => call.name);

/** A second round: the answer quoted from what the reads returned. */
const answer = (
  messages: Message[] | string,
  sources: Array<{ id: string; text: string }>,
) =>
  scriptedAskAgent({
    kind: 'agent',
    messages:
      typeof messages === 'string'
        ? [{ role: 'user', content: messages }]
        : messages,
    tools: [],
    context: [],
    rounds: [
      {
        replay: null,
        results: [
          {
            callId: 'scripted-call-1',
            note: null,
            sources: sources.map((source) => ({ ...source, title: 'Source' })),
          },
        ],
      },
    ],
  } as unknown as LanguageModelRequest) as Said;

describe('scriptedAskAgent', () => {
  const request = (rounds: unknown[], mustAnswer = false) =>
    ({
      kind: 'agent',
      messages: [{ role: 'user', content: 'Who is the treasurer?' }],
      tools: ['search_records', 'roster', 'my_dues', 'pay_dues'].map(
        (name) => ({ name, description: '', inputSchema: {} }),
      ),
      context: [],
      rounds,
      ...(mustAnswer ? { mustAnswer: true } : {}),
    }) as unknown as LanguageModelRequest;

  it('first searches for the question and asks for the live reads its words name', () => {
    expect((scriptedAskAgent(request([])) as Said).toolCalls).toEqual([
      {
        id: 'scripted-call-1',
        name: 'search_records',
        input: { query: 'Who is the treasurer?' },
      },
      { id: 'scripted-call-2', name: 'roster', input: {} },
    ]);
  });

  it('picks the live reads from the words of the question', () => {
    expect(reads('Who is the treasurer?')).toEqual(['roster']);
    expect(reads('When is the next chapter meeting?')).toEqual(['events']);
    expect(reads('How many points do I have?')).toEqual(['my_points']);
    expect(reads('Show me the standings')).toEqual(['points_standings']);
    expect(reads('What do the bylaws say about quorum?')).toEqual([]);
    expect(reads('Which of my 3 open tasks is due first?')).toEqual([
      'my_tasks',
    ]);
  });

  it('picks reads for the question, not for what was asked before it', () => {
    expect(
      reads([
        { role: 'user', content: 'Who is the treasurer?' },
        { role: 'assistant', content: 'Devin Okafor.' },
        { role: 'user', content: 'How many points do I have?' },
        { role: 'assistant', content: 'Twelve.' },
        { role: 'user', content: 'What do the bylaws say?' },
      ]),
    ).toEqual([]);
  });

  it('never asks for a read that was not offered', () => {
    expect(
      reads('Who is the treasurer and when is formal?', ['events']),
    ).toEqual(['events']);
  });

  it('then quotes what the reads returned, and calls nothing more', () => {
    const reply = scriptedAskAgent(
      request([
        {
          replay: null,
          results: [
            {
              callId: 'scripted-call-2',
              note: null,
              sources: [
                {
                  id: 'tool:roster',
                  title: 'Roster',
                  text: 'Devin Okafor is the treasurer.',
                },
              ],
            },
          ],
        },
      ]),
    ) as Said;
    expect(reply.toolCalls ?? []).toEqual([]);
    expect(reply.citations).toEqual([
      { sourceId: 'tool:roster', quote: 'Devin Okafor is the treasurer.' },
    ]);
  });

  it('answers with sentences copied from the sources, each cited word for word', () => {
    const reply = answer('What do the bylaws say about quorum?', [
      {
        id: 'p1',
        text: 'Article IV.\nQuorum under the bylaws is two thirds of active members. Meetings are weekly.',
      },
    ]);
    expect(reply.text).toBe(
      'Quorum under the bylaws is two thirds of active members.',
    );
    expect(reply.citations).toEqual([
      {
        sourceId: 'p1',
        quote: 'Quorum under the bylaws is two thirds of active members.',
      },
    ]);
  });

  it('cites nothing when no source shares the question’s words', () => {
    const reply = answer('Where is the spring retreat held?', [
      { id: 'p1', text: 'Quorum is two thirds of active members.' },
    ]);
    expect(reply.citations ?? []).toEqual([]);
  });

  it('reads a follow-up beside the question before it, and a question that stands alone by itself', () => {
    const sources = [
      { id: 'p1', text: 'Quorum for elections is three quarters.' },
      { id: 'p2', text: 'Devin Okafor is the treasurer.' },
    ];
    const after = (question: string) =>
      answer(
        [
          { role: 'user', content: 'What is quorum for elections?' },
          { role: 'assistant', content: 'Three quarters.' },
          { role: 'user', content: question },
        ],
        sources,
      );
    expect(after('And who decides it?').citations).toEqual([
      { sourceId: 'p1', quote: 'Quorum for elections is three quarters.' },
    ]);
    expect(after('Who is the treasurer?').citations).toEqual([
      { sourceId: 'p2', quote: 'Devin Okafor is the treasurer.' },
    ]);
  });

  it('answers without reading when it is told to', () => {
    expect(
      (scriptedAskAgent(request([], true)) as Said).toolCalls ?? [],
    ).toEqual([]);
  });
});
