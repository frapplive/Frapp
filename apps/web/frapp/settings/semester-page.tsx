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
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { Field, TextField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { RowValue } from "./notifications-page";

/**
 * Settings › Semester in the new Frapp (3F4, #7446; R15Settings "Semester",
 * "Starting a new semester" and "An unsaved change"): which semester this
 * is, the row that starts a new one, and the archived semesters with their
 * dates. Start a new semester opens inside the window, and what is typed
 * there is kept when the officer goes back (`useSemesterDraft` in
 * `@repo/hooks`, which says what keeps it and what clears it); its row then
 * says Draft.
 *
 * Who sees what follows the API (`SemesterRolloverController`): the list is
 * `GET /v1/semesters` (`members:view`); the Start row, its page and its
 * button take `SEMESTER_ROLLOVER_PERMISSIONS`, and the button waits while
 * the chapter is chat only (`paidWriteHold`). The promotion switch takes `roles:manage`, which the
 * promotion path enforces.
 *
 * The phone's screens are `apps/mobile/frapp/settings/semester-screen.tsx`:
 * the same rows in the same order and words.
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
  const { since, opensOn } = semesterRowValues(status, list);
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section
        id="settings-this-semester"
        className="fr:flex fr:flex-col fr:gap-1"
      >
        <SectionHeader title={COPY.thisSemester} />
        <Group>
          <Row
            size="compact"
            title={COPY.currentRow}
            trailingGives
            trailing={since !== null ? <RowValue>{since}</RowValue> : null}
          />
          {canStart ? <StartRow opensOn={opensOn} onOpen={onStart} /> : null}
        </Group>
      </section>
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
    </div>
  );
}

/**
 * Start a new semester: Draft while it holds something unfinished, else
 * when the month's one new semester is spent, the day it opens again.
 */
function StartRow({
  opensOn,
  onOpen,
}: {
  opensOn: string | null;
  onOpen: () => void;
}) {
  const { started } = useSemesterDraft();
  return (
    <Row
      size="compact"
      setting="new-semester"
      title={COPY.newRow}
      onOpen={onOpen}
      trailing={
        <>
          {started ? (
            <Chip>{SEMESTER_PAGE_WORDS.draft}</Chip>
          ) : opensOn ? (
            <RowValue>{opensOn}</RowValue>
          ) : null}
          <S.open
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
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
        <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
          <S.back aria-hidden="true" className="fr:size-icon-small" />
          {COPY.title}
        </LinkButton>
      </div>
      <SectionHeader
        title={COPY.newTitle}
        action={
          semester.started ? (
            <LinkButton onClick={() => semester.setDiscarding(true)}>
              {SEMESTER_PAGE_WORDS.discardDraft}
            </LinkButton>
          ) : null
        }
      />
      <Field label={COPY.nameLabel}>
        <TextField
          value={semester.draft.label}
          placeholder={COPY.namePlaceholder}
          onChange={(event) => semester.update({ label: event.target.value })}
        />
      </Field>
      <Group>
        <Row
          size="compact"
          title={COPY.firstDay}
          trailing={
            <DateField
              size="chip"
              label={COPY.firstDay}
              placeholder={COPY.firstDayPlaceholder}
              value={semester.form.start || null}
              max={semester.form.end || undefined}
              onChange={(day) => semester.update({ start: day })}
            />
          }
        />
        <Row
          size="compact"
          title={COPY.lastDay}
          trailing={
            <DateField
              size="chip"
              label={COPY.lastDay}
              placeholder={COPY.lastDayPlaceholder}
              value={semester.form.end || null}
              min={semester.form.start || undefined}
              onChange={(day) => semester.update({ end: day })}
            />
          }
        />
        {canPromote ? (
          <Row
            size="compact"
            title={COPY.promoteLabel(semester.pledgeTerm)}
            trailing={
              <Switch
                track="semester-page: promote label"
                label={COPY.promoteLabel(semester.pledgeTerm)}
                checked={semester.draft.promoteNewMembers}
                disabled={hold !== null || semester.pending}
                onCheckedChange={(on) =>
                  semester.update({ promoteNewMembers: on })
                }
              />
            }
          />
        ) : null}
      </Group>
      <div>
        <Button
          variant="main"
          unmet={hold ?? semester.form.unmet}
          pending={semester.pending}
          onClick={() => semester.setConfirming(true)}
        >
          {COPY.submit}
        </Button>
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
              variant="quiet"
              onClick={() => semester.setConfirming(false)}
            >
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="main" onClick={semester.start}>
              {COPY.submit}
            </Button>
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
            <Button size="small" onClick={() => semester.setDiscarding(false)}>
              {SEMESTER_PAGE_WORDS.keep}
            </Button>
            <Button
              size="small"
              variant="quietDanger"
              onClick={semester.discard}
            >
              {SEMESTER_PAGE_WORDS.discard}
            </Button>
          </>
        }
      />
    </section>
  );
}
