import { useState } from "react";
import { formatDay, localIsoDate } from "@repo/formatting";
import {
  SEMESTER_SETTINGS_COPY as COPY,
  currentSemesterStart,
  dayAfter,
  semesterRolloverOpensOn,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import {
  SEMESTER_PAGE_WORDS,
  newSemesterForm,
  useSemesterDraft,
  useSemesterPledgeTerm,
  type SemesterArchivesStatus,
} from "./semester-draft";
import { useSemesterRollover, type SemesterArchive } from "./use-semesters";
import type { Tell } from "./use-failure-line";

/**
 * Settings › Semester's logic (3F4, #7446), one model for web's page
 * (`apps/web/frapp/settings/semester-page.tsx`) and the phone's screens
 * (`apps/mobile/frapp/settings/semester-screen.tsx`). Each app draws its own
 * rows, says the outcome with its own toast, and goes back its own way.
 */

/**
 * The Semester page's two values: since when this semester runs, and, when
 * the month's one new semester is spent, the day Start opens again. Both
 * null until the archives have loaded.
 */
export function semesterRowValues(
  status: SemesterArchivesStatus,
  archives: readonly SemesterArchive[],
): { since: string | null; opensOn: string | null } {
  if (status !== "ready") return { since: null, opensOn: null };
  const opensOn = semesterRolloverOpensOn(archives);
  return {
    since: SEMESTER_PAGE_WORDS.since(currentSemesterStart(archives)),
    opensOn: opensOn ? COPY.opensOn(formatDay(opensOn) ?? opensOn) : null,
  };
}

/**
 * Start a new semester: the kept draft, the form it makes, the confirm and
 * the discard, and the start itself. `tell` says the outcome; `onStarted`
 * runs after a start the server took, once the draft is cleared.
 */
export function useNewSemester({
  archives,
  canPromote,
  tell,
  onStarted,
}: {
  archives: {
    status: SemesterArchivesStatus;
    archives: readonly SemesterArchive[];
  };
  /** Holds `roles:manage`, which the promotion switch takes. */
  canPromote: boolean;
  tell: Tell;
  onStarted: () => void;
}) {
  const { draft, started, update, clear } = useSemesterDraft();
  const pledgeTerm = useSemesterPledgeTerm();
  const rollover = useSemesterRollover();
  const [confirming, setConfirming] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const form = newSemesterForm({
    draft,
    status: archives.status,
    archives: archives.archives,
    today: localIsoDate(new Date()),
  });
  // Promoting is sent, and said, only when the switch is shown: a role
  // without `roles:manage` never sees it, so a draft kept from a viewer who
  // could promote is never sent by one who can't.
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
        tell(`${COPY.started}. ${COPY.startedBody(sent.name, sent.promote)}`);
        onStarted();
      })
      .catch((error: unknown) =>
        tell(
          failureLine(error, COPY.failed, {
            serverWritesForMembers: true,
          }),
          "failed",
        ),
      );
  };

  return {
    draft,
    started,
    update,
    pledgeTerm,
    pending: rollover.isPending,
    form,
    confirming,
    setConfirming,
    /** The confirm's line: the name, its days, the day after, the promotion. */
    confirmLine: COPY.confirmBody(
      form.name,
      SEMESTER_PAGE_WORDS.range(form.start, form.end),
      nextDay ? formatDay(nextDay) : null,
      promote,
    ),
    start,
    discarding,
    setDiscarding,
    /** Discard draft's confirm: throws the draft away. */
    discard: () => {
      setDiscarding(false);
      clear();
    },
  };
}
