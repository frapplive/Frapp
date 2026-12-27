import { StyleSheet, View } from "react-native";
import { usePermissionList } from "@repo/hooks";
import { MODULE_SETTINGS } from "@repo/hooks/module-settings";
import { settingTestId } from "@repo/hooks/settings-search";
import {
  REPORT_KINDS,
  REPORTS_PAGE_WORDS as WORDS,
  reportKindFrom,
  reportsAccess,
  useChapterAnalyticsSetting,
} from "@repo/hooks/reports-settings";
import { useConnection } from "@/lib/connection/use-connection";
import { useChapterModules } from "../chat/chapter-modules";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "../ui/toast";
import { ModuleSwitchGroup } from "./feature-page-screen";
import { ReportScreen } from "./reports-report";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/** Reports' own switch, which no feature page draws (#7900). */
const REPORTS_MODULE = MODULE_SETTINGS.find(
  (module) => module.key === "reports",
);

const tell = tellAs("reports-screen: line");

/**
 * Settings › Chapter › Reports and data on the phone (3F10, #7452;
 * R15Settings): the same rows, words and order as web's
 * `apps/web/frapp/settings/reports-page.tsx`, from the one model
 * (`@repo/hooks/reports-settings`). Each report is its own screen
 * (`&item=<kind>`, `ReportScreen`); Chapter analytics, moved here from
 * Privacy, is a switch. Today's phone had no reports: this is new here.
 */
export function ReportsScreen({
  item,
  straight = false,
}: {
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  const permissions = usePermissionList();
  const modules = useChapterModules();
  const access = reportsAccess(
    permissions,
    modules.status === "ready" ? modules.isEnabled : undefined,
  );
  const kind = reportKindFrom(item);
  if (kind && access.exports) return <ReportScreen kind={kind} />;
  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}

      header={<Header title={WORDS.title} />}
    >
      <View style={styles.groups}>
        {/* Reports' own switch, as web's page (#7900). */}
        {access.analytics.reads && REPORTS_MODULE ? (
          <ModuleSwitchGroup settings={REPORTS_MODULE} />
        ) : null}
        {access.exports ? <ReportRows /> : null}
        {access.analytics.reads ? <Analytics /> : null}
        {!access.exports && !access.analytics.reads ? (
          <EmptyLine line={WORDS.cantExport} />
        ) : null}
      </View>
    </Screen>
  );
}

function ReportRows() {
  const open = useShellNav();
  return (
    <View testID={settingTestId("export-reports")}>
      <SectionHeader title={WORDS.reports} />
      <Group>
        {REPORT_KINDS.map((kind) => (
          <Row
            key={kind}
            title={WORDS.kinds[kind]}
            meta={WORDS.holds[kind]}
            trailing={
              <Symbol name="open" size="small" tint={color.textFaint} />
            }
            onOpen={() =>
              open(settingsPageRoute({ id: "reports" }, { item: kind }))
            }
          />
        ))}
      </Group>
    </View>
  );
}

function Analytics() {
  const { isOffline } = useConnection();
  const analytics = useChapterAnalyticsSetting({ tell });
  return (
    <View testID={settingTestId("analytics")}>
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
          <GroupNote>{analytics.footnote}</GroupNote>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
});
