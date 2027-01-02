import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import {
  RECRUITMENT_RULES_SHAPE,
  RECRUITMENT_WORDS as WORDS,
  interestFormStatus,
  shownStageCount,
  staleDaysProblem,
  useBidVoteSettings,
  useRecruitmentAccess,
  useRecruitmentSettings,
  votePassProblem,
  voteQuorumProblem,
  type RecruitmentOption,
  useRecruitmentRulesComing,
} from "@repo/hooks/recruitment-settings";
import type { SettingsPageView } from "@repo/hooks";
import {
  LOCKED_WORDS,
  RUSH_BID_VOTE_PASS_MAX,
  RUSH_BID_VOTE_QUORUM_MAX,
  RUSH_SETTINGS_NOTIFICATION_SCREEN,
  RUSH_STALE_DAYS_MAX,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { ReadNotices } from "../shell/read-notices";
import { useShellNav } from "../shell/use-shell-nav";
import { space } from "@repo/theme/phone";
import { AboutMark } from "@repo/ui/phone/word-mark";
import { LockedValue } from "@repo/ui/phone/locked";
import { MultiPicker, Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { ScrolledTo } from "../ui/scrolled-to";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { tellAs } from "@repo/ui/phone/toast";
import { FeaturePageScreen } from "./feature-page-screen";
import { InterestFormScreen } from "./recruitment-form";
import { StagesScreen, TagsScreen } from "./recruitment-lists";
import { SavedNumberRow } from "./saved-field";
import { settingId } from "@repo/hooks/settings-search";

/**
 * Settings › Chapter › Recruitment on the phone (3F9, #7451; R12Phones):
 * the same sections, words and order as web's
 * `apps/web/frapp/settings/recruitment-page.tsx`. Its switch, then Rules
 * (voting on bids, the follow-up days, the three picks), Tools (the interest form,
 * the stages and the tags, each its own screen: `&view=interest-form`,
 * `stages`, `tags`; one question `&item=`), and Permissions.
 */
export function RecruitmentScreen({
  can,
  setting,
  straight,
}: {
  can?: string;
  /** `&setting=`: the row it opens scrolled to. */
  setting?: string;
  straight?: boolean;
}) {
  const access = useRecruitmentAccess();
  const rulesComing = useRecruitmentRulesComing();
  return (
    <FeaturePageScreen
      id="recruitment"
      can={can}
      straight={straight}
      parts={() =>
        access.view
          ? {
              rules: <Rules opensAt={setting} />,
              rulesComing,
              tools: <Tools />,
            }
          : {}
      }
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

const tell = tellAs("recruitment-screen: line");

function Rules({ opensAt }: { opensAt?: string }) {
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
  if (pipeline.isPending || settings.isPending) {
    return (
      <View style={styles.stack}>
        {RECRUITMENT_RULES_SHAPE.map(({ headed, rows }, group) => (
          <View key={group}>
            {headed ? <SkeletonHeading /> : null}
            <Group>
              {rows.map((meta, row) => (
                <SkeletonRow
                  key={row}
                  lead="none"
                  size={meta ? "large" : "base"}
                  meta={meta}
                />
              ))}
            </Group>
          </View>
        ))}
      </View>
    );
  }
  // A role that can't change them reads each as a fact with a lock.
  const locked = access.manage ? false : WORDS.cantChange;
  const staleDays = page.staleDays ?? 0;
  return (
    <View style={styles.stack}>
      <Group>
        <SavedNumberRow
          setting={settingId("follow-up-days")}
          title={WORDS.staleDays.label}
          meta={WORDS.staleDays.hint}
          value={String(staleDays)}
          unit={staleDays === 1 ? WORDS.daySuffix : WORDS.daysSuffix}
          max={RUSH_STALE_DAYS_MAX}
          required
          check={staleDaysProblem}
          disabled={isOffline}
          locked={locked}
          onSave={page.saveStaleDays}
        />
      </Group>
      <VotingOnBids />
      {picks ? (
        <>
          <View>
            <SectionHeader title={WORDS.joining.heading} />
            <Group>
              <PickRow
                settingId="joining-role"
                title={WORDS.joining.label}
                meta={
                  picks.role.noRole ? WORDS.joining.noRole : WORDS.joining.hint
                }
                value={picks.role.value}
                options={picks.role.options}
                placeholder={
                  page.roles.isError
                    ? WORDS.joining.rolesFailed
                    : WORDS.joining.pick
                }
                coming={page.roles.isPending}
                disabled={isOffline || page.saving || !page.roles.isSuccess}
                locked={locked}
                unread={
                  page.roles.isError ? WORDS.joining.rolesFailed : undefined
                }
                onPick={(next) => void page.pick("role", next)}
              />
            </Group>
          </View>
          {/* The whole section, so its heading shows over the row. */}
          <ScrolledTo when={opensAt === "card-channel"}>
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
                coming={page.roles.isPending}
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
                coming={page.channels.isPending}
                disabled={isOffline || page.saving || !page.channels.isSuccess}
                locked={locked}
                onPick={(next) => void page.pick("card", next)}
              />
            </Group>
          </ScrolledTo>
          <ReadNotices screen={RUSH_SETTINGS_NOTIFICATION_SCREEN} />
        </>
      ) : null}
    </View>
  );
}

/** How the chapter votes on bids (#7674): one control for each rule. */
function VotingOnBids() {
  const { isOffline } = useConnection();
  const page = useBidVoteSettings({ tell });
  const place = usePickPlace();
  const { access, roles, vote } = page;
  if (!vote) return null;
  const words = WORDS.voting;
  const locked = access.manage ? false : WORDS.cantChange;
  const { who, quorum, pass, namesSeenBy } = vote;
  return (
    <View>
      <SectionHeader
        title={words.heading}
        action={<AboutMark word={words.footnote} />}
      />
      <Group>
        <Row
          setting={settingId("bid-vote-voters")}
          size="large"
          title={words.who}
          meta={words.whoHint}
          wrap="whole"
          {...place(
            roles.isPending ? (
              <SkeletonControl size="small" width="picker" />
            ) : locked ? (
              <LockedValue why={locked}>
                {who.value ??
                  (roles.isError
                    ? WORDS.joining.rolesFailed
                    : LOCKED_WORDS.notSet)}
              </LockedValue>
            ) : (
              <MultiPicker<string>
                size="small"
                label={words.who}
                shown={who.value}
                placeholder={
                  roles.isError ? WORDS.joining.rolesFailed : WORDS.joining.pick
                }
                disabled={isOffline || !roles.isSuccess}
                options={who.options.map((role) => ({
                  value: role.id,
                  label: role.label,
                  count: role.people ?? undefined,
                  spoken: role.spoken,
                  held: role.held ?? undefined,
                }))}
                picked={(id) =>
                  who.options.some((role) => role.id === id && role.picked)
                }
                onToggle={page.toggleRole}
              />
            ),
          )}
        />
        <SavedNumberRow
          setting={settingId("bid-vote-quorum")}
          title={words.quorum}
          meta={quorum.of ?? words.quorumHint}
          value={String(quorum.percent)}
          unit={words.percent}
          max={RUSH_BID_VOTE_QUORUM_MAX}
          required
          check={voteQuorumProblem}
          disabled={isOffline}
          locked={locked}
          onSave={page.saveQuorum}
        />
        <SavedNumberRow
          setting={settingId("bid-vote-pass")}
          title={words.pass}
          meta={words.passHint(pass.percent)}
          value={String(pass.percent)}
          unit={words.percent}
          max={RUSH_BID_VOTE_PASS_MAX}
          required
          check={votePassProblem}
          disabled={isOffline}
          locked={locked}
          onSave={page.savePass}
        />
        <Row
          setting={settingId("bid-vote-abstain")}
          size="large"
          title={words.abstain}
          meta={words.abstainHint}
          wrap="whole"
          trailing={
            <Switch
              label={words.abstain}
              track="Bid vote: members can abstain"
              checked={vote.abstain}
              disabled={isOffline}
              locked={locked}
              onCheckedChange={page.setAbstain}
            />
          }
        />
        <PickRow
          settingId="bid-vote-names"
          title={words.namesSeenBy}
          meta={words.namesSeenByHint}
          value={namesSeenBy.value}
          options={namesSeenBy.options}
          placeholder={namesSeenBy.label}
          disabled={isOffline}
          locked={locked}
          onPick={page.pickNamesSeenBy}
        />
      </Group>
    </View>
  );
}

/**
 * The narrowest window, in points at the ordinary text size, that holds two
 * lines of a title beside the longest pick ("Whoever runs the vote").
 */
const BESIDE_WIDTH = 360;

/**
 * Where a row's pick goes: at the row's end, or under its words where the
 * window is too narrow for both at the phone's text size, as iOS Settings
 * does with large text.
 */
function usePickPlace(): (
  pick: ReactNode,
) => { trailing: ReactNode } | { under: ReactNode } {
  const { width, fontScale } = useWindowDimensions();
  const beside = width / fontScale >= BESIDE_WIDTH;
  return (pick) => (beside ? { trailing: pick } : { under: pick });
}

function PickRow<T extends string>({
  settingId,
  title,
  meta,
  value,
  options,
  placeholder,
  coming = false,
  disabled,
  locked,
  unread,
  onPick,
}: {
  /** The Settings entry the row draws (`settingTestId`). */
  settingId: string;
  title: string;
  meta?: string;
  value: T | null;
  options: readonly (RecruitmentOption & { value: T })[];
  placeholder: string;
  /** Its list is still being read: a bar holds the pick's place. */
  coming?: boolean;
  disabled: boolean;
  /** The viewer's role can't change it: the pick as a fact, with a lock. */
  locked: string | false;
  /**
   * Why a locked pick can't be read (its list failed to load), said in
   * place of "Not set", which would be a false fact.
   */
  unread?: string;
  onPick: (value: T) => void;
}) {
  const place = usePickPlace();
  return (
    <Row
      setting={settingId}
      size={meta ? "large" : "base"}
      title={title}
      meta={meta}
      wrap="whole"
      {...place(
        coming ? (
          <SkeletonControl size="small" width="picker" />
        ) : locked ? (
          <LockedValue why={locked}>
            {options.find((option) => option.value === value)?.label ??
              unread ??
              LOCKED_WORDS.notSet}
          </LockedValue>
        ) : (
          <Picker<T>
            size="small"
            label={title}
            value={value}
            options={options}
            placeholder={placeholder}
            disabled={disabled}
            onChange={onPick}
          />
        ),
      )}
    />
  );
}

function Tools() {
  const open = useShellNav();
  const page = useRecruitmentSettings({ tell });
  const pipeline = page.pipeline.data;
  const go = (view: SettingsPageView) =>
    open(settingsPageRoute({ id: "recruitment" }, { view }));
  return (
    <Group>
      <Row
        size="large"
        setting="interest-form"
        meta={WORDS.formHint}
        wrap="whole"
        title={WORDS.form.title}
        value={interestFormStatus(page.form.data)}
        onOpen={() => go("interest-form")}
      />
      <Row
        size="large"
        setting="recruitment-stages"
        meta={WORDS.stages.hint}
        wrap="whole"
        title={WORDS.stages.title}
        value={pipeline ? shownStageCount(pipeline.stages) : null}
        onOpen={() => go("stages")}
      />
      <Row
        size="large"
        setting="recruitment-tags"
        meta={WORDS.tags.hint}
        wrap="whole"
        title={WORDS.tags.title}
        value={pipeline ? WORDS.tagCount(pipeline.tags.length) : null}
        onOpen={() => go("tags")}
      />
    </Group>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
});
