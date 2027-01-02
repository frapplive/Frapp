import {
  AI_MODEL_CATALOG,
  aiCatalogEntry,
  aiCostMicroUsd,
  aiTranscriptionCostMicroUsd,
  type AiCatalogEntry,
} from './ai-model-catalog';

describe('AI_MODEL_CATALOG', () => {
  const entries = Object.entries(AI_MODEL_CATALOG) as [
    string,
    AiCatalogEntry,
  ][];

  it('names one provider and model for every task', () => {
    for (const [task, entry] of entries) {
      expect(task).toMatch(/^[a-z]+\.[a-z-]+$/);
      expect(entry.model.length).toBeGreaterThan(0);
      if (entry.kind === 'transcription') {
        expect(entry.usdPerAudioHour).toBeGreaterThan(0);
      } else {
        expect(entry.inputUsdPerMillionTokens).toBeGreaterThan(0);
      }
    }
  });

  it('books task extension reasons under the nudges family, not Ask (2026-11-17)', () => {
    // The family picks the chapter switch (`AI_FAMILY_SWITCH`): under `ask`,
    // a chapter with Ask off would send every request to an officer.
    expect(aiCatalogEntry('tasks.extension-reason').family).toBe('nudges');
  });

  it('books dictation cleanup under Ask, as a structured call (#5276)', () => {
    // The family picks the chapter switch the consent check reads: Ask's
    // switch off must stop dictation's cleanup too.
    expect(aiCatalogEntry('ask.dictation').family).toBe('ask');
    expect(aiCatalogEntry('ask.dictation').kind).toBe('structured');
  });

  it('gives every generation task a ceiling on what it may write', () => {
    for (const [, entry] of entries) {
      if (entry.kind === 'embedding' || entry.kind === 'transcription') {
        continue;
      }
      expect(entry.maxOutputTokens).toBeGreaterThan(0);
      expect(entry.outputUsdPerMillionTokens).toBeGreaterThan(0);
    }
  });

  // The corpus column is vector(1536). A different width
  // here would fail at the first insert, long after this file was edited.
  it('embeds the corpus at 1,536 dimensions', () => {
    expect(aiCatalogEntry('corpus.embed')).toMatchObject({
      kind: 'embedding',
      dimensions: 1536,
    });
  });

  // No AI over rush or the vault (the AI build's rules). Backwork's tasks all
  // belong to its upload: the fill and the sort over covered text, and finding
  // the names on a scan, which Paul allowed on 2026-11-16 (#5233) and
  // 2027-01-02 (#9546). Ask still never reads backwork files.
  it("has no task for recruitment or the vault, and only the upload's for backwork", () => {
    for (const [task] of entries) {
      expect(task).not.toMatch(/rush|recruit|vault/);
      if (/backwork/.test(task)) {
        expect([
          'backwork.fill',
          'backwork.find-names',
          'backwork.sort',
        ]).toContain(task);
      }
    }
  });

  it('enables promptCaching only on ask.agent and the backwork text tasks, and only on generation entries', () => {
    const cached = entries
      .filter(([, entry]) => 'promptCaching' in entry && entry.promptCaching)
      .map(([task, entry]) => {
        expect(entry.kind).not.toBe('embedding');
        expect(entry.kind).not.toBe('transcription');
        return task;
      })
      .sort();
    expect(cached).toEqual(['ask.agent', 'backwork.fill', 'backwork.sort']);
  });

  it('defines both cache write and cache read rates on every task with promptCaching', () => {
    const cached = entries.filter(
      ([, entry]) => 'promptCaching' in entry && entry.promptCaching,
    );
    expect(cached.length).toBeGreaterThan(0);
    for (const [, entry] of cached) {
      if (entry.kind === 'embedding' || entry.kind === 'transcription') {
        throw new Error('promptCaching is only valid on generation entries');
      }
      expect(entry.cacheWriteUsdPerMillionTokens).toBeGreaterThan(0);
      expect(entry.cacheReadUsdPerMillionTokens).toBeGreaterThan(0);
    }
  });
});

function tokenEntry(task: Parameters<typeof aiCatalogEntry>[0]) {
  const entry = aiCatalogEntry(task);
  if (entry.kind === 'transcription') throw new Error('not a token task');
  return entry;
}

