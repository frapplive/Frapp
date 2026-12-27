"use client";

import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  type CouncilDuplicatePair,
  type CouncilMasterList,
  type CouncilSeason,
  type CouncilSeasonDraft,
} from "@repo/hooks/council-recruitment";
import {
  useCouncilCompare,
  useCouncilSeasonForm,
} from "@repo/hooks/use-council-recruitment";
import { CONTROL_WORDS, RECRUITMENT_TERM_MAX } from "@repo/validation";
import { CompareTable } from "../recruitment/compare-table";
import { Button } from "../ui/button";
import { DateField } from "../ui/date-field";
import { Dialog, DialogCancel } from "../ui/dialog";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "../ui/toast";

/**
 * New season, and Edit dates on one: its name and its days. The bid days are
 * optional, and each day is whole on this device's calendar, the last one
 * included. Drawn only while open, so each opening starts from the season.
 */
export function SeasonDialog({
  season,
  onClose,
  onSaved,
}: {
  /** The season being edited, or `null` for a new one. */
  season: CouncilSeason | null;
  onClose: () => void;
  onSaved: (season: CouncilSeason) => void;
}) {
  const form = useCouncilSeasonForm({ season, onSaved });
  const { draft, set } = form;
  useFailureToast(form.failure, {
    track: "council-recruitment: season failed",
    retry: form.save,
  });
  const day = (
    key: Exclude<keyof CouncilSeasonDraft, "term">,
    label: string,
    limits: { min?: string; max?: string },
    clears = false,
  ) => (
    <Field label={label}>
      <span className="fr:flex fr:items-center fr:gap-1">
        <DateField
          value={draft[key]}
          placeholder={WORDS.addDate}
          onChange={(value) => set({ [key]: value })}
          {...limits}
        />
        {clears && draft[key] ? (
          <IconButton
            size="small"
            label={`${CONTROL_WORDS.remove}: ${label}`}
            track="Clear season date"
            word={CONTROL_WORDS.remove}
            onClick={() => set({ [key]: null })}
          >
            <Symbol name="close" />
          </IconButton>
        ) : null}
      </span>
    </Field>
  );
  const opens = draft.opens ?? undefined;
  const closes = draft.closes ?? undefined;
  return (
    <Dialog
      open
      track={season ? WORDS.editSeason : WORDS.newSeason}
      onOpenChange={(open) => !open && onClose()}
      title={season ? season.term : WORDS.newSeason}
      changed={form.changed}
      busy={form.pending}
      actions={
        <>
          <DialogCancel />
          <Button
            type="submit"
            form="council-season"
            variant="main"
            pending={form.pending}
            unmet={form.unmet}
          >
            {season ? WORDS.save : WORDS.create}
          </Button>
        </>
      }
    >
      <form
        id="council-season"
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          form.save();
        }}
      >
        {/* A season keeps its name: everyone's sign-up is filed under it. */}
        {season ? null : (
          <Field label={WORDS.seasonName} error={form.nameProblem}>
            <TextField
              value={draft.term}
              autoFocus
              maxLength={RECRUITMENT_TERM_MAX}
              placeholder={WORDS.seasonNamePlaceholder}
              autoComplete="off"
              onChange={(event) => set({ term: event.target.value })}
            />
          </Field>
        )}
        {day("opens", WORDS.opens, { max: closes })}
        {day("bidsFrom", WORDS.bidsFrom, { min: opens, max: closes }, true)}
        {day(
          "bidsUntil",
          WORDS.bidsUntil,
          { min: draft.bidsFrom ?? opens, max: closes },
          true,
        )}
        {day("closes", WORDS.closes, { min: opens })}
      </form>
    </Dialog>
  );
}

/**
 * Two sign-ups that may be one person, side by side, then Different people
 * or Merge (`useCouncilCompare`), one pair after another until none is left.
 */
export function CouncilCompareDialog({
  pairs,
  list,
  onClose,
}: {
  pairs: readonly CouncilDuplicatePair[];
  list: Pick<CouncilMasterList, "candidates" | "chapters">;
  onClose: () => void;
}) {
  const compare = useCouncilCompare({
    pairs,
    list,
    onDone: onClose,
    tell: (line) =>
      errorToast({ line, track: "council-recruitment: compare failed" }),
  });
  if (!compare.shown) return null;
  return (
    <Dialog
      open
      track={WORDS.compare}
      onOpenChange={(open) => !open && onClose()}
      title={WORDS.samePerson}
      size="wide"
      busy={compare.busy}
      actions={
        <>
          <span className="fr:mr-auto fr:self-center fr:text-meta fr:text-text-muted">
            {WORDS.mergeLine}
          </span>
          <DialogCancel />
          <Button
            pending={compare.different.pending}
            onClick={compare.different.run}
          >
            {WORDS.differentPeople}
          </Button>
          <Button
            variant="main"
            pending={compare.merge.pending}
            onClick={compare.merge.run}
          >
            {WORDS.merge}
          </Button>
        </>
      }
    >
      <CompareTable heads={compare.shown.heads} rows={compare.shown.rows} />
    </Dialog>
  );
}
