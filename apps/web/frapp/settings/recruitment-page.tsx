"use client";

import { ChevronRight } from "lucide-react";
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
import { errorCopy } from "@repo/hooks/error-copy";
import { useNetwork } from "@/lib/providers/network-provider";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import {
  FeaturePage,
  type FeatureTabParts,
  type FeatureView,
  type OpenFeatureView,
} from "./feature-page";
import { RowValue } from "./notifications-page";
import { InterestFormView } from "./recruitment-form";
import { Footnote, StagesView, TagsView } from "./recruitment-lists";
import { SavedNumberRow } from "./saved-field";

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

function tell(line: string) {
  toast({ line });
}

function recruitmentParts(
  _tab: FeatureTab,
  open: OpenFeatureView,
): FeatureTabParts {
  return { rules: <Rules />, tools: <Tools open={open} /> };
}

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
  const locked = !access.manage || isOffline;
  const days = (kind: RecruitmentDays) => {
    const stored = page.days(kind) ?? 0;
    const rule = RECRUITMENT_DAYS[kind];
    if (!access.manage) {
      return <Row title={rule.readOnly(stored)} meta={WORDS.cantChange} />;
    }
    return (
      <SavedNumberRow
        title={rule.label}
        meta={rule.hint}
        value={String(stored)}
        unit={WORDS.daysSuffix}
        min={rule.min}
        max={rule.max}
        required
        check={(next) => daysProblem(kind, next)}
        disabled={isOffline}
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
          </div>
          <div className="fr:flex fr:flex-col fr:gap-1">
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
              {WORDS.signUps.footnote}
              {access.manage ? null : ` ${WORDS.cantChange}`}
            </Footnote>
          </div>
          <BidRules locked={locked} />
        </>
      ) : null}
    </div>
  );
}

/**
 * Bids (Cutover 4.3, #6561): the class a yes moves a new member into, and
 * whether bid night's screen (`/bid-night`, counts only) may be put up.
 *
 * TODO(#6561): move these words to RECRUITMENT_WORDS.
 */
export const BID_RULE_WORDS = {
  heading: "Bids",
  classLabel: "New member class",
  classHint: "Where a yes to a bid moves in",
  pickOne: "Pick a class",
  noneYet: "Add a class in Members first",
  classFailed: "Couldn't change the new member class",
  nightLabel: "Bid night screen",
  nightHint:
    "How many have said yes, for a screen the room can see. Never names.",
  nightFailed: "Couldn't change bid night",
} as const;

function BidRules({ locked }: { locked: boolean }) {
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
      <SectionHeader title={BID_RULE_WORDS.heading} />
      <Group>
        <PickRow
          title={BID_RULE_WORDS.classLabel}
          meta={BID_RULE_WORDS.classHint}
          value={picked}
          options={options}
          placeholder={
            classes.isSuccess && options.length === 0
              ? BID_RULE_WORDS.noneYet
              : BID_RULE_WORDS.pickOne
          }
          disabled={locked || save.isPending || options.length === 0}
          onPick={(next) =>
            save.mutate(
              { new_member_class_id: next },
              {
                onError: (error) =>
                  tell(`${BID_RULE_WORDS.classFailed}. ${errorCopy(error)}`),
              },
            )
          }
        />
        <Row
          title={BID_RULE_WORDS.nightLabel}
          meta={BID_RULE_WORDS.nightHint}
          trailing={
            <Switch
              checked={on}
              label={BID_RULE_WORDS.nightLabel}
              disabled={locked || save.isPending}
              onCheckedChange={(next) =>
                save.mutate(
                  { bid_night_screen: next },
                  {
                    onError: (error) =>
                      tell(
                        `${BID_RULE_WORDS.nightFailed}. ${errorCopy(error)}`,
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
      title={title}
      meta={meta}
      trailing={
        <Picker<string>
          label={title}
          value={value}
          options={options}
          placeholder={placeholder}
          disabled={disabled}
          align="end"
          onChange={onPick}
        />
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
  title,
  value,
  onOpen,
}: {
  title: string;
  value: string | null;
  onOpen: () => void;
}) {
  return (
    <Row
      title={title}
      onOpen={onOpen}
      trailing={
        <>
          {value ? <RowValue>{value}</RowValue> : null}
          <ChevronRight
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
  );
}
