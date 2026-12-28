"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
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
import { moduleSettingId, settingMark } from "@repo/hooks/settings-search";
import { useReplaceAddress } from "../shell/use-replace-address";
import { useNetwork } from "@/lib/providers/network-provider";
import { Group } from "@repo/ui/web/group";
import { Row, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { Tabs } from "@repo/ui/web/segments";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";
import { PermissionView, WhoCanGroup } from "./who-can";

/**
 * A feature page of Settings (3F7, #7449; R12Chapter): one of the seven
 * pages named for a place in the sidebar, a tab per module (`?tab=`), and on
 * each tab, in this order, the module's switch, Rules, Goal, Tools and Who
 * can; past the switch the sections sit two up on a wide page (#7573). A module that is off shows only its
 * switch. Every row shows its value and saves at once.
 *
 * Each page fills its own sections (`parts`); a tool or a permission opens
 * as a view inside the window with a way back, as Blocked members does on
 * Chat. The model is `@repo/hooks`' `settings-feature-page.ts`, which the
 * phone's `feature-page-screen.tsx` draws in the same order and words.
 */

/** What a page puts on one tab, each section drawn only when given. */
export type FeatureTabParts = {
  rules?: ReactNode;
  /** The rules are being read, so nothing is drawn under them to move. */
  rulesComing?: boolean;
  goal?: ReactNode;
  tools?: ReactNode;
  /** A section of its own past Tools that no other page has. */
  more?: ReactNode;
};

/** A view opened from a row: a tool, or one permission's Who can. */
export type FeatureView = {
  key: string;
  title: string;
  body: ReactNode;
  /**
   * The body draws its own way back and title (`useFeatureViewBack`): a
   * view with an action beside its title, or a page inside it.
   */
  whole?: boolean;
};

const FeatureViewBack = createContext<{ to: string; onBack: () => void }>({
  to: "",
  onBack: () => undefined,
});

/** Where a `whole` view goes back to: the tab it opened from. */
export const useFeatureViewBack = () => useContext(FeatureViewBack);

export type OpenFeatureView = (view: FeatureView) => void;

export function FeaturePage({
  id,
  parts,
  opened,
}: {
  id: SettingsPageId;
  parts: (tab: FeatureTab, open: OpenFeatureView) => FeatureTabParts;
  /** A view the address opens straight to (`?view=`). */
  opened?: FeatureView;
}) {
  const page = featurePage(id);
  const replace = useReplaceAddress();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = featureTabFrom(page, params.get("tab"));
  const [held, setView] = useState<FeatureView | null>(opened ?? null);
  // The address's own view is drawn as it is now, so one that follows the
  // address (Study hours' person) isn't left at what it opened on.
  const view = held && opened?.key === held.key ? opened : held;

  if (view?.whole) {
    return (
      <FeatureViewBack value={{ to: tab.title, onBack: () => setView(null) }}>
        {view.body}
      </FeatureViewBack>
    );
  }
  if (view) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-1">
        <div className="fr:mb-2">
          <LinkButton
            label={tab.title}
            symbol="back"
            track="feature-page: tab title"
            onClick={() => setView(null)}
          />
        </div>
        <SectionHeader title={view.title} />
        {view.body}
      </section>
    );
  }

  const body = (shown: FeatureTab) => (
    <FeatureTabBody tab={shown} parts={parts(shown, setView)} open={setView} />
  );
  const tabs = featureTabs(page);
  if (tabs.length === 1) return body(tab);
  return (
    <Tabs<SettingsTabId>
      track="feature-page: tabs"
      label={FEATURE_PAGE_WORDS.tabs(page.title)}
      value={tab.id!}
      onChange={(next) => {
        const query = new URLSearchParams(params.toString());
        query.set("tab", next);
        // In place, as the window moves between its pages (#7605).
        const href = `${pathname}?${query.toString()}`;
        replace(href);
      }}
      tabs={tabs.map((each) => ({
        value: each.id!,
        label: each.title,
        content: body(each),
      }))}
    />
  );
}

/** One tab: its switch, then its sections in R12Chapter's order. */
function FeatureTabBody({
  tab,
  parts,
  open,
}: {
  tab: FeatureTab;
  parts: FeatureTabParts;
  open: OpenFeatureView;
}) {
  const switched = useFeatureModule(tab.module);
  const shown = featureTabOpen(tab, switched.on);
  const words = FEATURE_PAGE_WORDS.sections;
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      {tab.module ? (
        <SwitchSection settings={tab.module} module={switched} />
      ) : null}
      {shown ? (
        // Two up once the page has the room (#7573): Rules beside Goal,
        // Tools beside Who can, read left to right as R12Chapter's order.
        <div
          data-feature-sections=""
          className="fr:grid fr:grid-cols-1 fr:items-start fr:gap-6 fr:@two-up:grid-cols-2"
        >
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
                    open({
                      key: `can-${row.permission}`,
                      title: row.label,
                      body: <PermissionView row={row} />,
                    })
                  }
                />
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={title} />
      {children}
    </section>
  );
}

/**
 * The module's switch (R12Chapter): "On" beside it while on. An always-on
 * module (Chat, Announcements) shows a lock and "Always on" instead. Off, the
 * line under it says nothing was deleted.
 */
/**
 * A module's switch on a page that isn't a feature page (Reports and data,
 * #7900): the same section, reading the module itself.
 */
export function ModuleSwitchSection({
  settings,
}: {
  settings: ModuleSettings;
}) {
  const switched = useFeatureModule(settings);
  return <SwitchSection settings={settings} module={switched} />;
}

function SwitchSection({
  settings,
  module,
}: {
  settings: ModuleSettings;
  module: ReturnType<typeof useFeatureModule>;
}) {
  const { isOffline } = useNetwork();
  if (!module.ready) {
    return (
      <Group>
        <SkeletonRow lead="none" />
      </Group>
    );
  }
  const line = featureSwitchLine(settings, module.on);
  return (
    <section
      id={`settings-module-${settings.key}-switch`}
      {...settingMark(moduleSettingId(settings.key))}
    >
      <Group>
        <Row
          title={settings.label}
          meta={line}
          trailing={
            settings.alwaysOn ? (
              <span className="fr:inline-flex fr:items-center fr:gap-1.5">
                <Symbol
                  name="lock"
                  size="small"
                  className="fr:text-text-faint"
                />
                <RowValue>{FEATURE_PAGE_WORDS.alwaysOn}</RowValue>
              </span>
            ) : !module.canManage ? (
              <Switch
                track="feature-page: settings label"
                label={settings.label}
                checked={module.on}
                locked={FEATURE_PAGE_WORDS.cantSwitch}
                onCheckedChange={() => undefined}
              />
            ) : (
              <span className="fr:inline-flex fr:items-center fr:gap-3">
                <RowValue>
                  {module.on ? FEATURE_PAGE_WORDS.on : FEATURE_PAGE_WORDS.off}
                </RowValue>
                <Switch
                  track="feature-page: settings label"
                  label={settings.label}
                  checked={module.on}
                  disabled={module.pending || isOffline}
                  onCheckedChange={(next) =>
                    // The switch is the confirmation; only a failure is said.
                    void module.set(next).then((error) => {
                      if (error) {
                        errorToast({
                          line: failureLine(
                            error,
                            FEATURE_PAGE_WORDS.switchFailed(
                              settings.label,
                              next,
                            ),
                          ),
                          track: "feature-page: switch failed",
                        });
                      }
                    })
                  }
                />
              </span>
            )
          }
        />
      </Group>
    </section>
  );
}
