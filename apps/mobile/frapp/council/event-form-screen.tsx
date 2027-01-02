import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { groupCouncilChapters, useCouncilChapters } from "@repo/hooks";
import {
  EVENT_FORM_LABELS,
  withEventFormDate,
  withEventFormEnd,
  withEventFormStart,
} from "@repo/chat-core/event-form";
import {
  COUNCIL_CHAPTERS_ALL,
  COUNCIL_CHAPTERS_NONE,
  COUNCIL_EVENT_NEED_OPTIONS,
  COUNCIL_EVENT_WORDS as WORDS,
  COUNCIL_NEED_MAX,
  councilChaptersPicked,
  councilChaptersPressed,
  councilRoleOffers,
  isCouncilChapterPicked,
  type CouncilEventDetail,
  type CouncilEventRow,
} from "@repo/hooks/council-events";
import { useCouncilEventForm } from "@repo/hooks/use-council-events";
import {
  COUNCIL_EVENT_DESCRIPTION_MAX,
  COUNCIL_EVENT_LOCATION_MAX,
  COUNCIL_EVENT_NAME_MAX,
  COUNCIL_EVENT_ROLE_MAX,
  COUNCIL_EVENT_ROLES_MAX,
} from "@repo/validation";
import { ProblemLine } from "../calendar/form-rows";
import { TypeRow } from "@repo/ui/phone/form-row";
import { FormTitle } from "@repo/ui/phone/form-title";
import { WhenRow } from "../calendar/when-row";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Chip } from "@repo/ui/phone/chip";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Header } from "../ui/header";
import { NumberField } from "@repo/ui/phone/number-field";
import { MultiPicker, type PickerOption } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { Choice } from "@repo/ui/phone/segments";
import { Sheet, SheetSearch } from "@repo/ui/phone/sheet";
import { toast } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";

/**
 * A council's New event and Edit on the phone (#8909; board cv-1), web's
 * `CouncilEventFormPane` as a pushed screen: when and where, which chapters
 * come, and what each one sends.
 */
