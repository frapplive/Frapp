"use client";

import type { FeatureTab, SettingsPageView } from "@repo/hooks";
import {
  NEW_QUESTION,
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
import {
  LOCKED_WORDS,
  RUSH_BID_VOTE_PASS_MAX,
  RUSH_BID_VOTE_PASS_MIN,
  RUSH_BID_VOTE_QUORUM_MAX,
  RUSH_BID_VOTE_QUORUM_MIN,
  RUSH_SETTINGS_NOTIFICATION_SCREEN,
  RUSH_STALE_DAYS_MAX,
  RUSH_STALE_DAYS_MIN,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { ReadNotices } from "../shell/read-notices";
import { AboutMark } from "@repo/ui/web/word-mark";
import { LockedValue } from "@repo/ui/web/locked";
import { MultiPicker, Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonHeading, SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type FeatureView,
  useFeatureViewBack,
} from "./feature-page";
import { LevelBack } from "./level-back";
import { InterestFormView, QuestionView } from "./recruitment-form";
import { StagesView, TagsView } from "./recruitment-lists";
import { SavedNumberRow } from "./saved-field";
import { ScrollToSetting } from "./scroll-to-setting";
import { useLevels, type OpenLevel } from "./use-levels";
import { settingId } from "@repo/hooks/settings-search";

/**
 * Settings › Chapter › Recruitment (3F9, #7451; R12Chapter): today's
 * Recruitment module page moved over, nothing added (Paul, 2026-12-10). The
 * module's switch, then Rules (how the chapter votes on bids, the follow-up
 * days, the role someone is invited as, who hears about sign-ups and where
 * their card goes),
 * Tools (the interest form, the stages and the tags, each a view in the
 * window: `?view=interest-form|stages|tags`, one question `&item=`), and
 * Permissions, where reading notes is a permission like the rest. Each setting
 * has one plain line under it saying what it does (#9448); that adds no
 * setting.
 *
 * Every read needs `members:view` and `rush:view`, every change
 * `rush:manage`. The model is `@repo/hooks`' `recruitment-settings.ts`; the
 * phone's page is `apps/mobile/frapp/settings/recruitment-screen.tsx`.
 */
export function RecruitmentPage({
  view,
  item,
}: {
  view?: SettingsPageView;
  item?: string;
}) {
  const access = useRecruitmentAccess();
  const rulesComing = useRecruitmentRulesComing();
  const { open } = useLevels();
  const opened = access.view ? recruitmentView(view, item, open) : undefined;
  return (
    <FeaturePage
      id="recruitment"
      opened={opened}
      parts={(tab, open) =>
        access.view ? { ...recruitmentParts(tab, open), rulesComing } : {}
      }
    />
  );
}

/** What the address opens inside the window. */
function recruitmentView(
  view: SettingsPageView | undefined,
  item: string | undefined,
  open: OpenLevel,
): FeatureView | undefined {
  const form = WORDS.form.title;
  switch (view) {
    case "interest-form":
      return item
        ? {
            title: item === NEW_QUESTION ? WORDS.newQuestion : WORDS.question,
            body: <QuestionLevel key={item} item={item} />,
            under: { title: form, level: { view } },
            whole: true,
          }
        : {
            title: form,
            body: (
              <InterestFormView
                onOpenQuestion={(question) => open(view, question)}
              />
            ),
          };
    case "stages":
      return { title: WORDS.stages.title, body: <StagesView /> };
    case "tags":
      return { title: WORDS.tags.title, body: <TagsView /> };
    default:
      return undefined;
  }
}

/** One question of the form, under the arrow back to it. */
function QuestionLevel({ item }: { item: string }) {
  const back = useFeatureViewBack();
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <LevelBack {...back} track="recruitment-form: back to form" />
      <QuestionView item={item} onGone={back.onBack} />
    </div>
  );
}

const tell = tellAs("recruitment-page: line");

function recruitmentParts(_tab: FeatureTab, open: OpenLevel): FeatureTabParts {
  return { rules: <Rules />, tools: <Tools open={open} /> };
}

/** Voting on bids, the days, typed in place, and the three picks. */
function Rules() {
  const { isOffline } = useNetwork();
  const page = useRecruitmentSettings({ tell });
  const { access, settings, pipeline, picks } = page;
  if (pipeline.isPending || settings.isPending) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {RECRUITMENT_RULES_SHAPE.map(({ headed, rows }, group) => (
          <div key={group} className="fr:flex fr:flex-col fr:gap-1">
            {headed ? <SkeletonHeading /> : null}
            <Group>
              {rows.map((meta, row) => (
                <SkeletonRow key={row} lead="none" meta={meta} />
              ))}
            </Group>
          </div>
        ))}
      </div>
    );
  }
  if (pipeline.isError || settings.isError) {
    return (
      <ErrorCard
        title={WORDS.stagesAndTagsFailed}
        error={pipeline.error ?? settings.error ?? undefined}
        onRetry={() => {
          void pipeline.refetch();
          void settings.refetch();
        }}
        retrying={pipeline.isFetching || settings.isFetching}
      />
    );
  }
  // A role that can't change them reads each as a fact with a lock.
  const locked = access.manage ? false : WORDS.cantChange;
  const staleDays = page.staleDays ?? 0;
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <Group>
        <SavedNumberRow
          setting={settingId("follow-up-days")}
          title={WORDS.staleDays.label}
          meta={WORDS.staleDays.hint}
          value={String(staleDays)}
          unit={staleDays === 1 ? WORDS.daySuffix : WORDS.daysSuffix}
          min={RUSH_STALE_DAYS_MIN}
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
          <div className="fr:flex fr:flex-col fr:gap-1">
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
                disabled={isOffline || page.saving || !page.roles.isSuccess}
                locked={locked}
                unread={
                  page.roles.isError ? WORDS.joining.rolesFailed : undefined
                }
                onPick={(next) => void page.pick("role", next)}
              />
            </Group>
          </div>
          <div className="fr:flex fr:flex-col fr:gap-1">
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
          </div>
          <ReadNotices screen={RUSH_SETTINGS_NOTIFICATION_SCREEN} />
          <ScrollToSetting />
        </>
      ) : null}
    </div>
  );
}

