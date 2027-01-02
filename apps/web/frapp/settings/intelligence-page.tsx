"use client";

import {
  INTELLIGENCE_PAGE_WORDS,
  settingsPageById,
  settingsPagePath,
  type SettingsPagesContext,
} from "@repo/hooks";
import { useIntelligenceSettings } from "@repo/hooks/intelligence-settings";
import { FRAPP_AI_COPY } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { useMeetGate } from "../ask/meet-dialog";
import { PRIVACY_URL } from "../legal-links";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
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
import { Footnote } from "./footnote";
import { SkeletonSection } from "./skeleton-section";

/**
 * Your Frapp Intelligence page in the new Frapp (3F3, #7445; R15Settings).
 * On, it is your switch and then Delete your threads in red (Paul's pick on
 * the board, November 30). Off, it is one row. Whoever has the chapter's
 * switches' page also gets a group named for the chapter with how many are on,
 * which opens it. What each does is `useIntelligenceSettings`, which the
 * phone's screen (`apps/mobile/frapp/settings/intelligence-screen.tsx`) draws
 * too.
 *
 * The window lists the page only where the server has AI (its settings'
 * `needsAi`).
 */
export function IntelligencePage({
  context,
}: {
  context: SettingsPagesContext;
}) {
  const { isOffline } = useNetwork();
  const { ensureConsent, consentDialog } = useMeetGate();
  const { status, failed, on, held, flip, remove, chapter } =
    useIntelligenceSettings({
      context,
      isOffline,
      ensureConsent,
      toast,
      errorToast,
    });

  if (status === "loading") {
    return (
      <Skeleton label={FRAPP_AI_COPY.settingsTitle}>
        <TwoColumns
          coming
          first={<SkeletonSection headed={false} rows={2} />}
          side={chapter ? <SkeletonSection rows={1} /> : null}
        />
      </Skeleton>
    );
  }
  if (status === "offline") {
    return <EmptyLine line={FRAPP_AI_COPY.offlineDescription} />;
  }
  if (failed) {
    return (
      <ErrorCard
        title={FRAPP_AI_COPY.loadFailed}
        error={failed.error}
        onRetry={failed.retry}
        retrying={failed.retrying}
      />
    );
  }
  if (status === "unavailable") return null;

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
                    disabled={held}
                    onCheckedChange={flip}
                  />
                }
              />
              {on ? (
                <Row
                  size="compact"
                  setting="delete-history"
                  title={INTELLIGENCE_PAGE_WORDS.deleteHistory}
                  danger
                  onOpen={remove.ask}
                />
              ) : null}
            </Group>
            <Footnote>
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
            </Footnote>
          </section>
        }
        side={
          chapter ? (
            <section className="fr:flex fr:flex-col fr:gap-1">
              {chapter.name ? <SectionHeader title={chapter.name} /> : null}
              <Group>
                <Row
                  size="compact"
                  title={INTELLIGENCE_PAGE_WORDS.chapterRow}
                  href={settingsPagePath(
                    settingsPageById("chapter-intelligence"),
                  )}
                  value={chapter.value}
                />
              </Group>
            </section>
          ) : null
        }
      />
      <Dialog
        open={remove.asking}
        onOpenChange={(next) => {
          if (!next) remove.close();
        }}
        busy={remove.pending}
        title={INTELLIGENCE_PAGE_WORDS.deleteHistoryTitle}
        line={remove.line}
        actions={
          <>
            <DialogCancel size="small" disabled={remove.pending} />
            <Button
              label={INTELLIGENCE_PAGE_WORDS.deleteHistoryConfirm}
              size="small"
              variant="danger"
              unmet={remove.unmet}
              pending={remove.pending}
              onClick={remove.confirm}
            />
          </>
        }
      />
      {consentDialog}
    </>
  );
}
