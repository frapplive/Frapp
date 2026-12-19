import { StyleSheet, View } from "react-native";
import {
  RECRUITMENT_DAYS,
  RECRUITMENT_WORDS as WORDS,
  daysProblem,
  interestFormStatus,
  shownStageCount,
  useRecruitmentAccess,
  useRecruitmentSettings,
  type RecruitmentDays,
  type RecruitmentOption,
} from "@repo/hooks/recruitment-settings";
import type { SettingsPageView } from "@repo/hooks";
import { LOCKED_WORDS } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "../theme";
import { AboutMark } from "../ui/about-mark";
import { LockedValue } from "../ui/locked";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { FeaturePageScreen } from "./feature-page-screen";
import { InterestFormScreen } from "./recruitment-form";
import { StagesScreen, TagsScreen } from "./recruitment-lists";
import { SavedNumberRow } from "./saved-field";
import { settingId } from "@repo/hooks/settings-search";

/**
 * Settings › Chapter › Recruitment on the phone (3F9, #7451; R12Phones):
 * the same sections, words and order as web's
 * `apps/web/frapp/settings/recruitment-page.tsx`. Its switch, then Rules
 * (the follow-up and bid days, the three picks), Tools (the interest form,
 * the stages and the tags, each its own screen: `&view=interest-form`,
 * `stages`, `tags`; one question `&item=`), and Who can.
 */
export function RecruitmentScreen({
  can,
  straight,
}: {
  can?: string;
  straight?: boolean;
}) {
  const access = useRecruitmentAccess();
  return (
    <FeaturePageScreen
      id="recruitment"
      can={can}
      straight={straight}
      parts={() => (access.view ? { rules: <Rules />, tools: <Tools /> } : {})}
    />
  );
}

/** A `&view=` of this page as its own screen. */
export function RecruitmentViewScreen({
  view,
  item,
}: {
  view: SettingsPageView;
  item?: string;
}) {
  if (view === "interest-form") return <InterestFormScreen item={item} />;
  if (view === "stages") return <StagesScreen />;
  return <TagsScreen />;
}

function tell(line: string) {
  toast({ line, track: "recruitment-screen: line" });
}

/** Each days rule's Settings entry (`Row`'s `setting`). */
const DAYS_MARK: Readonly<Record<RecruitmentDays, string>> = {
  stale: settingId("follow-up-days"),
  bid: settingId("bid-expiry"),
};

