import {
  aiCatalogEntry,
  aiCostMicroUsd,
} from '#domain/constants/ai-model-catalog';
import type { AgentLoopOutcome } from './agent-loop.service';
import { agentTurnTrace } from './agent-turn-trace';

describe('agentTurnTrace', () => {
  it('prices each round with cached reads and cache writes the same as the gateway', () => {
    const round1 = {
      outcome: 'ok' as const,
      inputTokens: 15_000,
      outputTokens: 400,
      cachedInputTokens: 0,
      cacheCreationInputTokens: 14_000,
      ms: 800,
      calls: [],
    };
    const round2 = {
      outcome: 'ok' as const,
      inputTokens: 15_500,
      outputTokens: 500,
      cachedInputTokens: 14_000,
      cacheCreationInputTokens: 500,
      ms: 600,
      calls: [],
    };
    const outcome: AgentLoopOutcome = {
      result: {
        status: 'ok',
        text: 'Formal is April 12.',
        citations: [],
        droppedCitations: 0,
        toolCalls: [],
        replay: null,
        truncated: false,
        usage: {
          inputTokens: round2.inputTokens,
          outputTokens: round2.outputTokens,
          cachedInputTokens: round2.cachedInputTokens,
          cacheCreationInputTokens: round2.cacheCreationInputTokens,
        },
      },
      sources: [],
      entities: [],
      contacts: [],
      leftOutMessages: 0,
      unlinkedMessages: 0,
      cards: [],
      stop: 'answered',
      rounds: [round1, round2],
    };

    const trace = agentTurnTrace(
      {
        askId: 'ask-1',
        chapterId: 'chapter-1',
        userId: 'user-1',
        door: 'panel',
        effort: 'default',
        task: 'ask.agent',
        promptVersion: 'ask.agent@v1',
        startedAt: new Date('2026-12-20T00:00:00.000Z'),
        durationMs: 1_400,
        isFollowUp: false,
        toolsOffered: ['search_messages'],
      },
      {
        kind: 'ended',
        outcome,
        status: 'answered',
        citationsKept: 0,
        readChat: false,
        truncated: false,
      },
    );

    const entry = aiCatalogEntry('ask.agent');
    if (entry.kind === 'transcription') throw new Error('not a token task');

    // Round 1 (Sonnet): 1,000 uncached ($2) + 14,000 write ($2.50) + 400 out ($10)
    // = 2,000 + 35,000 + 4,000 = 41,000 micro-USD.
    // Round 2 (Sonnet): 1,000 uncached ($2) + 500 write ($2.50) + 14,000 read ($0.10) + 500 out ($10)
    // = 2,000 + 1,250 + 1,400 + 5,000 = 9,650 micro-USD.
    expect(trace.steps).toEqual([
      expect.objectContaining({
        kind: 'model',
        round: 0,
        inputTokens: 15_000,
        outputTokens: 400,
        cachedInputTokens: 0,
        costMicroUsd: aiCostMicroUsd(entry, round1),
      }),
      expect.objectContaining({
        kind: 'model',
        round: 1,
        inputTokens: 15_500,
        outputTokens: 500,
        cachedInputTokens: 14_000,
        costMicroUsd: aiCostMicroUsd(entry, round2),
      }),
    ]);
    expect(trace.steps[0]).toMatchObject({ costMicroUsd: 41_000 });
    expect(trace.steps[1]).toMatchObject({ costMicroUsd: 9_650 });
  });
});
