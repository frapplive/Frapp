"use client";

import { useId } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  STUDY_HOURS_WORDS as WORDS,
  studyAddLabel,
  studyHoursTyped,
} from "@repo/hooks/study-hours";
import {
  useStudyHoursForm,
  type StudyHoursFormFor,
} from "@repo/hooks/study-hours-page";
import { localIsoDate } from "@repo/formatting";
import { STUDY_REQUIREMENT_MINUTES_MAX } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { AboutMark } from "@repo/ui/web/word-mark";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { Chip } from "@repo/ui/web/chip";
import { DateField } from "@repo/ui/web/date-field";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Face } from "@repo/ui/web/face";
import { SearchField } from "@repo/ui/web/field";
import { NumberField } from "@repo/ui/web/number-field";
import { Group } from "@repo/ui/web/group";
import { Choice } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";

const tell = tellAs("study-hours-form: line");

type Form = ReturnType<typeof useStudyHoursForm>;

/**
 * Who owes hours (#8758): people picked here, or the one person it opened
 * on, how many hours, and every week or once by a day. Saving replaces what
 * each of them owed. The phone's sheet is
 * `apps/mobile/frapp/settings/study-hours-form.tsx`; the draft is
 * `useStudyHoursForm`.
 */
export function StudyHoursForm({
  about,
  onClose,
}: {
  about: StudyHoursFormFor;
  onClose: () => void;
}) {
  const id = useId();
  const { hold } = usePaidWriteHold();
  const form = useStudyHoursForm({ about, tell, onSaved: onClose });
  return (
    <Dialog
      open
      track="Who owes study hours"
      size="wide"
      title={form.picking ? WORDS.formTitle : WORDS.change}
      mark={<AboutMark mark="lock" word={WORDS.private} />}
      line={about === "new" ? undefined : about.name}
      changed={form.changed}
      busy={form.saving}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <>
          <DialogCancel disabled={form.saving} />
          <Button
            label={
              form.picking ? studyAddLabel(form.draft.userIds.size) : WORDS.save
            }
            type="submit"
            form={id}
            variant="main"
            track="Save study hours"
            unmet={hold ?? form.unmet}
            pending={form.saving}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-3.5">
        {/* Outside the form, so Enter in the search doesn't save it. */}
        {form.picking ? <Who form={form} /> : null}
        <form
          id={id}
          onSubmit={(event) => {
            event.preventDefault();
            if (!hold) form.save();
          }}
        >
          <Amount form={form} />
        </form>
      </div>
    </Dialog>
  );
}

/**
 * One height however many are found, so the dialog, and the search in it,
 * stay still while a name is typed.
 */
const PEOPLE_CLASS = "fr:h-picker-list fr:overflow-y-auto";

/** Who: a search, the groups one press picks, then everyone, each ticked. */
function Who({ form }: { form: Form }) {
  const { read, found, groups, draft } = form;
  const { avatarTintFor } = useMemberDisplayNames();
  if (read.data === undefined) {
    return read.isError ? (
      <ErrorCard
        title={WORDS.peopleFailed}
        error={read.error}
        onRetry={() => void read.refetch()}
        retrying={read.isFetching}
      />
    ) : (
      <div className={PEOPLE_CLASS}>
        <Skeleton label={WORDS.formTitle}>
          <Group>
            <SkeletonRow size="compact" />
            <SkeletonRow size="compact" />
            <SkeletonRow size="compact" />
          </Group>
        </Skeleton>
      </div>
    );
  }
  return (
    <>
      <SearchField
        size="base"
        value={form.find}
        onChange={form.setFind}
        label={WORDS.find}
        placeholder={WORDS.find}
        autoFocus
      />
      <div className="fr:flex fr:flex-wrap fr:gap-2">
        {groups.map((group) => (
          <Chip
            label={`${group.label} ${group.count}`}
            key={group.key}
            track={`Study hours pick: ${group.key}`}
            pressed={group.on}
            onPress={() => form.toggleGroup(group.key)}
          />
        ))}
      </div>
      <div className={PEOPLE_CLASS}>
        {found.length === 0 ? (
          <EmptyLine line={WORDS.nobodyFound} />
        ) : (
          <Group role="group" aria-label={WORDS.formTitle}>
            {found.map((person) => (
              <div
                key={person.userId}
                className="fr:flex fr:min-h-row-compact fr:flex-col fr:justify-center fr:border-t fr:border-line fr:px-control-inset fr:first:border-t-0"
              >
                <Checkbox
                  boxAt="end"
                  track="Study hours pick: person"
                  checked={draft.userIds.has(person.userId)}
                  onCheckedChange={() => form.toggle(person.userId)}
                >
                  <span className="fr:flex fr:items-center fr:gap-3 fr:py-1">
                    <Face
                      size="small"
                      name={person.name}
                      src={person.avatarUrl}
                      tint={avatarTintFor(person.userId)}
                    />
                    <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                      {person.name}
                    </span>
                    {person.owes ? (
                      <span className="fr:shrink-0 fr:text-meta fr:text-text-muted">
                        {person.owes}
                      </span>
                    ) : null}
                  </span>
                </Checkbox>
              </div>
            ))}
          </Group>
        )}
      </div>
    </>
  );
}

/** How many, and every week or once by a day. */
function Amount({ form }: { form: Form }) {
  const { draft, set } = form;
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-between fr:gap-3">
      <NumberField
        label={WORDS.howMany}
        unit={draft.hours === "1" ? WORDS.hour : WORDS.hours}
        typed={studyHoursTyped}
        min={1}
        max={STUDY_REQUIREMENT_MINUTES_MAX / 60}
        value={draft.hours}
        onChange={(hours) => set({ hours })}
      />
      <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        {draft.kind === "once" ? (
          <DateField
            label={WORDS.dueDay}
            placeholder={WORDS.pickDay}
            value={draft.dueOn}
            min={localIsoDate(form.today)}
            now={form.today}
            onChange={(dueOn) => set({ dueOn })}
          />
        ) : null}
        <Choice
          label={WORDS.howOften}
          value={draft.kind}
          onChange={(kind) => set({ kind })}
          options={[
            { value: "weekly", label: WORDS.weekly },
            { value: "once", label: WORDS.once },
          ]}
        />
      </span>
    </div>
  );
}
