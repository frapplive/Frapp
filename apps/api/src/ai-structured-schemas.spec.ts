import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import checked from './ai-structured-schemas.checked.json';
import {
  AI_AGENT_TOOL_SCHEMAS,
  AI_STRUCTURED_SCHEMAS,
  agentModels,
  agentToolFingerprint,
  providerSchemaFingerprint,
  structuredModels,
} from './ai-structured-schemas';
import { ACT_TOOL_CLASSES } from './application/services/act/act-tools';
import { CHAPTER_AGENT_TOOLS } from './application/services/ask/agent/tools-chapter';
import { CONVERSATION_AGENT_TOOLS } from './application/services/ask/agent/tools-conversations';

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

describe('ask.agent tool schemas checked against the provider', () => {
  const checkedRecord = checked as {
    toolFingerprints?: Record<string, string>;
    agentModels?: string[];
  };
  const checkedTools = checkedRecord.toolFingerprints;

  it('collects every chapter, conversation, and propose tool', () => {
    const names = Object.keys(AI_AGENT_TOOL_SCHEMAS);
    const expectedCount =
      CHAPTER_AGENT_TOOLS.length +
      CONVERSATION_AGENT_TOOLS.length +
      ACT_TOOL_CLASSES.length;
    expect(names).toHaveLength(expectedCount);
    for (const tool of Object.values(AI_AGENT_TOOL_SCHEMAS)) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.inputSchema).not.toHaveProperty('$schema');
    }
  });

  if (!checkedTools) {
    it.skip(`ask.agent tool schemas have not yet been checked against the provider. ${RECHECK}`, () =>
      undefined);
    return;
  }

  it.each(Object.keys(AI_AGENT_TOOL_SCHEMAS))(
    'tool %s matches the schema last checked for the provider',
    (name) => {
      const fingerprint = agentToolFingerprint(AI_AGENT_TOOL_SCHEMAS[name]);
      const last = checkedTools[name];
      if (fingerprint !== last) {
        throw new Error(
          `ask.agent tool "${name}" changed since its schema was last checked. ${RECHECK}`,
        );
      }
    },
  );

  it('has no stale tool fingerprints for removed tools', () => {
    const extra = Object.keys(checkedTools).filter(
      (name) => !(name in AI_AGENT_TOOL_SCHEMAS),
    );
    expect(extra).toEqual([]);
  });

  it('was checked on every model ask.agent runs on', () => {
    const checkedModels = checkedRecord.agentModels ?? [];
    if (JSON.stringify(checkedModels) !== JSON.stringify(agentModels())) {
      throw new Error(
        `Agent tasks now run on ${agentModels().join(', ')}, but tool schemas were checked on ${checkedModels.join(', ')}. ${RECHECK}`,
      );
    }
  });
});
