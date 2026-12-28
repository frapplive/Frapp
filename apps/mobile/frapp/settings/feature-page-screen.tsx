import { failureLine } from "@repo/hooks/error-copy";
import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  FEATURE_PAGE_WORDS,
  featurePage,
  featureSwitchLine,
  featureTabFrom,
  featureTabOpen,
  featureTabs,
  useFeatureModule,
  type FeatureTab,
  type SettingsPageId,
  type SettingsTabId,
} from "@repo/hooks";
import type { ModuleSettings } from "@repo/hooks/module-settings";
import { moduleSettingId } from "@repo/hooks/settings-search";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast } from "@repo/ui/phone/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";
import { ViewWord } from "@repo/ui/phone/view-word";
import { PermissionScreen, WhoCanGroup } from "./who-can";

/**
 * A feature page of Settings on the phone (3F7, #7449; R12Phones): the
 * same tabs, sections, words and order as web's
 * `apps/web/frapp/settings/feature-page.tsx`. Each tab holds the module's
 * switch, then Rules, Goal, Tools and Who can; a module that is off shows
 * only its switch. A tool or a permission opens
 * as a screen of its own, with back to this page.
 */

/** What a page puts on one tab, each section drawn only when given. */
export type FeatureTabParts = {
  rules?: ReactNode;
  /** The rules are being read, so nothing is drawn under them to move. */
  rulesComing?: boolean;
  goal?: ReactNode;
  tools?: ReactNode;
  more?: ReactNode;
};

export function FeaturePageScreen({
  id,
  tab: tabParam,
  can,
  straight = false,
  parts,
}: {
  id: SettingsPageId;
  /** `&tab=`: the tab it opens on. */
  tab?: string;
  /** `&can=`: one permission's Who can, as its own screen. */
  can?: string;
  /** Opened in its list's place (a chair's one area). */
  straight?: boolean;
  parts: (tab: FeatureTab) => FeatureTabParts;
}) {
  const page = featurePage(id);
  const [tab, setTab] = useState(() => featureTabFrom(page, tabParam));
  if (can) {
    return (
      <PermissionScreen
        moduleKey={tab.module?.key}
        permission={can}
        backTo={page.title}
      />
    );
  }
  const tabs = featureTabs(page);
  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES[page.area] }}

      header={
        <Header
          title={page.title}
          view={
            <ViewWord<SettingsTabId>
              track="feature-page-screen: tabs"
              label={FEATURE_PAGE_WORDS.tabs(page.title)}
              value={tab.id}
              onChange={(next) => setTab(featureTabFrom(page, next))}
              views={
                tabs.length === 1
                  ? undefined
                  : tabs.map((each) => ({ value: each.id!, label: each.title }))
              }
            />
          }
        />
      }
    >
      <FeatureTabBody key={tab.id} page={id} tab={tab} parts={parts(tab)} />
    </Screen>
  );
}

function FeatureTabBody({
  page,
  tab,
  parts,
}: {
  page: SettingsPageId;
  tab: FeatureTab;
  parts: FeatureTabParts;
}) {
  const open = useShellNav();
  const switched = useFeatureModule(tab.module);
  const shown = featureTabOpen(tab, switched.on);
  const words = FEATURE_PAGE_WORDS.sections;
  return (
    <View style={styles.groups}>
      {tab.module ? (
        <SwitchGroup settings={tab.module} module={switched} />
      ) : null}
      {shown ? (
        <>
          <Section title={words.rules}>{parts.rules}</Section>
          {parts.rulesComing ? null : (
            <>
              <Section title={words.goal}>{parts.goal}</Section>
              <Section title={words.tools}>{parts.tools}</Section>
              {parts.more}
              {tab.module ? (
                <WhoCanGroup
                  moduleKey={tab.module.key}
                  onOpen={(row) =>
                    open(
                      settingsPageRoute(
                        { id: page },
                        { tab: tab.id, can: row.permission },
                      ),
                    )
                  }
                />
              ) : null}
            </>
          )}
        </>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <View>
      <SectionHeader title={title} />
      {children}
    </View>
  );
}

/**
 * A module's switch on a screen that isn't a feature page (Reports and
 * data, #7900): web's `ModuleSwitchSection`, reading the module itself.
 */
export function ModuleSwitchGroup({ settings }: { settings: ModuleSettings }) {
  const switched = useFeatureModule(settings);
  return <SwitchGroup settings={settings} module={switched} />;
}

/** The module's switch: "On" beside it, or a lock and "Always on". */
function SwitchGroup({
  settings,
  module,
}: {
  settings: ModuleSettings;
  module: ReturnType<typeof useFeatureModule>;
}) {
  if (!module.ready) return null;
  const line = featureSwitchLine(settings, module.on);
  return (
    <Group>
      <Row
        setting={moduleSettingId(settings.key)}
        size={line ? "large" : "base"}
        title={settings.label}
        meta={line}
        trailing={
          settings.alwaysOn ? (
            <Text style={styles.value}>{FEATURE_PAGE_WORDS.alwaysOn}</Text>
          ) : !module.canManage ? (
            // A role that can't turn it reads it as a fact, with a lock.
            <Switch
              track="feature-page-screen: settings label"
              label={settings.label}
              checked={module.on}
              locked={FEATURE_PAGE_WORDS.cantSwitch}
              onCheckedChange={() => undefined}
            />
          ) : (
            <View style={styles.trailing}>
              <Text style={styles.value}>
                {module.on ? FEATURE_PAGE_WORDS.on : FEATURE_PAGE_WORDS.off}
              </Text>
              <Switch
                track="feature-page-screen: settings label"
                label={settings.label}
                checked={module.on}
                disabled={module.pending}
                onCheckedChange={(next) =>
                  // The switch is the confirmation; only a failure is said.
                  void module.set(next).then((error) => {
                    if (error) {
                      errorToast({
                        line: failureLine(
                          error,
                          FEATURE_PAGE_WORDS.switchFailed(settings.label, next),
                        ),
                        track: "feature-page-screen: switch failed",
                      });
                    }
                  })
                }
              />
            </View>
          )
        }
      />
    </Group>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  value: { ...text("label"), color: color.textMuted },
});