describe('aiCostMicroUsd', () => {
  it('prices input and output at the catalog rates', () => {
    const entry = tokenEntry('ask.agent');
    // 1,000 in at $2/M and 500 out at $10/M = $0.002 + $0.005.
    expect(
      aiCostMicroUsd(entry, { inputTokens: 1000, outputTokens: 500 }),
    ).toBe(7000);
  });

  it('charges an embedding for its input only', () => {
    const entry = tokenEntry('corpus.embed');
    expect(
      aiCostMicroUsd(entry, { inputTokens: 1000, outputTokens: 999 }),
    ).toBe(150);
  });

  it('rounds up, so a cap is never under-counted', () => {
    const entry = tokenEntry('corpus.embed');
    expect(aiCostMicroUsd(entry, { inputTokens: 1, outputTokens: 0 })).toBe(1);
  });

  it('prices cache reads at 0.05x on Opus and Sonnet and 0.1x on Haiku, and cache writes at 1.25x', () => {
    // Sonnet ($2/M input, $2.50/M write, $0.10/M read, $10/M output):
    // 14,000 cached read = 1,400 micro-USD; 14,000 cache write = 35,000 micro-USD.
    const sonnet = tokenEntry('ask.agent');
    expect(
      aiCostMicroUsd(sonnet, {
        inputTokens: 14_000,
        outputTokens: 0,
        cachedInputTokens: 14_000,
        cacheCreationInputTokens: 0,
      }),
    ).toBe(1_400);
    expect(
      aiCostMicroUsd(sonnet, {
        inputTokens: 14_000,
        outputTokens: 0,
        cachedInputTokens: 0,
        cacheCreationInputTokens: 14_000,
      }),
    ).toBe(35_000);
    // Mixed: 1,000 uncached ($2) + 2,000 write ($2.50) + 10,000 read ($0.10) + 500 out ($10)
    // = 2,000 + 5,000 + 1,000 + 5,000 = 13,000 micro-USD.
    expect(
      aiCostMicroUsd(sonnet, {
        inputTokens: 13_000,
        outputTokens: 500,
        cachedInputTokens: 10_000,
        cacheCreationInputTokens: 2_000,
      }),
    ).toBe(13_000);

    // Opus ($4/M input, $5/M write, $0.20/M read):
    const opus = tokenEntry('minutes.draft');
    expect(
      aiCostMicroUsd(opus, {
        inputTokens: 1_000,
        outputTokens: 0,
        cachedInputTokens: 1_000,
      }),
    ).toBe(200);
    expect(
      aiCostMicroUsd(opus, {
        inputTokens: 1_000,
        outputTokens: 0,
        cacheCreationInputTokens: 1_000,
      }),
    ).toBe(5_000);

    // Haiku ($0.10/M input, $0.125/M write, $0.01/M read):
    const haiku = tokenEntry('agenda.suggest');
    expect(
      aiCostMicroUsd(haiku, {
        inputTokens: 1_000,
        outputTokens: 0,
        cachedInputTokens: 1_000,
      }),
    ).toBe(10);
    expect(
      aiCostMicroUsd(haiku, {
        inputTokens: 1_000,
        outputTokens: 0,
        cacheCreationInputTokens: 1_000,
      }),
    ).toBe(125);
  });

  it('never drops uncached input below zero when cache counts exceed inputTokens', () => {
    const sonnet = tokenEntry('ask.agent');
    // 100 inputTokens with 80 read + 50 write -> uncached clamped to 0:
    // 0 * 2 + 50 * 2.5 + 80 * 0.1 = 125 + 8 = 133.
    expect(
      aiCostMicroUsd(sonnet, {
        inputTokens: 100,
        outputTokens: 0,
        cachedInputTokens: 80,
        cacheCreationInputTokens: 50,
      }),
    ).toBe(133);
  });

  it('applies a single Math.ceil over the whole sum', () => {
    const haiku = tokenEntry('agenda.suggest');
    // 1 uncached (0.1) + 1 write (0.125) + 1 read (0.01) + 1 output (0.5) = 0.735 -> ceil = 1.
    expect(
      aiCostMicroUsd(haiku, {
        inputTokens: 3,
        outputTokens: 1,
        cachedInputTokens: 1,
        cacheCreationInputTokens: 1,
      }),
    ).toBe(1);
  });

  it('prices embeddings at the base input rate even if cache counts are passed', () => {
    const entry = tokenEntry('corpus.embed');
    expect(
      aiCostMicroUsd(entry, {
        inputTokens: 1_000,
        outputTokens: 0,
        cachedInputTokens: 500,
        cacheCreationInputTokens: 200,
      }),
    ).toBe(150);
  });
});

describe('aiTranscriptionCostMicroUsd', () => {
  const entry = aiCatalogEntry('meetings.transcribe');
  if (entry.kind !== 'transcription') throw new Error('not transcription');

  it('prices a recording by its length at the catalog rate per hour', () => {
    // One hour at $0.23.
    expect(aiTranscriptionCostMicroUsd(entry, 3600)).toBe(230_000);
    expect(aiTranscriptionCostMicroUsd(entry, 7200)).toBe(460_000);
  });

  it('rounds up, and charges nothing for nothing', () => {
    expect(aiTranscriptionCostMicroUsd(entry, 1)).toBe(64);
    expect(aiTranscriptionCostMicroUsd(entry, 0)).toBe(0);
  });
});
