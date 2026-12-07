import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  AI_STRUCTURED_SCHEMAS,
  providerSchemaFingerprint,
} from './ai-structured-schemas';
import { providerAcceptsSchema } from './infrastructure/ai/anthropic-language-model';

/**
 * Sends every structured reply format to the real provider and reports which
 * it refuses (`ai-structured-schemas.ts` says why). Needs ANTHROPIC_API_KEY
 * (Infisical); each call stops at one output token, so a run costs cents. On
 * success it writes the fingerprints `ai-structured-schemas.spec.ts` checks.
 *
 *   ANTHROPIC_API_KEY=... npm run check:ai-schemas -w apps/api
 *
 * AI_SCHEMA_CHECK_MODEL picks the model (default: the minutes draft's).
 */
async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.log('ANTHROPIC_API_KEY is not set');
    process.exit(2);
  }
  const model = process.env.AI_SCHEMA_CHECK_MODEL ?? 'claude-opus-5-5';
  const fingerprints: Record<string, string> = {};
  let refused = 0;
  for (const [name, schema] of Object.entries(AI_STRUCTURED_SCHEMAS)) {
    const result = await providerAcceptsSchema(
      apiKey,
      model,
      z.toJSONSchema(schema),
    );
    if (result.ok) {
      fingerprints[name] = providerSchemaFingerprint(schema);
      console.log(`ok       ${name}`);
    } else {
      refused += 1;
      console.log(`REFUSED  ${name} ${result.said.slice(0, 200)}`);
    }
  }
  if (refused > 0) {
    console.log(`${refused} schema(s) refused; nothing written`);
    process.exit(1);
  }
  const file = join(__dirname, 'ai-structured-schemas.checked.json');
  writeFileSync(file, `${JSON.stringify({ model, fingerprints }, null, 2)}\n`);
  console.log(`all accepted; wrote ${file}`);
}

void main();
