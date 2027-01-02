"use client";

import { useState } from "react";
import {
  AI_SWITCHES,
  FRAPP_AI_COPY,
  OFFLINE_WORD,
  aiSwitchesInEffect,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { useReadStatus } from "./first-try";
import { listedHere, type SettingsPagesContext } from "./settings-pages";
import { settingEntryById } from "./settings-search";
import { INTELLIGENCE_PAGE_WORDS as WORDS } from "./settings-user-pages";
import { useAiChapterSettings, useAiConsent, useFrappAiChoice } from "./use-ai";
import { useDeleteAllAskConversations } from "./use-ask-history";
import { useCurrentChapter } from "./use-chapters";
import type { SaysToasts } from "./use-failure-line";
import { useOneSend } from "./use-one-send";

/**
 * Your Frapp Intelligence page (3F3, #7445; R15Settings), worked out once for
 * web's page (`apps/web/frapp/settings/intelligence-page.tsx`) and the phone's
 * screen (`apps/mobile/frapp/settings/intelligence-screen.tsx`): your own
 * switch, one answer across every chapter you're in (`spec/behavior/ai.md`
 * § Consent), Delete your threads while it is on, and the row that opens the
 * chapter's switches, whatever your own answer.
 *
 * Turning it on opens Meet Frapp Intelligence (`ensureConsent`, each app's
 * `useMeetGate`), so the yes is given where the companies are named, as
 * everywhere else. Turning it off is immediate.
 */
export function useIntelligenceSettings({
  context,
  isOffline,
  ensureConsent,
  toast,
  errorToast,
}: {
  context: SettingsPagesContext;
  isOffline: boolean;
  ensureConsent: () => Promise<boolean>;
} & Pick<SaysToasts, "toast" | "errorToast">) {
  const consent = useAiConsent();
  const read = useReadStatus(consent, isOffline);
  const { notNow } = useFrappAiChoice();
  const turningOff = useOneSend();
  const chapterName = useCurrentChapter().data?.name ?? null;
  // The president, who changes them, and whoever reads the chapter's config
  // (#7900); never in a council, which has no AI.
  const hasChapter = listedHere(settingEntryById("chapter-ai")!, context);
  const chapterAi = useAiChapterSettings({ enabled: hasChapter });
  const chapterRead = useReadStatus(chapterAi, isOffline).status;
  const { mutateAsync: deleteAll } = useDeleteAllAskConversations();
  const deleting = useOneSend();
  const [asking, setAsking] = useState(false);

  const turnOn = async () => {
    try {
      if (!(await ensureConsent())) return;
    } catch (error) {
      errorToast({
        line: failureLine(error, FRAPP_AI_COPY.saveFailed),
        track: "intelligence-settings: not turned on",
      });
      return;
    }
    toast({
      line: FRAPP_AI_COPY.turnedOn,
      track: "intelligence-settings: turned on",
    });
  };

  const turnOff = () =>
    turningOff.send(notNow, {
      done: () =>
        toast({
          line: FRAPP_AI_COPY.turnedOff,
          track: "intelligence-settings: turned off",
        }),
      failed: (error) =>
        errorToast({
          line: failureLine(error, FRAPP_AI_COPY.turnOffFailed),
          track: "intelligence-settings: not turned off",
        }),
    });

  return {
    /** `unavailable` is a server with no AI: there is nothing to turn on. */
    status: consent.data === null ? ("unavailable" as const) : read.status,
    /** Why the page couldn't be read, for its error card. */
    failed: read.failed,
    on: consent.data?.answer === "yes",
    /** The switch waits: for the connection, or for its own last press. */
    held: isOffline || turningOff.pending,
    flip: (next: boolean) => void (next ? turnOn() : turnOff()),
    /** Delete your threads: asked first, then every one kept in this chapter. */
    remove: {
      asking,
      ask: () => setAsking(true),
      close: () => setAsking(false),
      line: WORDS.deleteHistoryLine(chapterName),
      /** On its way: the question can't be left until it has an answer. */
      pending: deleting.pending,
      /** Why Delete can't be pressed, as its hover word. */
      unmet: isOffline && !deleting.pending ? OFFLINE_WORD : null,
      confirm: () =>
        void deleting.send(() => deleteAll(), {
          done: (count) => {
            setAsking(false);
            toast({
              line: WORDS.deleted(count),
              track: "intelligence-settings: threads deleted",
            });
          },
          failed: (error) => {
            setAsking(false);
            errorToast({
              line: failureLine(error, WORDS.deleteFailed),
              track: "intelligence-settings: threads not deleted",
            });
          },
        }),
    },
    /**
     * The row to the chapter's switches, under the chapter's name, for whoever
     * has their page. `value` is how many are on: `null` until that is read,
     * and a dash when it can't be.
     */
    chapter: hasChapter
      ? {
          name: chapterName,
          value: chapterAi.data
            ? WORDS.chapterValue(
                aiSwitchesInEffect(chapterAi.data),
                AI_SWITCHES.length,
              )
            : chapterRead === "error" || chapterRead === "offline"
              ? WORDS.chapterValueUnknown
              : null,
        }
      : null,
  };
}
