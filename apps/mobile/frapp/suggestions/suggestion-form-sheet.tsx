import { StyleSheet, Text, View } from "react-native";
import {
  useSuggestionChapterName,
  useSuggestionForm,
} from "@repo/hooks/use-suggestions";
import {
  SUGGESTION_DETAILS_MAX,
  SUGGESTION_TITLE_MAX,
  SUGGESTION_WORDS as WORDS,
  type Suggestion,
  type SuggestionCard,
} from "@repo/validation";
import { FormTitle } from "../calendar/form-rows";
import { color, space, text } from "@repo/theme/phone";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { TextArea } from "@repo/ui/phone/field";
import { Group } from "@repo/ui/phone/group";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { DraftRestored } from "@repo/ui/phone/unsaved-guard";
import { SuggestionMatchRow } from "./suggestion-row";

/**
 * New suggestion, and Edit on your own, as a sheet (web's
 * `SuggestionFormPane`): while a new one is typed, the ones already asking
 * for it show under its title, to upvote instead; the last line says who
 * will see your name. Mounted while it is open.
 */
export function SuggestionFormSheet({
  editing,
  onClose,
  onSaved,
  onOpen,
  onUpvote,
}: {
  editing: Pick<Suggestion, "id" | "title" | "details"> | null;
  onClose: () => void;
  onSaved: (id: string) => void;
  onOpen: (id: string) => void;
  onUpvote: (card: SuggestionCard) => void;
}) {
  const chapter = useSuggestionChapterName();
  const form = useSuggestionForm({ editing, onSaved });
  useFailureToast(form.failure, {
    track: editing ? "suggestions: not saved" : "suggestions: not posted",
    retry: form.submit,
  });
  return (
    <Sheet
      open
      onClose={() => {
        form.discard();
        onClose();
      }}
      title={editing ? WORDS.edit : WORDS.add}
      track={editing ? "Edit suggestion" : "New suggestion"}
      changed={form.changed}
      busy={form.pending}
      commit={{
        label: editing ? WORDS.save : WORDS.post,
        track: editing ? "Save suggestion" : "Post suggestion",
        unmet: form.unmet,
        pending: form.pending,
        onPress: form.submit,
      }}
    >
      <View style={styles.body}>
        {form.restored ? <DraftRestored onDiscard={form.discard} /> : null}
        <FormTitle
          autoFocus={!editing}
          multiline
          value={form.draft.title}
          label={WORDS.titleLabel}
          placeholder={WORDS.titlePlaceholder}
          maxLength={SUGGESTION_TITLE_MAX}
          // One line, however many it wraps to.
          onChange={(title) => form.set({ title: title.replace(/\n/g, " ") })}
        />
        {form.matches.length > 0 ? (
          <View>
            <SectionHeader title={WORDS.matches} />
            <Group>
              {form.matches.map((card) => (
                <SuggestionMatchRow
                  key={card.id}
                  card={card}
                  onOpen={() => onOpen(card.id)}
                  onUpvote={onUpvote}
                />
              ))}
            </Group>
          </View>
        ) : null}
        <TextArea
          value={form.draft.details}
          placeholder={WORDS.detailsPlaceholder}
          accessibilityLabel={WORDS.detailsLabel}
          maxLength={SUGGESTION_DETAILS_MAX}
          onChangeText={(details) => form.set({ details })}
        />
        <View style={styles.note}>
          <Symbol name="people" size="small" tint={color.textMuted} />
          <Text style={styles.noteWords}>
            {`${WORDS.readBy}\n${WORDS.nameSeenBy(chapter)}`}
          </Text>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3], paddingBottom: space[2] },
  note: { flexDirection: "row", gap: space[2.5] },
  noteWords: { flex: 1, ...text("small"), color: color.textMuted },
});
