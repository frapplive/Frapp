"use client";

import { settingMark } from "@repo/hooks/settings-search";
import {
  CHAPTER_INTELLIGENCE_WORDS as WORDS,
  useChapterIntelligenceSettings,
} from "@repo/hooks/chapter-intelligence-settings";
import { AI_SETTINGS_COPY } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";

/**
 * Settings › Chapter › Frapp Intelligence (3F9, #7451; R15Settings): the
 * president's four switches, today's (`AI_SWITCHES`), each saving the
 * moment it flips, with Include channel messages nested under Questions and
 * requests and waiting on it to be turned on, never off. Not a feature
 * page: no module switch, no tabs, the window's title over it, as Semester.
 *
 * Every officer who opens it reads the switches, so a vice president can
 * tell a member why a feature is missing; only the president changes them
 * (`can_change`, which the PATCH checks again and records in Logs). The
 * model is `@repo/hooks/chapter-intelligence-settings`, which the phone's
 * screen (`apps/mobile/frapp/settings/chapter-intelligence-screen.tsx`)
 * draws too.
 */
export function ChapterIntelligencePage() {
  const { isOffline } = useNetwork();
  const ai = useChapterIntelligenceSettings({ tell });

  if (!ai.access.reads) return <EmptyLine line={WORDS.cantOpen} />;
  if (ai.status === "unavailable") {
    return <EmptyLine line={WORDS.unavailable} />;
  }
  if (ai.status === "loading") {
    return (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    );
  }
  if (ai.status === "error") {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        onRetry={ai.retry}
        retrying={ai.retrying}
      />
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section
        id="settings-chapter-intelligence"
        {...settingMark("chapter-ai")}
        className="fr:flex fr:flex-col fr:gap-1"
      >
        <Group>
          {ai.rows.map((row) => (
            <Row
              key={row.key}
              title={row.label}
              meta={row.line}
              emphasis={row.muted ? "read" : "normal"}
              nested={row.nested}
              trailing={
                <Switch
                  track="chapter-intelligence-page: row label"
                  label={row.label}
                  checked={row.checked}
                  locked={
                    ai.canChange ? false : AI_SETTINGS_COPY.presidentOnlyWord
                  }
                  disabled={
                    ai.pending ||
                    isOffline ||
                    // Waiting on its parent blocks turning it on, never off.
                    row.waits
                  }
                  onCheckedChange={(next) => void ai.flip(row.key, next)}
                />
              }
            />
          ))}
        </Group>
        {ai.footnote ? <Footnote>{ai.footnote}</Footnote> : null}
      </section>
    </div>
  );
}

const tell = tellAs("chapter-intelligence-page: line");

function Footnote({ children }: { children: string }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}
