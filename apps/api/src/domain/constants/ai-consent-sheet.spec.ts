import { AI_MODEL_CATALOG } from './ai-model-catalog';
import { AI_CONSENT_SHEET, AI_FAMILY_SWITCH } from './ai-consent-sheet';

/**
 * The providers each sheet version covered, by key. A member's Yes is for one
 * version, so adding a provider to a version after members answered it would
 * make their Yes cover a company they were never told about. Add a line here
 * with every new version; never edit an old one.
 */
const SHEET_VERSIONS: Record<number, readonly string[]> = {
  1: ['anthropic', 'google'],
  // #712: AssemblyAI transcribes a meeting's recording.
  2: ['anthropic', 'google', 'assemblyai'],
};

describe('AI_CONSENT_SHEET', () => {
  it('names exactly the providers its version was recorded with', () => {
    // A provider added without a version bump fails here: bump `version` and
    // add its line to SHEET_VERSIONS.
    expect(AI_CONSENT_SHEET.providers.map((p) => p.key)).toEqual(
      SHEET_VERSIONS[AI_CONSENT_SHEET.version],
    );
  });

  it('has a new version only for a change of providers', () => {
    // A version whose providers match the one before would ask every member
    // again for nothing they were not told, such as a new kind of data.
    const versions = Object.keys(SHEET_VERSIONS).map(Number);
    for (const version of versions.filter((v) => v > 1)) {
      expect(SHEET_VERSIONS[version]).not.toEqual(SHEET_VERSIONS[version - 1]);
    }
  });

  it('lists the kinds of data it was last checked against the privacy policy with', () => {
    // A new kind needs no new version (Paul, 2026-12-23). It does need the
    // Frapp Intelligence section of `apps/landing/app/privacy/page.tsx` to
    // name it: change that in the same PR, then add its key here.
    expect(AI_CONSENT_SHEET.data.map((d) => d.key)).toEqual([
      'questions',
      'chapter_records',
      'roster',
      'channel_messages',
      'meetings',
    ]);
  });

  it('is the newest recorded version', () => {
    const newest = Math.max(...Object.keys(SHEET_VERSIONS).map(Number));
    expect(AI_CONSENT_SHEET.version).toBe(newest);
  });

  it('names every provider the model catalog sends data to', () => {
    const named = new Set<string>(AI_CONSENT_SHEET.providers.map((p) => p.key));
    const used = new Set<string>(
      Object.values(AI_MODEL_CATALOG).map((entry) => entry.provider),
    );
    for (const provider of used) expect(named).toContain(provider);
  });

  it('has no duplicate keys', () => {
    const providers = AI_CONSENT_SHEET.providers.map((p) => p.key);
    const data = AI_CONSENT_SHEET.data.map((d) => d.key);
    expect(new Set(providers).size).toBe(providers.length);
    expect(new Set(data).size).toBe(data.length);
  });
});

describe('AI_FAMILY_SWITCH', () => {
  it('puts every catalog task behind a chapter switch', () => {
    for (const entry of Object.values(AI_MODEL_CATALOG)) {
      expect(AI_FAMILY_SWITCH[entry.family]).toBeDefined();
    }
  });
});
