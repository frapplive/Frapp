import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  AI_STRUCTURED_SCHEMAS,
  providerSchemaFingerprint,
  structuredModels,
} from './ai-structured-schemas';
import { providerAcceptsSchema } from './infrastructure/ai/anthropic-language-model';

/**
 * Sends every structured reply format to the real provider, on every model a
 * structured task runs on, and reports which it refuses
 * (`ai-structured-schemas.ts` says why). Each call stops at one output token,
 * so a run costs cents. On success it writes the fingerprints and models
 * `ai-structured-schemas.spec.ts` checks. The key comes from Infisical, never
 * typed on the command line:
 *
 *   npm run infisical -- run --env=staging --path=/ -- npm run check:ai-schemas -w apps/api
 */
async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.log('ANTHROPIC_API_KEY is not set: run this through Infisical');
    process.exit(2);
  }
  const models = structuredModels();
  const fingerprints: Record<string, string> = {};
  let refused = 0;
  for (const [name, schema] of Object.entries(AI_STRUCTURED_SCHEMAS)) {
    let accepted = true;
    for (const model of models) {
      const result = await providerAcceptsSchema(
        apiKey,
        model,
        z.toJSONSchema(schema),
      );
      if (!result.ok) {
        accepted = false;
        console.log(
          `REFUSED  ${name} on ${model}: ${result.said.slice(0, 200)}`,
        );
      }
    }
    if (accepted) {
      fingerprints[name] = providerSchemaFingerprint(schema);
      console.log(`ok       ${name}`);
    } else {
      refused += 1;
    }
  }
  if (refused > 0) {
    console.log(`${refused} schema(s) refused; nothing written`);
    process.exit(1);
  }
  const file = join(__dirname, 'ai-structured-schemas.checked.json');
  writeFileSync(file, `${JSON.stringify({ models, fingerprints }, null, 2)}\n`);
  console.log(`all accepted on ${models.join(', ')}; wrote ${file}`);
}

void main();
