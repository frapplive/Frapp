"use client";

import {
  AI_SETTINGS_COPY,
  AI_SWITCHES,
  CHAT_CARD_WORDS,
  aiSettingsFootnote,
  aiSwitchState,
  can,
  formatAiAnswerDate,
  type AiChapterSwitchKey,
  type AiChapterSwitchValues,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import {
  useAiChapterSettings,
  useAiConsent,
  useUpdateAiChapterSettings,
} from "./use-ai";
import { useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Frapp Intelligence (3F9, #7451; R15Settings): the
 * president's switch for each AI feature family, today's four
 * (`AI_SWITCHES`): Minutes from notes, Questions and requests, Include
 * channel messages (nested under Questions and requests, and waiting on it
 * to be turned on, never off), and Nudges on Activity. Web's page and the
 * phone's screen both draw this model, as today's web AI tab
 * (`settings-ai-tab.tsx`) and the phone's AI screen (`chapter-ai-page.tsx`)
 * drew the same rules from `@repo/validation`.
 *
 * Who reads it is today's: `chapter-config:view` (web's AI tab and the
 * phone's row gate on it); `GET /v1/ai/settings` answers every member, and
 * `can_change` is true only for the president, which the PATCH checks again
 * and records in Logs. A server without AI answers `null`, and the page says
 * so rather than drawing switches that can't apply.
 */
export const CHAPTER_INTELLIGENCE_WORDS = {
  title: "Frapp Intelligence",
  loadFailed: AI_SETTINGS_COPY.loadFailed,
  unavailable: AI_SETTINGS_COPY.unavailable,
  loading: "Loading the chapter's Frapp Intelligence settings",
  /** Under a viewer the page doesn't open to (no `chapter-config:view`). */
  cantOpen: "Your role can't open the chapter's Frapp Intelligence settings.",
  featuresHeading: AI_SETTINGS_COPY.featuresHeading,
  /** Why a control waits while the connection is down. */
  offline: CHAT_CARD_WORDS.offline,
  /** A failed save, as the toast's line: what failed, then why. */
  saveFailed: (reason: string) => `${AI_SETTINGS_COPY.saveFailed}. ${reason}`,
} as const;

/** One switch as both apps draw it. */
export type ChapterIntelligenceRow = {
  key: AiChapterSwitchKey;
  label: string;
  /** The line under it: its promise, and what it waits on when it does. */
  line: string;
  checked: boolean;
  /** Drawn under the switch it depends on (Include channel messages). */
  nested: boolean;
  /** The switch it depends on is off: drawn quieter. */
  muted: boolean;
  /**
   * It can't be turned on until the switch it depends on is; it can still
   * be turned off, so a president can clear what it would do.
   */
  waits: boolean;
};

/** The four switches in today's order, from the chapter's values. */
export function chapterIntelligenceRows(
  settings: AiChapterSwitchValues | null | undefined,
): ChapterIntelligenceRow[] {
  return AI_SWITCHES.map((entry) => {
    const { checked, parentOff, waitsOnParent } = aiSwitchState(
      entry,
      settings,
    );
    return {
      key: entry.key,
      label: entry.label,
      line: waitsOnParent
        ? `${entry.short} ${AI_SETTINGS_COPY.dependsOnAsk}`
        : entry.short,
      checked,
      nested: entry.dependsOn !== undefined,
      muted: parentOff,
      waits: waitsOnParent,
    };
  });
}

/** Who opens the page: today's `chapter-config:view`. */
export function chapterIntelligenceAccess(
  permissions: readonly string[] | null | undefined,
): { reads: boolean } {
  return { reads: can("chapter-config:view", permissions ?? []) };
}

/** Where the page's read stands. */
export type ChapterIntelligenceStatus =
  "loading" | "error" | "unavailable" | "ready";

export function useChapterIntelligenceSettings({
  tell,
}: {
  tell: (line: string) => void;
}) {
  const granted = useMyPermissions().data?.permissions;
  const access = chapterIntelligenceAccess(
    granted as readonly string[] | undefined,
  );
  const consent = useAiConsent({ enabled: access.reads });
  const aiOn = access.reads && consent.data != null;
  const query = useAiChapterSettings({ enabled: aiOn });
  const update = useUpdateAiChapterSettings();
  const settings = query.data ?? null;

  // The consent read answers whether the server has AI at all; until it
  // has, its own failure is the page's (the switches' read waits on it).
  const read = consent.data === undefined ? consent : query;
  const status: ChapterIntelligenceStatus = !access.reads
    ? "unavailable"
    : consent.data === null || query.data === null
      ? "unavailable"
      : read.data === undefined
        ? read.isError
          ? "error"
          : "loading"
        : "ready";

  return {
    access,
    status,
    rows: chapterIntelligenceRows(settings),
    canChange: settings?.can_change === true,
    footnote: settings
      ? aiSettingsFootnote(
          // Who can change them is the switches' lock, not a sentence here
          // (a fact is not a control, Paul 2026-12-14).
          true,
          settings.updated_at ? formatAiAnswerDate(settings.updated_at) : null,
        )
      : null,
    /** One save at a time: each answer replaces the whole cached row. */
    pending: update.isPending,
    retrying: read.isFetching,
    retry: () => void read.refetch(),
    /** Saves one switch; the server's answer replaces what is drawn. */
    flip: async (key: AiChapterSwitchKey, next: boolean): Promise<boolean> => {
      if (settings?.can_change !== true) return false;
      try {
        await update.mutateAsync({ [key]: next });
        return true;
      } catch (error) {
        tell(CHAPTER_INTELLIGENCE_WORDS.saveFailed(errorCopy(error)));
        return false;
      }
    },
  };
}
