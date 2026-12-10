import { StyleSheet, View } from "react-native";
import {
  RECRUITMENT_DAYS,
  RECRUITMENT_WORDS as WORDS,
  acceptDays,
  daysProblem,
  interestFormStatus,
  shownStageCount,
  useRecruitmentAccess,
  useRecruitmentSettings,
  type RecruitmentDays,
  type RecruitmentOption,
} from "@repo/hooks/recruitment-settings";
import type { SettingsPageView } from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "../theme";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { FeaturePageScreen, Footnote } from "./feature-page-screen";
import { InterestFormScreen } from "./recruitment-form";
import { StagesScreen, TagsScreen } from "./recruitment-lists";
import { SavedField } from "./saved-field";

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
  toast({ line });
}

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
  const locked = !access.manage || isOffline;
  const days = (kind: RecruitmentDays) => {
    const stored = page.days(kind) ?? 0;
    const rule = RECRUITMENT_DAYS[kind];
    if (!access.manage) {
      return (
        <Group>
          <Row
            size="large"
            title={rule.readOnly(stored)}
            meta={WORDS.cantChange}
          />
        </Group>
      );
    }
    return (
      <View>
        <SavedField
          label={`${rule.label} (${WORDS.daysSuffix})`}
          value={String(stored)}
          keyboardType="number-pad"
          maxLength={2}
          required
          accept={acceptDays}
          check={(next) => daysProblem(kind, next)}
          disabled={isOffline}
          onSave={(next) => page.saveDays(kind, next)}
        />
        <Footnote>{rule.hint}</Footnote>
      </View>
    );
  };
  return (
    <View style={styles.stack}>
      {days("stale")}
      {days("bid")}
      {picks ? (
        <>
          <View>
            <SectionHeader title={WORDS.joining.heading} />
            <Group>
              <PickRow
                title={WORDS.joining.label}
                meta={picks.role.noRole ? WORDS.joining.noRole : undefined}
                value={picks.role.value}
                options={picks.role.options}
                placeholder={
                  page.roles.isError
                    ? WORDS.joining.rolesFailed
                    : WORDS.joining.pick
                }
                disabled={locked || page.saving || !page.roles.isSuccess}
                onPick={(next) => void page.pick("role", next)}
              />
            </Group>
            <Footnote>{WORDS.joining.footnote}</Footnote>
          </View>
          <View>
            <SectionHeader title={WORDS.signUps.heading} />
            <Group>
              <PickRow
                title={WORDS.signUps.contacts}
                meta={picks.contacts.skipped ?? WORDS.signUps.contactsHint}
                value={picks.contacts.value}
                options={picks.contacts.options}
                placeholder={WORDS.signUps.pickContacts}
                disabled={locked || page.saving || !page.roles.isSuccess}
                onPick={(next) => void page.pick("contacts", next)}
              />
              <PickRow
                title={WORDS.signUps.card}
                meta={WORDS.signUps.cardHint}
                value={picks.card.value}
                options={picks.card.options}
                placeholder={WORDS.signUps.pickChannel}
                disabled={locked || page.saving || !page.channels.isSuccess}
                onPick={(next) => void page.pick("card", next)}
              />
            </Group>
            <Footnote>
              {access.manage
                ? WORDS.signUps.footnote
                : `${WORDS.signUps.footnote} ${WORDS.cantChange}`}
            </Footnote>
          </View>
        </>
      ) : null}
    </View>
  );
}

function PickRow({
  title,
  meta,
  value,
  options,
  placeholder,
  disabled,
  onPick,
}: {
  title: string;
  meta?: string;
  value: string | null;
  options: readonly RecruitmentOption[];
  placeholder: string;
  disabled: boolean;
  onPick: (value: string) => void;
}) {
  return (
    <Row
      size={meta ? "large" : "base"}
      title={title}
      meta={meta}
      trailing={
        <Picker<string>
          label={title}
          value={value}
          options={options}
          placeholder={placeholder}
          disabled={disabled}
          onChange={onPick}
        />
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
        title={WORDS.form.title}
        meta={interestFormStatus(page.form.data) ?? undefined}
        trailing={opens}
        onOpen={() => go("interest-form")}
      />
      <Row
        size="base"
        title={WORDS.stages.title}
        meta={pipeline ? shownStageCount(pipeline.stages) : undefined}
        trailing={opens}
        onOpen={() => go("stages")}
      />
      <Row
        size="base"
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
