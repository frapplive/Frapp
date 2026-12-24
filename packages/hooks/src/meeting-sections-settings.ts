"use client";

import {
  ALWAYS_MEETING_SECTIONS,
  LOCKED_WORDS,
  MEETING_SECTION_HINTS,
  MEETING_SECTIONS,
  MEETING_SECTIONS_COPY,
  can,
  normalizeMeetingSections,
  type MeetingSectionKey,
} from "@repo/validation";
import { useChatOnly } from "./chapter-gates";
import { failureLine } from "./error-copy";
import { useMeetingTemplate, useSetMeetingTemplate } from "./use-meetings";
import { useMyPermissions } from "./use-user";
import type { Tell } from "./use-failure-line";

/**
 * Settings › Chapter › Meetings (3F8, #7450): its Rules are the sections
 * every meeting's minutes show (`spec/behavior/meetings.md` § The
 * template). A switch saves when it flips; a section switched off keeps
 * what earlier minutes wrote in it. Web's page and the phone's screen both
 * draw this model, as today's module pages did
 * (`meeting-sections-rules.tsx`, `meeting-sections.tsx`).
 */
export const MEETING_SECTIONS_WORDS = {
  ...MEETING_SECTIONS_COPY,
  shown: (count: number) => `${count} of ${MEETING_SECTIONS.length}`,
  loadFailed: "Couldn't load the minutes sections.",
  cantChange: LOCKED_WORDS.why,
} as const;

/** One section's row: always shown, or a switch. */
export type MeetingSectionRow = {
  key: MeetingSectionKey;
  label: string;
  hint: string;
  always: boolean;
  on: boolean;
};

/**
 * Who reads the sections: `members:view` (the meetings routes) with
 * `chapter-config:view`, as today's page; who switches them:
 * `chapter-config:manage`. Meetings must be on, since its routes refuse
 * every read while it is off.
 */
export function meetingSectionsAccess(
  permissions: readonly string[] | null | undefined,
): { reads: boolean; manages: boolean } {
  const granted = permissions ?? [];
  return {
    reads: can("members:view", granted) && can("chapter-config:view", granted),
    manages: can("chapter-config:manage", granted),
  };
}

/** The sections a template shows, with a flip of one applied. */
export function meetingSectionsAfter(
  shown: ReadonlySet<MeetingSectionKey>,
  key: MeetingSectionKey,
  next: boolean,
): MeetingSectionKey[] {
  return MEETING_SECTIONS.map((section) => section.key).filter((each) =>
    each === key ? next : shown.has(each),
  );
}

export function useMeetingSectionsSettings({
  enabled = true,
  tell,
}: {
  enabled?: boolean;
  tell: Tell;
}) {
  const granted = useMyPermissions().data?.permissions;
  const chatOnly = useChatOnly();
  const granting = meetingSectionsAccess(granted as string[] | undefined);
  const access = { ...granting, manages: granting.manages && !chatOnly };
  const query = useMeetingTemplate({ enabled: enabled && access.reads });
  const set = useSetMeetingTemplate();
  const shown = query.data
    ? new Set(normalizeMeetingSections(query.data.sections))
    : null;
  const rows: MeetingSectionRow[] = MEETING_SECTIONS.map((section) => ({
    key: section.key,
    label: section.label,
    hint: MEETING_SECTION_HINTS[section.key],
    always: ALWAYS_MEETING_SECTIONS.includes(section.key),
    on: shown?.has(section.key) ?? false,
  }));
  return {
    access,
    query,
    rows,
    count: shown ? MEETING_SECTIONS_WORDS.shown(shown.size) : null,
    pending: set.isPending,
    flip: async (key: MeetingSectionKey, next: boolean): Promise<boolean> => {
      if (!shown || !access.manages) return false;
      try {
        await set.mutateAsync(meetingSectionsAfter(shown, key, next));
        return true;
      } catch (error) {
        tell(failureLine(error, MEETING_SECTIONS_WORDS.failed), "failed");
        return false;
      }
    },
  };
}
