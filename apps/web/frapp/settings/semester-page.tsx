"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { formatDay, localIsoDate } from "@repo/formatting";
import {
  SEMESTER_PAGE_WORDS,
  errorCopy,
  newSemesterForm,
  useSemesterArchives,
  useSemesterDraft,
  useSemesterPledgeTerm,
  useSemesterRollover,
  type SemesterArchive,
  type SemesterArchivesStatus,
  type SettingsPagesContext,
  type SettingsPageView,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  SEMESTER_ROLLOVER_PERMISSIONS,
  SEMESTER_SETTINGS_COPY as COPY,
  can,
  canAll,
  currentSemesterStart,
  dayAfter,
  semesterRolloverOpensOn,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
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
 * button take `SEMESTER_ROLLOVER_PERMISSIONS`, and the button the chapter's
 * subscription too (`paidWriteHold`, as today's page scopes its gate to the
 * rollover alone). The promotion switch takes `roles:manage`, which the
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
  const canStart = canAll(SEMESTER_ROLLOVER_PERMISSIONS, permissions);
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
            trailing={
              status === "ready" ? (
                <RowValue>
                  {SEMESTER_PAGE_WORDS.since(currentSemesterStart(list))}
                </RowValue>
              ) : null
            }
          />
          {canStart ? (
            <StartRow status={status} archives={list} onOpen={onStart} />
          ) : null}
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
          <EmptyLine>{COPY.noArchives}</EmptyLine>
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
  status,
  archives,
  onOpen,
}: {
  status: SemesterArchivesStatus;
  archives: readonly SemesterArchive[];
  onOpen: () => void;
}) {
  const { started } = useSemesterDraft();
  const opensOn = status === "ready" ? semesterRolloverOpensOn(archives) : null;
  return (
    <Row
      size="compact"
      title={COPY.newRow}
      onOpen={onOpen}
      trailing={
        <>
          {started ? (
            <Chip>{SEMESTER_PAGE_WORDS.draft}</Chip>
          ) : opensOn ? (
            <RowValue>{COPY.opensOn(formatDay(opensOn) ?? opensOn)}</RowValue>
          ) : null}
          <ChevronRight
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
  const { draft, started, update, clear } = useSemesterDraft();
  const pledgeTerm = useSemesterPledgeTerm();
  const rollover = useSemesterRollover();
  const paid = usePaidWriteHold();
  const [confirming, setConfirming] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const form = newSemesterForm({
    draft,
    status: archives.status,
    archives: archives.archives,
    today: localIsoDate(new Date()),
  });
  const hold = paid.hold;
  // Promoting is sent, and said, only when the switch is shown: a role
  // without `roles:manage` never sees it, so a remembered draft can't send it.
  const promoting = draft.promoteNewMembers && canPromote;
  const promote = promoting ? { pledgeTerm } : null;
  const nextDay = form.end ? dayAfter(form.end) : null;

  const start = () => {
    setConfirming(false);
    const sent = { name: form.name, promote };
    rollover
      .mutateAsync({
        label: form.name,
        start_date: form.start,
        end_date: form.end,
        promote_new_members: promoting,
      })
      .then(() => {
        clear();
        toast({
          line: `${COPY.started}. ${COPY.startedBody(sent.name, sent.promote)}`,
        });
        onBack();
      })
      .catch((error: unknown) =>
        toast({
          line: `${COPY.failed}. ${errorCopy(error, COPY.failedFallback, {
            serverWritesForMembers: true,
          })}`,
        }),
      );
  };

  return (
    <section className="fr:flex fr:flex-col fr:gap-4">
      <div>
        <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
          <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
          {COPY.title}
        </LinkButton>
      </div>
      <SectionHeader
        title={COPY.newTitle}
        action={
          started ? (
            <LinkButton onClick={() => setDiscarding(true)}>
              {SEMESTER_PAGE_WORDS.discardDraft}
            </LinkButton>
          ) : null
        }
      />
      <Field label={COPY.nameLabel}>
        <TextField
          value={draft.label}
          placeholder={COPY.namePlaceholder}
          onChange={(event) => update({ label: event.target.value })}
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
              value={form.start || null}
              max={form.end || undefined}
              onChange={(day) => update({ start: day })}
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
              value={form.end || null}
              min={form.start || undefined}
              onChange={(day) => update({ end: day })}
            />
          }
        />
        {canPromote ? (
          <Row
            size="compact"
            title={COPY.promoteLabel(pledgeTerm)}
            trailing={
              <Switch
                label={COPY.promoteLabel(pledgeTerm)}
                checked={draft.promoteNewMembers}
                disabled={hold !== null || rollover.isPending}
                onCheckedChange={(on) => update({ promoteNewMembers: on })}
              />
            }
          />
        ) : null}
      </Group>
      <div>
        <Button
          variant="main"
          unmet={hold ?? form.unmet}
          pending={rollover.isPending}
          onClick={() => setConfirming(true)}
        >
          {COPY.submit}
        </Button>
      </div>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={COPY.confirmTitle(form.name)}
        line={COPY.confirmBody(
          form.name,
          SEMESTER_PAGE_WORDS.range(form.start, form.end),
          nextDay ? formatDay(nextDay) : null,
          promote,
        )}
        actions={
          <>
            <Button variant="quiet" onClick={() => setConfirming(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="main" onClick={start}>
              {COPY.submit}
            </Button>
          </>
        }
      />
      <Dialog
        open={discarding}
        onOpenChange={setDiscarding}
        title={SEMESTER_PAGE_WORDS.discardTitle}
        line={SEMESTER_PAGE_WORDS.discardLine}
        actions={
          <>
            <Button size="small" onClick={() => setDiscarding(false)}>
              {SEMESTER_PAGE_WORDS.keep}
            </Button>
            <Button
              size="small"
              variant="quietDanger"
              onClick={() => {
                setDiscarding(false);
                clear();
              }}
            >
              {SEMESTER_PAGE_WORDS.discard}
            </Button>
          </>
        }
      />
    </section>
  );
}
