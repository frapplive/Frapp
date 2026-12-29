"use client";

import { useState } from "react";
import {
  SEMESTER_PAGE_WORDS,
  useSemesterArchives,
  useSemesterDraft,
  type SettingsPagesContext,
  type SettingsPageView,
  useChatOnly,
} from "@repo/hooks";
import { semesterRowValues, useNewSemester } from "@repo/hooks/new-semester";
import {
  CONTROL_WORDS,
  SEMESTER_ROLLOVER_PERMISSIONS,
  SEMESTER_SETTINGS_COPY as COPY,
  can,
  canAll,
} from "@repo/validation";
import { UNCOLORED } from "@repo/theme/paper";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "@repo/ui/web/button";
import { DateField } from "@repo/ui/web/date-field";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { PaperField } from "@repo/ui/web/paper-field";
import { Plate, PlateRow } from "@repo/ui/web/plate";
import { Group } from "@repo/ui/web/group";
import { Row, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow, SkeletonWords } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { TwoColumns } from "../ui/two-columns";

/**
 * Settings › Semester: since when this one runs, with the button that ends
 * it, and the ones archived with their dates. New semester opens its form
 * inside the window, and what is typed there is kept when the officer goes
 * back (`useSemesterDraft` in `@repo/hooks`, which says what keeps it and
 * what clears it); the button then says Open draft.
 *
 * Who sees what follows the API (`SemesterRolloverController`): the list is
 * `GET /v1/semesters` (`members:view`); the button and its form
 * take `SEMESTER_ROLLOVER_PERMISSIONS`, and Start waits while
 * the chapter is chat only (`paidWriteHold`). The promotion switch takes `roles:manage`, which the
 * promotion path enforces.
 *
 * The phone's screens are `apps/mobile/frapp/settings/semester-screen.tsx`:
 * the same rows in the same order and words, its first with "This semester" as
 * the row's title.
 */
