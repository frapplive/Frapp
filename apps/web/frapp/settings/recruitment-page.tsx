"use client";

import { ChevronRight } from "lucide-react";
import type { FeatureTab, SettingsPageView } from "@repo/hooks";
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
import { useNetwork } from "@/lib/providers/network-provider";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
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
import { SavedField } from "./saved-field";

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
      <div className="fr:flex fr:flex-col fr:gap-1 fr:px-control-inset fr:py-2">
        <SavedField
          label={`${rule.label} (${WORDS.daysSuffix})`}
          value={String(stored)}
          inputMode="numeric"
          maxLength={2}
          required
          accept={acceptDays}
          check={(next) => daysProblem(kind, next)}
          disabled={isOffline}
          onSave={(next) => page.saveDays(kind, next)}
          className="fr:w-field-area"
        />
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{rule.hint}</p>
      </div>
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
        </>
      ) : null}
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
