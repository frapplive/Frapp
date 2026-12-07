import { createHash } from 'node:crypto';
import { MeetingDraftOutputSchema } from '@repo/validation';
import { z } from 'zod';
import {
  ActMatchSchema,
  ActPlanSchema,
} from './application/services/act/act-prompt';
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
 * draft failed until someone noticed. So a change to any of these formats is
 * checked against the real provider (`npm run check:ai-schemas -w apps/api`)
 * before it ships, and `ai-structured-schemas.spec.ts` fails until the
 * checked fingerprints are updated. Add a new structured call's schema here.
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