export function SemesterPage({
  context,
  view: opened,
}: {
  context: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  const permissions = context.permissions;
  const chatOnly = useChatOnly();
  const canStart =
    !chatOnly && canAll(SEMESTER_ROLLOVER_PERMISSIONS, permissions);
  // A search or a link lands on the new page; a viewer who can't start one
  // gets the Semester page, as today's does.
  const [view, setView] = useState<"page" | "new">(
    opened === "new-semester" ? "new" : "page",
  );
  const archives = useSemesterArchives();
  if (view === "new" && canStart) {
    return (
      <NewSemester
        archives={archives}
        canPromote={can("roles:manage", permissions)}
        onBack={() => setView("page")}
      />
    );
  }
  return (
    <SemesterOverview
      archives={archives}
      canStart={canStart}
      onStart={() => setView("new")}
    />
  );
}

type Archives = ReturnType<typeof useSemesterArchives>;

function SemesterOverview({
  archives,
  canStart,
  onStart,
}: {
  archives: Archives;
  canStart: boolean;
  onStart: () => void;
}) {
  const { status, archives: list } = archives;
  const { started } = useSemesterDraft();
  const { since, opensOn } = semesterRowValues(status, list);
  return (
    <TwoColumns
      first={
        <section className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={COPY.currentRow} />
          <Group>
            <Row
              setting="new-semester"
              wrap
              title={
                since ??
                (status === "loading" ? <SkeletonWords /> : COPY.currentRow)
              }
              trailing={
                canStart ? (
                  <Button
                    label={started ? COPY.openDraft : COPY.newShort}
                    variant="main"
                    track="New semester"
                    // A draft opens whenever: only a new one waits for the month.
                    unmet={started ? null : opensOn}
                    onClick={onStart}
                  />
                ) : null
              }
            />
          </Group>
        </section>
      }
      side={<ArchivedSemesters archives={archives} />}
    />
  );
}

function ArchivedSemesters({ archives }: { archives: Archives }) {
  const { status, archives: list } = archives;
  return (
    <section
      id="settings-archived-semesters"
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={COPY.archived} />
      {status === "loading" ? (
        <Skeleton label={COPY.loadingArchives}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : status === "error" ? (
        <ErrorCard
          title={COPY.loadFailed}
          onRetry={archives.retry}
          retrying={archives.retrying}
        />
      ) : list.length === 0 ? (
        <Group>
          <EmptyPlace place="records" />
        </Group>
      ) : (
        <Group>
          {list.map((archive) => (
            <Row
              key={archive.id}
              size="compact"
              title={archive.label}
              trailingFolds
              trailing={
                <RowValue>
                  {SEMESTER_PAGE_WORDS.range(
                    archive.start_date,
                    archive.end_date,
                  )}
                </RowValue>
              }
            />
          ))}
        </Group>
      )}
    </section>
  );
}

/**
 * The new-semester page: the name of the semester ending, its first and
 * last day, the promotion switch, and Start new semester, which asks first.
 * Every keystroke is kept in the draft; Discard draft is the one way out
 * that loses it, so it is the one that asks.
 */
function NewSemester({
  archives,
  canPromote,
  onBack,
}: {
  archives: Archives;
  canPromote: boolean;
  onBack: () => void;
}) {
  const semester = useNewSemester({
    archives,
    canPromote,
    tell: tellAs("semester-page: line"),
    onStarted: onBack,
  });
  const { hold } = usePaidWriteHold();

  return (
    <section className="fr:flex fr:flex-col fr:gap-4">
      <div>
        <LinkButton label={COPY.title} symbol="back" onClick={onBack} />
      </div>
      <SectionHeader title={COPY.newTitle} />
      <Plate
        color={UNCOLORED}
        over={COPY.ending}
        writing
        name={(atClass) => (
          <PaperField
            at={atClass}
            label={COPY.nameLabel}
            placeholder={COPY.namePlaceholder}
            value={semester.draft.label}
            onChange={(label) => semester.update({ label })}
          />
        )}
      >
        <PlateRow label={COPY.firstDay}>
          <DateField
            size="small"
            label={COPY.firstDay}
            placeholder={COPY.pickDay}
            value={semester.form.start || null}
            max={semester.form.end || undefined}
            onChange={(day) => semester.update({ start: day })}
          />
        </PlateRow>
        <PlateRow label={COPY.lastDay}>
          <DateField
            size="small"
            label={COPY.lastDay}
            placeholder={COPY.pickDay}
            value={semester.form.end || null}
            min={semester.form.start || undefined}
            onChange={(day) => semester.update({ end: day })}
          />
        </PlateRow>
        {canPromote ? (
          <PlateRow label={COPY.promoteLabel(semester.pledgeTerm)}>
            <Switch
              track="semester-page: promote label"
              label={COPY.promoteLabel(semester.pledgeTerm)}
              checked={semester.draft.promoteNewMembers}
              disabled={hold !== null || semester.pending}
              onCheckedChange={(on) =>
                semester.update({ promoteNewMembers: on })
              }
            />
          </PlateRow>
        ) : null}
      </Plate>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-3">
        {semester.started ? (
          <LinkButton
            label={SEMESTER_PAGE_WORDS.discardDraft}
            onClick={() => semester.setDiscarding(true)}
          />
        ) : null}
        <Button
          label={COPY.submit}
          variant="main"
          track="Start new semester"
          unmet={hold ?? semester.form.unmet}
          pending={semester.pending}
          onClick={() => semester.setConfirming(true)}
        />
      </div>
      <Dialog
        track="semester-page: confirm title"
        open={semester.confirming}
        onOpenChange={semester.setConfirming}
        title={COPY.confirmTitle(semester.form.name)}
        line={semester.confirmLine}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              variant="quiet"
              onClick={() => semester.setConfirming(false)}
            />
            <Button
              label={COPY.confirm}
              variant="main"
              onClick={semester.start}
            />
          </>
        }
      />
      <Dialog
        open={semester.discarding}
        onOpenChange={semester.setDiscarding}
        title={SEMESTER_PAGE_WORDS.discardTitle}
        line={SEMESTER_PAGE_WORDS.discardLine}
        actions={
          <>
            <Button
              label={SEMESTER_PAGE_WORDS.keep}
              size="small"
              onClick={() => semester.setDiscarding(false)}
            />
            <Button
              label={SEMESTER_PAGE_WORDS.discard}
              size="small"
              variant="quietDanger"
              onClick={semester.discard}
            />
          </>
        }
      />
    </section>
  );
}
