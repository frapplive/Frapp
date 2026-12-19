"use client";

import {
  FEATURE_PAGE_WORDS,
  MEETING_SECTIONS_WORDS as WORDS,
  useMeetingSectionsSettings,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group, Row } from "../ui/row";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { FeaturePage, type OpenFeatureView } from "./feature-page";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Meetings (3F8, #7450; R12Chapter): one page, no
 * tabs. Its switch, then Rules: the sections every meeting's minutes show,
 * a row that opens them as switches. While Meetings is off only the switch
 * shows, since its routes refuse every read (#7167's rule).
 *
 * The phone's page is `apps/mobile/frapp/settings/meetings-screen.tsx`.
 */
export function MeetingsPage({ view }: { view?: SettingsPageView }) {
  const opened =
    view === "sections"
      ? { key: "sections", title: WORDS.title, body: <SectionsView /> }
      : undefined;
  return <FeaturePage id="meetings" parts={meetingsParts} opened={opened} />;
}

function tell(line: string) {
  toast({ line, track: "meetings-page: line" });
}

function meetingsParts(_tab: FeatureTab, open: OpenFeatureView) {
  return { rules: <SectionsRow open={open} /> };
}

function SectionsRow({ open }: { open: OpenFeatureView }) {
  const sections = useMeetingSectionsSettings({ tell });
  if (!sections.access.reads) return null;
  return (
    <Group>
      <Row
        setting="minutes-sections"
        title={WORDS.title}
        onOpen={() =>
          open({ key: "sections", title: WORDS.title, body: <SectionsView /> })
        }
        trailing={
          <>
            {sections.count ? <RowValue>{sections.count}</RowValue> : null}
            <S.open
              aria-hidden="true"
              className="fr:size-icon-small fr:text-text-faint"
            />
          </>
        }
      />
    </Group>
  );
}

/** The sections, each a switch that saves when it flips. */
function SectionsView() {
  const { isOffline } = useNetwork();
  const sections = useMeetingSectionsSettings({ tell });
  if (sections.query.isPending) {
    return (
      <Group>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Group>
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
    <div className="fr:flex fr:flex-col fr:gap-2">
      <Group>
        {sections.rows.map((row) => (
          <Row
            key={row.key}
            title={row.label}
            meta={row.hint}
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
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {WORDS.footnote}
      </p>
    </div>
  );
}
