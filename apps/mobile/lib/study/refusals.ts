/**
 * The phone's permanent-refusal readers, bound for `@repo/hooks/study/errors`.
 *
 * That module is platform-free, so it takes the subscription and module gate
 * readers, and the subscription copy, as an argument instead of importing them.
 * This is the one place the phone hands them over.
 */

import type { StudyRefusalReaders } from "@repo/hooks/study/errors";
import { moduleRefusalOf } from "@/lib/module-refusal";
import {
  SUBSCRIPTION_REFUSAL_COPY,
  subscriptionRefusalOf,
} from "@/lib/subscription-refusal";

export const STUDY_REFUSALS: StudyRefusalReaders = {
  subscriptionRefusalOf,
  moduleRefusalOf,
  subscriptionCopy: SUBSCRIPTION_REFUSAL_COPY,
};