export function CouncilEventFormScreen({
  editing,
  day,
  onClose,
  onSaved,
}: {
  editing: CouncilEventRow | null;
  /** The day picked on the calendar. */
  day?: string;
  onClose: () => void;
  onSaved: (event: CouncilEventDetail) => void;
}) {
  const form = useCouncilEventForm({
    editing,
    day,
    onClose,
    onSaved: (event, here) => {
      toast({
        line: editing ? WORDS.saved : WORDS.created(event.name),
        track: editing ? "council event: saved" : "council event: created",
      });
      if (here) onSaved(event);
    },
  });
  const { draft, set } = form;
  const guard = useUnsavedGuard({ changed: form.changed && !form.pending });
  const unmet =
    form.unmet ?? (editing && !form.changed ? WORDS.nothingChanged : null);
  useFailureToast(form.failure, {
    track: "council event: save failed",
    retry: () => {
      if (!unmet && !form.pending) form.submit();
    },
  });
  const chapters = groupCouncilChapters(
    useCouncilChapters().data ?? [],
  ).members.filter((row) => row.link.status === "accepted");
  const options: PickerOption<string>[] = [
    {
      value: COUNCIL_CHAPTERS_ALL,
      label: councilChaptersPicked(null, chapters.length || null),
    },
    { value: COUNCIL_CHAPTERS_NONE, label: WORDS.councilOnly },
    ...chapters.map((row) => ({
      value: row.chapter.id,
      label: row.chapter.name,
      lead: <ChapterMark {...markOf(row.chapter)} size="wide" />,
      group: WORDS.chapters,
    })),
  ];
  const councilOnly = draft.chapterIds?.length === 0;

  return (
    <Screen
      bar={{
        onCancel: () => guard.attempt(form.close),
        main: {
          track: editing ? "Save council event" : "Create council event",
          label: editing ? WORDS.save : WORDS.create,
          unmet,
          pending: form.pending,
          onPress: form.submit,
        },
      }}
      header={<Header title={editing ? WORDS.editTitle : WORDS.newTitle} />}
    >
      <View style={styles.form}>
        <View style={styles.inset}>
          {form.restored ? <DraftRestored onDiscard={form.discard} /> : null}
          <FormTitle
            display
            autoFocus={!draft.name.trim()}
            value={draft.name}
            onChange={(name) => set({ name })}
            label={WORDS.name}
            maxLength={COUNCIL_EVENT_NAME_MAX}
          />
        </View>
        <Group>
          <WhenRow
            title={EVENT_FORM_LABELS.starts}
            day={draft.date || null}
            onDay={(date) => set((held) => withEventFormDate(held, date))}
            time={draft.startTime || null}
            onTime={(time) => set((held) => withEventFormStart(held, time))}
          />
          <WhenRow
            title={EVENT_FORM_LABELS.ends}
            time={draft.endTime || null}
            timeAnchor={draft.startTime || undefined}
            onTime={(time) => set((held) => withEventFormEnd(held, time))}
          />
          <TypeRow
            title={EVENT_FORM_LABELS.where}
            placeholder={EVENT_FORM_LABELS.wherePlaceholder}
            value={draft.location}
            maxLength={COUNCIL_EVENT_LOCATION_MAX}
            onChange={(location) => set({ location })}
          />
        </Group>
        <ProblemLine problem={form.problem} />
        <Group>
          <Row
            size="base"
            title={WORDS.chapters}
            trailing={
              <MultiPicker
                size="small"
                label={WORDS.chapters}
                shown={councilChaptersPicked(
                  draft.chapterIds,
                  chapters.length || null,
                )}
                picked={(value) =>
                  isCouncilChapterPicked(draft.chapterIds, value)
                }
                onToggle={(value) =>
                  set((held) => ({
                    ...held,
                    chapterIds: councilChaptersPressed(held.chapterIds, value),
                  }))
                }
                options={options}
              />
            }
          />
          {councilOnly ? null : (
            <View style={styles.need}>
              <Text style={styles.needLabel}>{WORDS.eachSends}</Text>
              <Choice
                label={WORDS.eachSends}
                options={COUNCIL_EVENT_NEED_OPTIONS}
                value={draft.needKind}
                onChange={(needKind) => set({ needKind })}
              />
              {draft.needKind === "number" ? (
                <NumberField
                  label={WORDS.number}
                  unit={WORDS.people}
                  value={draft.number}
                  max={COUNCIL_NEED_MAX.number}
                  onChange={(number) => set({ number })}
                />
              ) : draft.needKind === "percent" ? (
                <NumberField
                  label={WORDS.percent}
                  unit={WORDS.ofMembers}
                  value={draft.percent}
                  max={COUNCIL_NEED_MAX.percent}
                  onChange={(percent) => set({ percent })}
                />
              ) : draft.needKind === "roles" ? (
                <Roles
                  roles={draft.roles}
                  onChange={(roles) => set({ roles })}
                />
              ) : null}
            </View>
          )}
        </Group>
        <Group>
          <TypeRow
            long
            title={EVENT_FORM_LABELS.details}
            placeholder={EVENT_FORM_LABELS.detailsPlaceholder}
            value={draft.description}
            maxLength={COUNCIL_EVENT_DESCRIPTION_MAX}
            onChange={(description) => set({ description })}
          />
        </Group>
      </View>
      {guard.dialog}
    </Screen>
  );
}

/** The roles each chapter sends: the usual ones to pick, or one typed. */
function Roles({
  roles,
  onChange,
}: {
  roles: string[];
  onChange: (roles: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  return (
    <View style={styles.roles}>
      {roles.map((role) => (
        <Chip
          key={role}
          label={role}
          removeLabel={WORDS.removeRole(role)}
          onRemove={() => onChange(roles.filter((each) => each !== role))}
        />
      ))}
      {roles.length < COUNCIL_EVENT_ROLES_MAX ? (
        <Button
          size="small"
          symbol="plus"
          track="Add council event role"
          label={WORDS.addRole}
          onPress={() => setOpen(true)}
        />
      ) : null}
      <Sheet open={open} onClose={close} title={WORDS.roles} height="tall">
        <View style={styles.finder}>
          <SheetSearch
            value={query}
            onChange={(next) => setQuery(next.slice(0, COUNCIL_EVENT_ROLE_MAX))}
            placeholder={WORDS.findRole}
          />
          <Group look="bare">
            {councilRoleOffers(roles, query).map((role) => (
              <Row
                key={role}
                size="base"
                title={role}
                track="council event: role"
                onOpen={() => {
                  onChange([...roles, role]);
                  close();
                }}
              />
            ))}
          </Group>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset, gap: space[2] },
  need: {
    gap: space[3],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  needLabel: { ...text("body"), color: color.text },
  roles: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  finder: { gap: space[2] },
});
