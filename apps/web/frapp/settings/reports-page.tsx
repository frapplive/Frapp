"use client";

import { useState } from "react";
import type { SettingsPagesContext, SettingsPageView } from "@repo/hooks";
import {
  REPORT_KINDS,
  REPORTS_PAGE_WORDS as WORDS,
  reportKindFrom,
  reportsAccess,
  useChapterAnalyticsSetting,
} from "@repo/hooks/reports-settings";
import type { ReportKindKey } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { ModuleSwitchSection } from "./feature-page";
import { ReportView } from "./reports-report";
import { MODULE_SETTINGS } from "@repo/hooks/module-settings";
import { settingMark } from "@repo/hooks/settings-search";
import { TwoColumns } from "../ui/two-columns";

/** Reports' own switch, which no feature page draws (#7900). */
const REPORTS_MODULE = MODULE_SETTINGS.find(
  (module) => module.key === "reports",
);

const tell = tellAs("reports-page: line");

/**
 * Settings › Chapter › Reports and data (3F10, #7452; R15Settings): the four
 * reports as rows, each opening inside the window with a way back
 * (`ReportView`), and Chapter analytics, moved here from Privacy. Not a
 * feature page: the window's title over it, as Semester.
 *
 * The report rows are for `reports:export` while the chapter has Reports on
 * (today's gate); Chapter analytics is for whoever reads the chapter's
 * config, and changes for `chapter-config:manage`, as today's Privacy page.
 * A link opens a report by `?item=` (the report's key). The model is
 * `@repo/hooks/reports-settings`, which the phone's screens
 * (`apps/mobile/frapp/settings/reports-screen.tsx`) draw too.
 */
export function ReportsPage({
  context,
  item,
}: {
  context?: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  const access = reportsAccess(context?.permissions, context?.isModuleEnabled);
  const [open, setOpen] = useState<ReportKindKey | undefined>(() =>
    reportKindFrom(item),
  );
  if (open && access.exports) {
    return <ReportView kind={open} onBack={() => setOpen(undefined)} />;
  }
  if (!access.exports && !access.analytics.reads) {
    return <EmptyLine line={WORDS.cantExport} />;
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      {/* The module's switch, for whoever reads the chapter's config; off,
          the reports below go and the switch is how they come back. */}
      {access.analytics.reads && REPORTS_MODULE ? (
        <ModuleSwitchSection settings={REPORTS_MODULE} />
      ) : null}
      <TwoColumns
        first={
          access.exports ? (
            <section
              id="settings-reports"
              {...settingMark("export-reports")}
              className="fr:flex fr:flex-col fr:gap-1"
            >
              <SectionHeader title={WORDS.reports} />
              <Group>
                {REPORT_KINDS.map((kind) => (
                  <Row
                    key={kind}
                    title={WORDS.kinds[kind]}
                    meta={WORDS.holds[kind]}
                    wrap="whole"
                    onOpen={() => setOpen(kind)}
                    trailing={<RowArrow />}
                  />
                ))}
              </Group>
            </section>
          ) : null
        }
        side={access.analytics.reads ? <Analytics /> : null}
      />
    </div>
  );
}

/** Chapter analytics: one switch, saved the moment it flips. */
function Analytics() {
  const { isOffline } = useNetwork();
  const analytics = useChapterAnalyticsSetting({ tell });
  return (
    <section
      id="settings-privacy"
      {...settingMark("analytics")}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={WORDS.privacy} />
      {analytics.status === "error" ? (
        <ErrorCard
          title={WORDS.analyticsFailed}
          error={analytics.error ?? undefined}
          onRetry={analytics.retry}
          retrying={analytics.retrying}
        />
      ) : (
        <>
          <Group>
            {analytics.status === "loading" ? (
              <SkeletonRow lead="none" />
            ) : (
              <Row
                title={WORDS.analytics}
                meta={WORDS.analyticsLine}
                wrap="whole"
                trailing={
                  <Switch
                    label={WORDS.analytics}
                    checked={analytics.on}
                    disabled={analytics.pending || isOffline}
                    locked={!analytics.manages}
                    onCheckedChange={(on) => void analytics.set(on)}
                  />
                }
              />
            )}
          </Group>
          <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
            {analytics.footnote}
          </p>
        </>
      )}
    </section>
  );
}
