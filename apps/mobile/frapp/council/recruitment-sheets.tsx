import { StyleSheet, Text, View } from "react-native";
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
import { useMemberDisplayNames } from "@repo/hooks";
import { memberFace } from "@repo/hooks/member-face";
import { RUSH_PROSPECT_WORDS } from "@repo/hooks/rush-prospect";
import { CONTROL_WORDS, RECRUITMENT_TERM_MAX } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { CompareTable } from "@repo/ui/phone/compare-table";
import { IconButton } from "@repo/ui/phone/icon-button";
import { DateField } from "@repo/ui/phone/date-field";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * New season, and Edit dates on one, web's `SeasonDialog` in a sheet on the
 * same form (`useCouncilSeasonForm`). Drawn only while open, so each opening
 * starts from the season.
 */
export function SeasonSheet({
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
      <View style={styles.day}>
        <DateField
          value={draft[key]}
          placeholder={WORDS.addDate}
          onChange={(value) => set({ [key]: value })}
          {...limits}
        />
        {clears && draft[key] ? (
          <IconButton
            symbol="close"
            label={`${CONTROL_WORDS.remove}: ${label}`}
            track="Clear season date"
            onPress={() => set({ [key]: null })}
          />
        ) : null}
      </View>
    </Field>
  );
  const opens = draft.opens ?? undefined;
  const closes = draft.closes ?? undefined;
  return (
    <Sheet
      open
      track={season ? WORDS.editSeason : WORDS.newSeason}
      onClose={() => {
        if (!form.pending) onClose();
      }}
      title={season ? season.term : WORDS.newSeason}
      changed={form.changed}
      commit={{
        label: season ? WORDS.save : WORDS.create,
        pending: form.pending,
        unmet: form.unmet,
        onPress: form.save,
      }}
    >
      <View style={styles.form}>
        {/* A season keeps its name: everyone's sign-up is filed under it. */}
        {season ? null : (
          <Field label={WORDS.seasonName} error={form.nameProblem}>
            <TextField
              value={draft.term}
              autoFocus
              maxLength={RECRUITMENT_TERM_MAX}
              placeholder={WORDS.seasonNamePlaceholder}
              autoComplete="off"
              autoCapitalize="words"
              onChangeText={(term) => set({ term })}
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
      </View>
    </Sheet>
  );
}

/** Two sign-ups that may be one person, web's `CouncilCompareDialog`. */
export function CouncilCompareSheet({
  pairs,
  list,
  onClose,
}: {
  pairs: readonly CouncilDuplicatePair[];
  list: Pick<CouncilMasterList, "candidates" | "chapters">;
  onClose: () => void;
}) {
  const faces = useMemberDisplayNames();
  const compare = useCouncilCompare({
    pairs,
    list,
    onDone: onClose,
    tell: (line) =>
      errorToast({ line, track: "council-recruitment: compare failed" }),
  });
  if (!compare.shown) return null;
  return (
    <Sheet
      open
      track={WORDS.compare}
      onClose={() => {
        if (!compare.busy) onClose();
      }}
      title={WORDS.samePerson}
      changed={false}
      scrolls={false}
      commit={{
        label: WORDS.merge,
        pending: compare.merge.pending,
        onPress: compare.merge.run,
      }}
      options={
        <>
          <Text style={styles.line}>{WORDS.mergeLine}</Text>
          <Button
            label={WORDS.differentPeople}
            pending={compare.different.pending}
            onPress={compare.different.run}
          />
        </>
      }
    >
      <CompareTable
        heads={compare.shown.heads}
        rows={compare.shown.rows}
        words={RUSH_PROSPECT_WORDS}
        faceOf={({ id, name }) => memberFace(faces, id, name)}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  day: { flexDirection: "row", alignItems: "center", gap: space[1] },
  line: {
    ...text("meta"),
    width: "100%",
    color: color.textMuted,
    textAlign: "center",
  },
});
