import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import checked from './ai-structured-schemas.checked.json';
import {
  AI_STRUCTURED_SCHEMAS,
  providerSchemaFingerprint,
  structuredModels,
} from './ai-structured-schemas';

const RECHECK =
  'Run `npm run infisical -- run --env=staging --path=/ -- npm run check:ai-schemas -w apps/api` ' +
  'and commit the updated ai-structured-schemas.checked.json.';

/** Every non-spec source file under src/. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

describe('AI reply formats checked against the provider', () => {
  // The provider refuses a format past a grammar size it does not publish,
  // and only a real call can tell (`ai-structured-schemas.ts`). A format
  // changed since its last check fails here until it is checked again.
  it.each(Object.keys(AI_STRUCTURED_SCHEMAS))(
    '%s matches the format last accepted by the provider',
    (name) => {
      const fingerprint = providerSchemaFingerprint(
        AI_STRUCTURED_SCHEMAS[name],
      );
      const last = (checked.fingerprints as Record<string, string>)[name];
      if (fingerprint !== last) {
        throw new Error(
          `${name}'s reply format changed since the provider last accepted it. ${RECHECK}`,
        );
      }
    },
  );

  it('was checked on every model a structured task runs on', () => {
    if (JSON.stringify(checked.models) !== JSON.stringify(structuredModels())) {
      throw new Error(
        `Structured tasks now run on ${structuredModels().join(', ')}, but the formats were checked on ${checked.models.join(', ')}. ${RECHECK}`,
      );
    }
  });

  it('lists every schema a structured call passes', () => {
    // A schema missing from the list is never checked, which is how a
    // format grows past the limit unseen.
    const passed = new Set<string>();
    for (const file of sourceFiles(__dirname)) {
      const text = readFileSync(file, 'utf8');
      if (!text.includes('generateObject')) continue;
      for (const match of text.matchAll(/\bschema:\s*([A-Z]\w*Schema)\b/g)) {
        passed.add(match[1]);
      }
    }
    expect(passed.size).toBeGreaterThan(0);
    const missing = [...passed].filter(
      (name) => !(name in AI_STRUCTURED_SCHEMAS),
    );
    expect(missing).toEqual([]);
  });
});
