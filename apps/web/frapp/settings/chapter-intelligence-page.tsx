"use client";

import { settingMark } from "@repo/hooks/settings-search";
import {
  CHAPTER_INTELLIGENCE_WORDS as WORDS,
  useChapterIntelligenceSettings,
  type ChapterIntelligenceRow,
} from "@repo/hooks/chapter-intelligence-settings";
import { AI_SETTINGS_COPY } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { TwoColumns } from "../ui/two-columns";
import { SkeletonSection } from "./skeleton-section";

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
        <TwoColumns
          first={<SkeletonSection headed={false} row={{}} />}
          side={<SkeletonSection headed={false} row={{}} />}
        />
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
  const switchRow = (row: ChapterIntelligenceRow) => (
    <Row
      key={row.key}
      title={row.label}
      meta={row.line}
      wrap="whole"
      emphasis={row.muted ? "read" : "normal"}
      nested={row.nested}
      trailing={
        <Switch
          track="chapter-intelligence-page: row label"
          label={row.label}
          checked={row.checked}
          locked={ai.canChange ? false : AI_SETTINGS_COPY.presidentOnlyWord}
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
  );
  /** A switch and the one that waits on it stay in one group. */
  const paired = (row: ChapterIntelligenceRow, index: number) =>
    row.nested || Boolean(ai.rows[index + 1]?.nested);
  return (
    <section
      id="settings-chapter-intelligence"
      {...settingMark("chapter-ai")}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <TwoColumns
        first={
          <Group>
            {ai.rows.filter((row, index) => !paired(row, index)).map(switchRow)}
          </Group>
        }
        side={<Group>{ai.rows.filter(paired).map(switchRow)}</Group>}
      />
      {ai.footnote ? <Footnote>{ai.footnote}</Footnote> : null}
    </section>
  );
}

const tell = tellAs("chapter-intelligence-page: line");

function Footnote({ children }: { children: string }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}
