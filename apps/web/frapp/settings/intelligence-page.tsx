"use client";

import { useState } from "react";
import {
  INTELLIGENCE_PAGE_WORDS,
  isSettingListed,
  settingEntryById,
  settingNewWebPath,
  useAiChapterSettings,
  useAiConsent,
  useCurrentChapter,
  useFrappAiChoice,
  type SettingsPagesContext,
  failureLine,
} from "@repo/hooks";
import { useDeleteAllAskConversations } from "@repo/hooks/use-ask-history";
import {
  AI_SWITCHES,
  CONTROL_WORDS,
  FRAPP_AI_COPY,
  aiSwitchesInEffect,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { useMeetGate } from "../ask/meet-dialog";
import { PRIVACY_URL } from "../legal-links";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Dialog } from "@repo/ui/web/dialog";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { errorToast, toast } from "@repo/ui/web/toast";
import { TwoColumns } from "../ui/two-columns";
import { SkeletonSection } from "./skeleton-section";

/**
 * Your Frapp Intelligence page in the new Frapp (3F3, #7445; R15Settings):
 * your own switch, one answer across every chapter you're in
 * (`spec/behavior/ai.md` § Consent). On, it is the switch and then Delete
 * your threads in red (Paul's pick on the board, November 30). Off, it is
 * one row, and turning it on opens Meet Frapp Intelligence, so the yes is
 * given where the companies are named, as everywhere else. Turning it off
 * is immediate.
 *
 * Whoever has the chapter's switches' page (the president, who changes
 * them, and config readers, who read them: `chapter-ai`, #7900) also gets a group named for the chapter with how many are
 * on, which opens Chapter › Frapp Intelligence, whatever their own answer:
 * the door is to the chapter's switches, not theirs. Gated on the page's
 * own listing, so it never opens onto "Your role can't change anything".
 *
 * The window lists the page only where the server has AI (its settings'
 * `needsAi`). The phone's page is
 * `apps/mobile/frapp/settings/intelligence-screen.tsx`.
 */
export function IntelligencePage({
  context,
}: {
  context: SettingsPagesContext;
}) {
  const { isOffline } = useNetwork();
  const consentQuery = useAiConsent();
  const choice = useFrappAiChoice();
  const meet = useMeetGate();
  const consent = consentQuery.data;
  const chapterAi = settingEntryById("chapter-ai");
  const changesChapter =
    !!chapterAi &&
    // A council's routes refuse the chapter's AI switches.
    !context.council &&
    isSettingListed(chapterAi, { ...context, platform: "web" });

  if (consentQuery.isPending) {
    return (
      <Skeleton label={FRAPP_AI_COPY.settingsTitle}>
        <TwoColumns
          coming
          first={<SkeletonSection headed={false} rows={2} />}
          side={changesChapter ? <SkeletonSection rows={1} /> : null}
        />
      </Skeleton>
    );
  }
  if (consentQuery.isError && consent === undefined) {
    return isOffline ? (
      <EmptyLine line={FRAPP_AI_COPY.offlineDescription} />
    ) : (
      <ErrorCard
        title={FRAPP_AI_COPY.loadFailed}
        error={consentQuery.error}
        onRetry={() => void consentQuery.refetch()}
        retrying={consentQuery.isFetching}
      />
    );
  }
  // `null` is a server with no AI: there is nothing to turn on.
  if (!consent) return null;
  const on = consent.answer === "yes";

  async function turnOn() {
    try {
      const yes = await meet.ensureConsent();
      if (yes) toast({ line: FRAPP_AI_COPY.turnedOn });
    } catch (error) {
      errorToast({
        line: failureLine(error, FRAPP_AI_COPY.saveFailed),
        track: "intelligence-page: save failed",
      });
    }
  }

  async function turnOff() {
    try {
      await choice.notNow();
      toast({ line: FRAPP_AI_COPY.turnedOff });
    } catch (error) {
      errorToast({
        line: failureLine(error, FRAPP_AI_COPY.turnOffFailed),
      });
    }
  }

  return (
    <>
      <TwoColumns
        first={
          <section className="fr:flex fr:flex-col fr:gap-1">
            <Group>
              <Row
                size="compact"
                setting="frapp-ai"
                title={FRAPP_AI_COPY.settingsSwitch}
                meta={FRAPP_AI_COPY.settingsCaption}
                wrap="whole"
                trailing={
                  <Switch
                    label={FRAPP_AI_COPY.settingsSwitch}
                    checked={on}
                    disabled={isOffline || choice.pending}
                    onCheckedChange={(next) =>
                      void (next ? turnOn() : turnOff())
                    }
                  />
                }
              />
              {on ? <DeleteThreadsRow /> : null}
            </Group>
            <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
              {FRAPP_AI_COPY.settingsFootnote}{" "}
              <a
                href={PRIVACY_URL}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  "fr:rounded-chip fr:text-text fr:underline fr:underline-offset-2",
                  FOCUS_CLASS,
                )}
              >
                {FRAPP_AI_COPY.privacyLink}
              </a>
              .
            </p>
          </section>
        }
        side={changesChapter ? <ChapterSwitchesRow /> : null}
      />
      {meet.consentDialog}
    </>
  );
}

/**
 * Delete your threads, in red: asks first, then deletes every one kept
 * for you in this chapter and says how many went.
 */
function DeleteThreadsRow() {
  const chapter = useCurrentChapter().data as
    { name?: string | null } | undefined;
  const remove = useDeleteAllAskConversations();
  const [asking, setAsking] = useState(false);
  const confirm = () => {
    setAsking(false);
    remove.mutate(undefined, {
      onSuccess: (count) =>
        toast({
          line: INTELLIGENCE_PAGE_WORDS.deleted(count),
          track: "intelligence-page: deleted",
        }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, INTELLIGENCE_PAGE_WORDS.deleteFailed),
          track: "intelligence-page: delete failed",
        }),
    });
  };
  return (
    <>
      <Row
        size="compact"
        setting="delete-history"
        title={INTELLIGENCE_PAGE_WORDS.deleteHistory}
        danger
        onOpen={remove.isPending ? undefined : () => setAsking(true)}
      />
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={INTELLIGENCE_PAGE_WORDS.deleteHistoryTitle}
        line={INTELLIGENCE_PAGE_WORDS.deleteHistoryLine(chapter?.name)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              size="small"
              onClick={() => setAsking(false)}
            />
            <Button
              label={INTELLIGENCE_PAGE_WORDS.deleteHistoryConfirm}
              size="small"
              variant="danger"
              onClick={confirm}
            />
          </>
        }
      />
    </>
  );
}

/**
 * The officer's door to the chapter's switches: "What the chapter has on ·
 * 3 of 4", under the chapter's name. It opens Chapter › Frapp Intelligence
 * where Settings has it, and today's page until then (`settingNewWebPath`).
 */
function ChapterSwitchesRow() {
  const chapter = useCurrentChapter().data as
    { name?: string | null } | undefined;
  const settings = useAiChapterSettings();
  const entry = settingEntryById("chapter-ai");
  const href = entry ? settingNewWebPath(entry) : null;
  if (!href) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      {chapter?.name ? <SectionHeader title={chapter.name} /> : null}
      <Group>
        <Row
          size="compact"
          title={INTELLIGENCE_PAGE_WORDS.chapterRow}
          href={href}
          value={
            settings.data
              ? INTELLIGENCE_PAGE_WORDS.chapterValue(
                  aiSwitchesInEffect(settings.data),
                  AI_SWITCHES.length,
                )
              : null
          }
        />
      </Group>
    </section>
  );
}