function Rules() {
  const { isOffline } = useConnection();
  const page = useRecruitmentSettings({ tell });
  const { access, settings, pipeline, picks } = page;
  if (pipeline.isError || settings.isError) {
    return (
      <ErrorCard
        title={WORDS.stagesAndTagsFailed}
        error={pipeline.error ?? settings.error}
        onRetry={() => {
          void pipeline.refetch();
          void settings.refetch();
        }}
      />
    );
  }
  if (pipeline.isPending || settings.isPending) return null;
  // A role that can't change them reads each as a fact with a lock.
  const locked = access.manage ? false : WORDS.cantChange;
  const days = (kind: RecruitmentDays) => {
    const stored = page.days(kind) ?? 0;
    const rule = RECRUITMENT_DAYS[kind];
    return (
      <SavedNumberRow
        setting={DAYS_MARK[kind]}
        title={rule.label}
        meta={rule.hint}
        value={String(stored)}
        unit={stored === 1 ? WORDS.daySuffix : WORDS.daysSuffix}
        max={rule.max}
        required
        check={(next) => daysProblem(kind, next)}
        disabled={isOffline}
        locked={locked}
        onSave={(next) => page.saveDays(kind, next)}
      />
    );
  };
  return (
    <View style={styles.stack}>
      <Group>
        {days("stale")}
        {days("bid")}
      </Group>
      {picks ? (
        <>
          <View>
            <SectionHeader
              title={WORDS.joining.heading}
              action={<AboutMark word={WORDS.joining.footnote} />}
            />
            <Group>
              <PickRow
                settingId="joining-role"
                title={WORDS.joining.label}
                meta={picks.role.noRole ? WORDS.joining.noRole : undefined}
                value={picks.role.value}
                options={picks.role.options}
                placeholder={
                  page.roles.isError
                    ? WORDS.joining.rolesFailed
                    : WORDS.joining.pick
                }
                disabled={isOffline || page.saving || !page.roles.isSuccess}
                locked={locked}
                unread={
                  page.roles.isError ? WORDS.joining.rolesFailed : undefined
                }
                onPick={(next) => void page.pick("role", next)}
              />
            </Group>
          </View>
          <View>
            <SectionHeader
              title={WORDS.signUps.heading}
              action={<AboutMark word={WORDS.signUps.footnote} />}
            />
            <Group>
              <PickRow
                settingId="signup-contacts"
                title={WORDS.signUps.contacts}
                meta={picks.contacts.skipped ?? WORDS.signUps.contactsHint}
                value={picks.contacts.value}
                options={picks.contacts.options}
                placeholder={WORDS.signUps.pickContacts}
                disabled={isOffline || page.saving || !page.roles.isSuccess}
                locked={locked}
                unread={
                  page.roles.isError ? WORDS.joining.rolesFailed : undefined
                }
                onPick={(next) => void page.pick("contacts", next)}
              />
              <PickRow
                settingId="card-channel"
                title={WORDS.signUps.card}
                meta={WORDS.signUps.cardHint}
                value={picks.card.value}
                options={picks.card.options}
                placeholder={WORDS.signUps.pickChannel}
                disabled={isOffline || page.saving || !page.channels.isSuccess}
                locked={locked}
                onPick={(next) => void page.pick("card", next)}
              />
            </Group>
          </View>
        </>
      ) : null}
    </View>
  );
}

function PickRow({
  settingId,
  title,
  meta,
  value,
  options,
  placeholder,
  disabled,
  locked,
  unread,
  onPick,
}: {
  /** The Settings entry the row draws (`settingTestId`). */
  settingId: string;
  title: string;
  meta?: string;
  value: string | null;
  options: readonly RecruitmentOption[];
  placeholder: string;
  disabled: boolean;
  /** The viewer's role can't change it: the pick as a fact, with a lock. */
  locked: string | false;
  /**
   * Why a locked pick can't be read (its list failed to load), said in
   * place of "Not set", which would be a false fact.
   */
  unread?: string;
  onPick: (value: string) => void;
}) {
  return (
    <Row
      setting={settingId}
      size={meta ? "large" : "base"}
      title={title}
      meta={meta}
      trailing={
        locked ? (
          <LockedValue why={locked}>
            {options.find((option) => option.value === value)?.label ??
              unread ??
              LOCKED_WORDS.notSet}
          </LockedValue>
        ) : (
          <Picker<string>
            label={title}
            value={value}
            options={options}
            placeholder={placeholder}
            disabled={disabled}
            onChange={onPick}
          />
        )
      }
    />
  );
}

function Tools() {
  const open = useShellNav();
  const page = useRecruitmentSettings({ tell });
  const pipeline = page.pipeline.data;
  const opens = <Symbol name="open" size="small" tint={color.textFaint} />;
  const go = (view: SettingsPageView) =>
    open(settingsPageRoute({ id: "recruitment" }, { view }));
  return (
    <Group>
      <Row
        size="base"
        setting="interest-form"
        title={WORDS.form.title}
        meta={interestFormStatus(page.form.data) ?? undefined}
        trailing={opens}
        onOpen={() => go("interest-form")}
      />
      <Row
        size="base"
        setting="recruitment-stages"
        title={WORDS.stages.title}
        meta={pipeline ? shownStageCount(pipeline.stages) : undefined}
        trailing={opens}
        onOpen={() => go("stages")}
      />
      <Row
        size="base"
        setting="recruitment-tags"
        title={WORDS.tags.title}
        meta={pipeline ? WORDS.tagCount(pipeline.tags.length) : undefined}
        trailing={opens}
        onOpen={() => go("tags")}
      />
    </Group>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
});