/** How the chapter votes on bids (#7674): one control for each rule. */
function VotingOnBids() {
  const { isOffline } = useNetwork();
  const page = useBidVoteSettings({ tell });
  const { access, roles, vote } = page;
  if (!vote) return null;
  const words = WORDS.voting;
  const locked = access.manage ? false : WORDS.cantChange;
  const { who, quorum, pass, namesSeenBy } = vote;
  const rolesFailed = roles.isError ? WORDS.joining.rolesFailed : undefined;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={words.heading}
        action={<AboutMark word={words.footnote} />}
      />
      <Group>
        <Row
          setting={settingId("bid-vote-voters")}
          title={words.who}
          meta={words.whoHint}
          wrap="whole"
          trailing={
            locked ? (
              <LockedValue why={locked}>
                {who.value ?? rolesFailed ?? LOCKED_WORDS.notSet}
              </LockedValue>
            ) : (
              <MultiPicker<string>
                label={words.who}
                shown={who.value}
                placeholder={rolesFailed ?? WORDS.joining.pick}
                disabled={isOffline || !roles.isSuccess}
                align="end"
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
            )
          }
        />
        <SavedNumberRow
          setting={settingId("bid-vote-quorum")}
          title={words.quorum}
          meta={quorum.of ?? words.quorumHint}
          value={String(quorum.percent)}
          unit={words.percent}
          min={RUSH_BID_VOTE_QUORUM_MIN}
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
          min={RUSH_BID_VOTE_PASS_MIN}
          max={RUSH_BID_VOTE_PASS_MAX}
          required
          check={votePassProblem}
          disabled={isOffline}
          locked={locked}
          onSave={page.savePass}
        />
        <Row
          setting={settingId("bid-vote-abstain")}
          title={words.abstain}
          meta={words.abstainHint}
          wrap="whole"
          trailing={
            <Switch
              label={words.abstain}
              track="Bid vote: members can abstain"
              checked={vote.abstain}
              disabled={isOffline}
              locked={locked || undefined}
              onCheckedChange={page.setAbstain}
            />
          }
        />
        <Row
          setting={settingId("bid-vote-names")}
          title={words.namesSeenBy}
          meta={words.namesSeenByHint}
          wrap="whole"
          trailing={
            locked ? (
              <LockedValue why={locked}>{namesSeenBy.label}</LockedValue>
            ) : (
              <Picker
                label={words.namesSeenBy}
                value={namesSeenBy.value}
                options={namesSeenBy.options}
                disabled={isOffline}
                align="end"
                onChange={page.pickNamesSeenBy}
              />
            )
          }
        />
      </Group>
    </div>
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
  /** The Settings entry the row draws (`settingMark`). */
  settingId?: string;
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
      title={title}
      meta={meta}
      wrap="whole"
      trailingFolds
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
            align="end"
            onChange={onPick}
          />
        )
      }
    />
  );
}

/** The interest form, the stages and the tags, each opening its view. */
function Tools({ open }: { open: OpenLevel }) {
  const page = useRecruitmentSettings({ tell });
  const pipeline = page.pipeline.data;
  const status = interestFormStatus(page.form.data);
  return (
    <Group>
      <ToolRow
        settingId="interest-form"
        title={WORDS.form.title}
        meta={WORDS.formHint}
        value={status}
        onOpen={() => open("interest-form")}
      />
      <ToolRow
        settingId="recruitment-stages"
        title={WORDS.stages.title}
        meta={WORDS.stages.hint}
        value={pipeline ? shownStageCount(pipeline.stages) : null}
        onOpen={() => open("stages")}
      />
      <ToolRow
        settingId="recruitment-tags"
        title={WORDS.tags.title}
        meta={WORDS.tags.hint}
        value={pipeline ? WORDS.tagCount(pipeline.tags.length) : null}
        onOpen={() => open("tags")}
      />
    </Group>
  );
}

function ToolRow({
  settingId,
  title,
  meta,
  value,
  onOpen,
}: {
  /** The Settings entry the row draws (`settingMark`). */
  settingId: string;
  title: string;
  /** What it is, in one line. */
  meta: string;
  value: string | null;
  onOpen: () => void;
}) {
  return (
    <Row
      setting={settingId}
      title={title}
      meta={meta}
      wrap="whole"
      onOpen={onOpen}
      value={value}
    />
  );
}
