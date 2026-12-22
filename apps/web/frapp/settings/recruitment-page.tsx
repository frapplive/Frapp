"use client";

import type { FeatureTab, SettingsPageView } from "@repo/hooks";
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
import { usePledgeClasses } from "@repo/hooks/use-pledge-classes";
import {
  useRushSettings,
  useSaveRushSettings,
} from "@repo/hooks/use-rush-pipeline";
import { failureLine } from "@repo/hooks/error-copy";
import { LOCKED_WORDS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { AboutMark } from "../ui/about-mark";
import { LockedValue } from "../ui/locked";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { tellAs } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type FeatureView,
  type OpenFeatureView,
} from "./feature-page";
import { RowValue } from "./notifications-page";
import { InterestFormView } from "./recruitment-form";
import { StagesView, TagsView } from "./recruitment-lists";
import { SavedNumberRow } from "./saved-field";
import { settingId } from "@repo/hooks/settings-search";
import { S } from "../ui/symbol";

/**
 * Settings › Chapter › Recruitment (3F9, #7451; R12Chapter): today's
 * Recruitment module page moved over, nothing added (Paul, 2026-12-10). The
 * module's switch, then Rules (the follow-up and bid days, who an accepted
 * prospect joins as, who hears about sign-ups and where their card goes),
 * Tools (the interest form, the stages and the tags, each a view in the
 * window: `?view=interest-form|stages|tags`, one question `&item=`), and
 * Who can, where reading notes is a permission like the rest.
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
  const opened = access.view ? recruitmentView(view, item) : undefined;
  return (
    <FeaturePage
      id="recruitment"
      opened={opened}
      parts={(tab, open) => (access.view ? recruitmentParts(tab, open) : {})}
    />
  );
}

/** A view the address opens straight to. */
function recruitmentView(
  view: SettingsPageView | undefined,
  item: string | undefined,
): FeatureView | undefined {
  if (view === "interest-form") {
    return {
      key: "interest-form",
      title: WORDS.form.title,
      body: <InterestFormView item={item} />,
    };
  }
  if (view === "stages") {
    return { key: "stages", title: WORDS.stages.title, body: <StagesView /> };
  }
  if (view === "tags") {
    return { key: "tags", title: WORDS.tags.title, body: <TagsView /> };
  }
  return undefined;
}

const tell = tellAs("recruitment-page: line");

function recruitmentParts(
  _tab: FeatureTab,
  open: OpenFeatureView,
): FeatureTabParts {
  return { rules: <Rules />, tools: <Tools open={open} /> };
}

/** Each days rule's Settings entry (`Row`'s `setting`). */
const DAYS_MARK: Readonly<Record<RecruitmentDays, string>> = {
  stale: settingId("follow-up-days"),
  bid: settingId("bid-expiry"),
};

/** The days, typed in place, and the three picks. */
function Rules() {
  const { isOffline } = useNetwork();
  const page = useRecruitmentSettings({ tell });
  const { access, settings, pipeline, picks } = page;
  if (pipeline.isPending || settings.isPending) {
    return (
      <Group>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Group>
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
        min={rule.min}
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
    <div className="fr:flex fr:flex-col fr:gap-4">
      <Group>
        {days("stale")}
        {days("bid")}
      </Group>
      {picks ? (
        <>
          <div className="fr:flex fr:flex-col fr:gap-1">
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
          <BidRules locked={locked} offline={isOffline} />
        </>
      ) : null}
    </div>
  );
}

/**
 * Bids (Cutover 4.3, #6561): the class a yes moves a new member into, and
 * whether bid night's screen (`/bid-night`, counts only) may be put up.
 */
function BidRules({
  locked,
  offline,
}: {
  locked: string | false;
  offline: boolean;
}) {
  const settings = useRushSettings();
  const classes = usePledgeClasses();
  const save = useSaveRushSettings();
  const data = settings.data;
  if (!data) return null;
  const list = Array.isArray(classes.data)
    ? (classes.data as { id: string; name: string }[])
    : [];
  const options = list.map((klass) => ({ value: klass.id, label: klass.name }));
  const picked =
    data.new_member_class_id &&
    options.some((option) => option.value === data.new_member_class_id)
      ? data.new_member_class_id
      : null;
  const on = data.bid_night_screen ?? true;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.bids.heading} />
      <Group>
        <PickRow
          title={WORDS.bids.classLabel}
          meta={WORDS.bids.classHint}
          value={picked}
          options={options}
          placeholder={
            classes.isSuccess && options.length === 0
              ? WORDS.bids.noneYet
              : WORDS.bids.pickOne
          }
          disabled={offline || save.isPending || options.length === 0}
          locked={locked}
          onPick={(next) =>
            save.mutate(
              { new_member_class_id: next },
              {
                onError: (error) =>
                  tell(failureLine(error, WORDS.bids.classFailed), "failed"),
              },
            )
          }
        />
        <Row
          title={WORDS.bids.nightLabel}
          meta={WORDS.bids.nightHint}
          trailing={
            <Switch
              checked={on}
              label={WORDS.bids.nightLabel}
              disabled={offline || save.isPending}
              locked={locked}
              onCheckedChange={(next) =>
                save.mutate(
                  { bid_night_screen: next },
                  {
                    onError: (error) =>
                      tell(
                        failureLine(error, WORDS.bids.nightFailed),
                        "failed",
                      ),
                  },
                )
              }
            />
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
function Tools({ open }: { open: OpenFeatureView }) {
  const page = useRecruitmentSettings({ tell });
  const pipeline = page.pipeline.data;
  const status = interestFormStatus(page.form.data);
  return (
    <Group>
      <ToolRow
        settingId="interest-form"
        title={WORDS.form.title}
        value={status}
        onOpen={() =>
          open({
            key: "interest-form",
            title: WORDS.form.title,
            body: <InterestFormView />,
          })
        }
      />
      <ToolRow
        settingId="recruitment-stages"
        title={WORDS.stages.title}
        value={pipeline ? shownStageCount(pipeline.stages) : null}
        onOpen={() =>
          open({
            key: "stages",
            title: WORDS.stages.title,
            body: <StagesView />,
          })
        }
      />
      <ToolRow
        settingId="recruitment-tags"
        title={WORDS.tags.title}
        value={pipeline ? WORDS.tagCount(pipeline.tags.length) : null}
        onOpen={() =>
          open({ key: "tags", title: WORDS.tags.title, body: <TagsView /> })
        }
      />
    </Group>
  );
}

function ToolRow({
  settingId,
  title,
  value,
  onOpen,
}: {
  /** The Settings entry the row draws (`settingMark`). */
  settingId: string;
  title: string;
  value: string | null;
  onOpen: () => void;
}) {
  return (
    <Row
      setting={settingId}
      title={title}
      onOpen={onOpen}
      trailing={
        <>
          {value ? <RowValue>{value}</RowValue> : null}
          <S.open
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
  );
}
