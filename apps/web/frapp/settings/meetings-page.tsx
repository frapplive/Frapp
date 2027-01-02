"use client";

import {
  FEATURE_PAGE_WORDS,
  MEETING_SECTIONS_WORDS as WORDS,
  useMeetingSectionsSettings,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import { MEETING_SECTIONS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group } from "@repo/ui/web/group";
import { Row, RowValue } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SectionHeader } from "@repo/ui/web/section-header";
import { SkeletonHeading, SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { FeaturePage } from "./feature-page";
import { Footnote } from "./footnote";

/**
 * Settings › Chapter › Meetings (3F8, #7450; R12Chapter): one page, no
 * tabs. Its switch, then the sections every meeting's minutes show, each a
 * switch of its own. While Meetings is off only its switch shows, since its
 * routes refuse every read (#7167's rule).
 *
 * The phone's page is `apps/mobile/frapp/settings/meetings-screen.tsx`.
 */
export function MeetingsPage() {
  return <FeaturePage id="meetings" parts={meetingsParts} />;
}

const tell = tellAs("meetings-page: line");

const meetingsParts = () => ({ more: <Sections /> });

/** The sections, each a switch that saves when it flips. */
function Sections() {
  const { isOffline } = useNetwork();
  const sections = useMeetingSectionsSettings({ tell });
  if (!sections.access.reads) return null;
  if (sections.query.isPending) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-1">
        <SkeletonHeading />
        <Group>
          {MEETING_SECTIONS.map(({ key }) => (
            <SkeletonRow key={key} lead="none" meta={false} />
          ))}
        </Group>
      </div>
    );
  }
  if (sections.query.isError || !sections.query.data) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        error={sections.query.error ?? undefined}
        onRetry={() => void sections.query.refetch()}
        retrying={sections.query.isFetching}
      />
    );
  }
  return (
    <section
      {...settingMark("minutes-sections")}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={WORDS.title} />
      <Group>
        {sections.rows.map((row) => (
          <Row
            key={row.key}
            title={row.label}
            trailing={
              row.always ? (
                <RowValue>{FEATURE_PAGE_WORDS.alwaysOn}</RowValue>
              ) : (
                <Switch
                  track="meetings-page: row label"
                  label={row.label}
                  checked={row.on}
                  disabled={sections.pending || isOffline}
                  locked={!sections.access.manages}
                  onCheckedChange={(next) => void sections.flip(row.key, next)}
                />
              )
            }
          />
        ))}
      </Group>
      <Footnote>{WORDS.footnote}</Footnote>
    </section>
  );
}
