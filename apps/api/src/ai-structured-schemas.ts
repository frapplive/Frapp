import { createHash } from 'node:crypto';
import type { LanguageModelTool } from '#domain/adapters/language-model.interface';
import { AI_MODEL_CATALOG } from '#domain/constants/ai-model-catalog';
import { MeetingDraftOutputSchema } from '@repo/validation';
import { z } from 'zod';
import { actProposeTools } from './application/services/act/act-agent-tools';
import {
  ActMatchSchema,
  ActPlanSchema,
} from './application/services/act/act-prompt';
import type { ActTool } from './application/services/act/act-tool';
import {
  CreateEventActTool,
  CreateTaskActTool,
  GivePointsActTool,
} from './application/services/act/act-tools';
import { toModelTool } from './application/services/ask/agent/agent-loop.service';
import type { AgentReadTool } from './application/services/ask/agent/agent-tool';
import { CHAPTER_AGENT_TOOLS } from './application/services/ask/agent/tools-chapter';
import { CONVERSATION_AGENT_TOOLS } from './application/services/ask/agent/tools-conversations';
import { AskDictationOutputSchema } from './application/services/ask/ask-dictation-prompt';
import { AskPlanSchema } from './application/services/ask/ask-prompt';
import { TaskExtensionReasonOutputSchema } from './application/services/task-extension/task-extension-reason-prompt';
import { AgendaSuggestOutputSchema } from '#domain/utils/agenda-suggestions';
import { BackworkFillOutputSchema } from '#domain/utils/backwork-fill';
import { CatchUpOutputSchema } from '#domain/utils/chat-catch-up';
import { NudgeLineSchema } from '#domain/utils/member-nudge-items';
import { NudgeOutputSchema } from '#domain/utils/member-nudge';
import { ReviewedMinutesSchema } from '#domain/utils/minutes-draft-review';
import { MinutesNotesOutputSchema } from '#domain/utils/minutes-notes';
import { toProviderSchema } from './infrastructure/ai/anthropic-language-model';

/**
 * Every reply format a structured AI call sends the provider, by name.
 *
 * The provider compiles each into a grammar and refuses one past a size it
 * does not publish ("The compiled grammar is too large"), before the model
 * runs. Nothing local can tell how close a schema is to that limit: the
 * minutes draft crossed it twice (#6539, then #6696's `tell`), and every
 * draft failed until someone noticed. So a change to any of these formats,
 * or to the models structured tasks run on, is checked against the real
 * provider before it ships:
 *
 *   npm run infisical -- run --env=staging --path=/ -- npm run check:ai-schemas -w apps/api
 *
 * and `ai-structured-schemas.spec.ts` fails until the checked fingerprints
 * are committed. The spec also fails when a `generateObject` call passes a
 * schema this list leaves out.
 */
export const AI_STRUCTURED_SCHEMAS: Readonly<Record<string, z.ZodType>> = {
  ActMatchSchema,
  ActPlanSchema,
  AgendaSuggestOutputSchema,
  AskDictationOutputSchema,
  AskPlanSchema,
  BackworkFillOutputSchema,
  CatchUpOutputSchema,
  MeetingDraftOutputSchema,
  MinutesNotesOutputSchema,
  NudgeLineSchema,
  NudgeOutputSchema,
  ReviewedMinutesSchema,
  TaskExtensionReasonOutputSchema,
};

/** The schema exactly as the Anthropic adapter sends it (`ai-gateway` → adapter). */
export function providerSchemaOf(schema: z.ZodType): Record<string, unknown> {
  return toProviderSchema(z.toJSONSchema(schema));
}

/** A short fingerprint of what the provider is sent for one schema. */
export function providerSchemaFingerprint(schema: z.ZodType): string {
  return createHash('sha256')
    .update(JSON.stringify(providerSchemaOf(schema)))
    .digest('hex')
    .slice(0, 16);
}

/**
 * Every model a structured task runs on with the Anthropic adapter, from the
 * catalog: each format is checked against each, since a grammar limit need
 * not be the same for every model.
 */
export function structuredModels(): string[] {
  const models = new Set<string>();
  for (const entry of Object.values(AI_MODEL_CATALOG)) {
    if (entry.kind === 'structured' && entry.provider === 'anthropic') {
      models.add(entry.model);
    }
  }
  return [...models].sort();
}

const AGENT_READ_TOOL_CLASSES = [
  ...CHAPTER_AGENT_TOOLS,
  ...CONVERSATION_AGENT_TOOLS,
] as const;

const AGENT_ACT_TOOL_CLASSES = [
  GivePointsActTool,
  CreateTaskActTool,
  CreateEventActTool,
] as const;

function collectAgentModelTools(): Readonly<Record<string, LanguageModelTool>> {
  const readTools = AGENT_READ_TOOL_CLASSES.map(
    (Tool) =>
      new (Tool as unknown as new (...services: never[]) => AgentReadTool)(),
  );
  const actTools = AGENT_ACT_TOOL_CLASSES.map(
    (Tool) => new (Tool as unknown as new (...services: never[]) => ActTool)(),
  );
  const proposeTools = actProposeTools(actTools, {} as never);
  const modelTools = [...readTools, ...proposeTools]
    .map((tool) => toModelTool(tool))
    .sort((a, b) => a.name.localeCompare(b.name));

  const byName: Record<string, LanguageModelTool> = {};
  for (const tool of modelTools) {
    byName[tool.name] = tool;
  }
  return byName;
}

/**
 * Every `ask.agent` tool definition as `toModelTool` builds it (chapter read
 * tools, conversation read tools, and act propose tools), keyed by tool name.
 */
export const AI_AGENT_TOOL_SCHEMAS: Readonly<
  Record<string, LanguageModelTool>
> = collectAgentModelTools();

/** A short fingerprint of one `ask.agent` tool as sent to the provider. */
export function agentToolFingerprint(tool: LanguageModelTool): string {
  return createHash('sha256')
    .update(JSON.stringify(tool))
    .digest('hex')
    .slice(0, 16);
}

/** Every model an agent task (`ask.agent`) runs on with the Anthropic adapter. */
export function agentModels(): string[] {
  const models = new Set<string>();
  for (const entry of Object.values(AI_MODEL_CATALOG)) {
    if (entry.kind === 'agent' && entry.provider === 'anthropic') {
      models.add(entry.model);
    }
  }
  return [...models].sort();
}
