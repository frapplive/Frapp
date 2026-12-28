import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  studyAddLabel,
  STUDY_HOURS_WORDS as WORDS,
  studyHoursTyped,
  type StudyCandidate,
} from "@repo/hooks/study-hours";
import {
  useStudyHoursForm,
  type StudyHoursFormFor,
} from "@repo/hooks/study-hours-page";
import { localIsoDate } from "@repo/formatting";
import type { StudyRequirementKind } from "@repo/validation";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { color, scrollbar, size, space, text } from "@repo/theme/phone";
import { Chip } from "@repo/ui/phone/chip";
import { ChoiceMark } from "@repo/ui/phone/choice-mark";
import { DateField } from "@repo/ui/phone/date-field";
import { Face } from "@repo/ui/phone/face";
import { NumberField } from "@repo/ui/phone/number-field";
import { pressTag } from "@repo/ui/phone/press-name";
import { Group } from "@repo/ui/phone/group";
import { Choice } from "@repo/ui/phone/segments";
import { Sheet, SheetSearch } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";

const tell = tellAs("study-hours-form: line");

type Form = ReturnType<typeof useStudyHoursForm>;

/**
 * Who owes hours, in its sheet (#8758): Add people picks who, then how many
 * hours, every week or once by a day; Change hours opens it on one person,
 * already filled in. Mounted only while open, so each opening starts clean.
 */
export function StudyHoursSheet({
  about,
  onClose,
}: {
  about: StudyHoursFormFor;
  onClose: () => void;
}) {
  const form = useStudyHoursForm({ about, tell, onSaved: onClose });
  const { hold } = usePaidWriteHold();
  const { draft } = form;
  return (
    <Sheet
      open
      onClose={onClose}
      track="Who owes study hours"
      title={form.picking ? WORDS.formTitle : WORDS.change}
      meta={
        about === "new" ? WORDS.private : `${about.name} · ${WORDS.private}`
      }
      changed={form.changed}
      commit={{
        label: form.picking ? studyAddLabel(draft.userIds.size) : WORDS.save,
        track: "Save study hours",
        unmet: hold ?? form.unmet,
        pending: form.saving,
        onPress: form.save,
      }}
    >
      <View style={styles.form}>
        {form.picking ? <Who form={form} /> : null}
        <View style={styles.line}>
          <NumberField
            label={WORDS.howMany}
            unit={draft.hours === "1" ? WORDS.hour : WORDS.hours}
            typed={studyHoursTyped}
            value={draft.hours}
            onChange={(hours) => form.set({ hours })}
          />
          <Choice<StudyRequirementKind>
            size="small"
            label={WORDS.howOften}
            value={draft.kind}
            onChange={(kind) => form.set({ kind })}
            options={[
              { value: "weekly", label: WORDS.weekly },
              { value: "once", label: WORDS.once },
            ]}
          />
        </View>
        {draft.kind === "once" ? (
          <View style={styles.line}>
            <Text style={styles.by}>{WORDS.due}</Text>
            <DateField
              label={WORDS.dueDay}
              placeholder={WORDS.pickDay}
              value={draft.dueOn}
              min={localIsoDate(form.today)}
              onChange={(dueOn) => form.set({ dueOn })}
            />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

/** Who: a search, the groups one press picks, then everyone, each ticked. */
function Who({ form }: { form: Form }) {
  const { read, found, groups } = form;
  if (read.data === undefined) {
    return read.isError ? (
      <ErrorCard
        title={WORDS.peopleFailed}
        error={read.error}
        onRetry={() => void read.refetch()}
        retrying={read.isFetching}
      />
    ) : (
      <View style={styles.people}>
        <Skeleton label={WORDS.formTitle}>
          <SkeletonRow size="base" />
          <SkeletonRow size="base" />
          <SkeletonRow size="base" />
        </Skeleton>
      </View>
    );
  }
  return (
    <>
      <SheetSearch
        placeholder={WORDS.find}
        value={form.find}
        onChange={form.setFind}
      />
      <View style={styles.groups}>
        {groups.map((group) => (
          <Chip
            key={group.key}
            track={`Study hours pick: ${group.key}`}
            label={`${group.label} ${group.count}`}
            pressed={group.on}
            onPress={() => {
              selectionHaptic();
              form.toggleGroup(group.key);
            }}
          />
        ))}
      </View>
      {found.length === 0 ? (
        <View style={styles.people}>
          <EmptyLine line={WORDS.nobodyFound} />
        </View>
      ) : (
        <ScrollView
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          indicatorStyle={scrollbar.indicatorOnPhone}
          style={styles.people}
        >
          <Group>
            {found.map((person) => (
              <PersonLine
                key={person.userId}
                person={person}
                picked={form.draft.userIds.has(person.userId)}
                onPress={() => form.toggle(person.userId)}
              />
            ))}
          </Group>
        </ScrollView>
      )}
    </>
  );
}

/** Someone to pick: what they owe already under their name, and a box. */
function PersonLine({
  person,
  picked,
  onPress,
}: {
  person: StudyCandidate;
  picked: boolean;
  onPress: () => void;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  return (
    <Pressable
      {...pressTag("Study hours pick: person")}
      accessibilityRole="checkbox"
      accessibilityLabel={[person.name, person.owes].filter(Boolean).join(", ")}
      accessibilityState={{ checked: picked }}
      onPress={() => {
        selectionHaptic();
        onPress();
      }}
      style={({ pressed }) => [styles.person, pressed && styles.personPressed]}
    >
      <Face
        name={person.name}
        src={person.avatarUrl}
        tint={avatarTintFor(person.userId)}
        size="small"
      />
      <View style={styles.words}>
        <Text numberOfLines={1} style={styles.name}>
          {person.name}
        </Text>
        {person.owes ? (
          <Text numberOfLines={1} style={styles.owes}>
            {person.owes}
          </Text>
        ) : null}
      </View>
      <ChoiceMark shape="square" checked={picked} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingBottom: space[4] },
  groups: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  // One height however many are found, so the sheet, and the search in it,
  // stay still while a name is typed.
  people: { height: size.pickerList },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
  },
  personPressed: { backgroundColor: color.fillHover },
  words: { flex: 1 },
  name: { ...text("bodyLarge"), color: color.text },
  owes: { ...text("meta"), color: color.textMuted },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
  },
  by: { ...text("label"), color: color.textMuted },
});
