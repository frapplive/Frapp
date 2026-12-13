import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  AI_AGENT_TOOL_SCHEMAS,
  AI_STRUCTURED_SCHEMAS,
  agentModels,
  agentToolFingerprint,
  providerSchemaFingerprint,
  structuredModels,
} from './ai-structured-schemas';
import {
  providerAcceptsSchema,
  providerAcceptsTools,
} from './infrastructure/ai/anthropic-language-model';

/**
 * Sends every structured reply format and every `ask.agent` tool schema to the
 * real provider, on every model those tasks run on, and reports which it
 * refuses (`ai-structured-schemas.ts` says why). Each call stops at one output
 * token, so a run costs cents. On success it writes the fingerprints and
 * models `ai-structured-schemas.spec.ts` checks. The key comes from Infisical,
 * never typed on the command line:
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

  const loopModels = agentModels();
  const toolFingerprints: Record<string, string> = {};
  const allTools = Object.values(AI_AGENT_TOOL_SCHEMAS);
  for (const [name, tool] of Object.entries(AI_AGENT_TOOL_SCHEMAS)) {
    let accepted = true;
    for (const model of loopModels) {
      const result = await providerAcceptsTools(apiKey, model, [tool]);
      if (!result.ok) {
        accepted = false;
        console.log(
          `REFUSED  tool:${name} on ${model}: ${result.said.slice(0, 200)}`,
        );
      }
    }
    if (accepted) {
      toolFingerprints[name] = agentToolFingerprint(tool);
      console.log(`ok       tool:${name}`);
    } else {
      refused += 1;
    }
  }

  for (const model of loopModels) {
    const combined = await providerAcceptsTools(apiKey, model, allTools);
    if (!combined.ok) {
      refused += 1;
      console.log(
        `REFUSED  all ${allTools.length} ask.agent tools together on ${model}: ${combined.said.slice(0, 200)}`,
      );
    } else {
      console.log(
        `ok       all ${allTools.length} ask.agent tools on ${model}`,
      );
    }
  }

  if (refused > 0) {
    console.log(`${refused} schema(s) refused; nothing written`);
    process.exit(1);
  }
  const file = join(__dirname, 'ai-structured-schemas.checked.json');
  writeFileSync(
    file,
    `${JSON.stringify(
      {
        models,
        fingerprints,
        agentModels: loopModels,
        toolFingerprints,
      },
      null,
      2,
    )}\n`,
  );
  console.log(
    `all accepted on structured=[${models.join(', ')}] agent=[${loopModels.join(', ')}]; wrote ${file}`,
  );
}

void main();
