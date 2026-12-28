"use client";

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
import { TextArea } from "@repo/ui/web/field";
import { FormPane, useFocusFirst } from "../ui/form-pane";
import { FormTitle } from "@repo/ui/web/form-title";
import { Group } from "@repo/ui/web/group";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Symbol } from "@repo/ui/web/symbol";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { SuggestionMatchRow } from "./suggestion-row";

/**
 * New suggestion, and Edit on your own. While a new one is typed, the ones
 * already asking for it show under its title, to upvote instead; the last
 * line says who will see your name.
 */
export function SuggestionFormPane({
  editing,
  back,
  onClose,
  onSaved,
  onOpen,
  onUpvote,
}: {
  editing: Pick<Suggestion, "id" | "title" | "details"> | null;
  back?: { to: string; onBack: () => void };
  onClose: () => void;
  onSaved: (id: string) => void;
  onOpen: (id: string) => void;
  onUpvote: (card: SuggestionCard) => void;
}) {
  const chapter = useSuggestionChapterName();
  const form = useSuggestionForm({ editing, onSaved });
  const guard = useUnsavedGuard({ changed: form.changed });
  const title = useFocusFirst();
  return (
    <FormPane
      heading={editing ? WORDS.edit : WORDS.add}
      actionLabel={editing ? WORDS.save : WORDS.post}
      track={editing ? "Save suggestion" : "Post suggestion"}
      unmet={form.unmet}
      pending={form.pending}
      onAction={form.submit}
      onClose={() => {
        form.discard();
        onClose();
      }}
      back={back}
      restored={form.restored}
      onDiscard={form.discard}
      failure={form.failure}
      guard={guard}
      title={
        <FormTitle
          ref={title}
          value={form.draft.title}
          maxLength={SUGGESTION_TITLE_MAX}
          placeholder={WORDS.titlePlaceholder}
          label={WORDS.titleLabel}
          onChange={(next) => form.set({ title: next })}
        />
      }
      after={
        <>
          {form.matches.length > 0 ? (
            <section className="fr:flex fr:flex-col fr:gap-2">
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
            </section>
          ) : null}
          <TextArea
            rows={5}
            value={form.draft.details}
            maxLength={SUGGESTION_DETAILS_MAX}
            placeholder={WORDS.detailsPlaceholder}
            aria-label={WORDS.detailsLabel}
            onChange={(event) => form.set({ details: event.target.value })}
          />
          <p className="fr:m-0 fr:flex fr:gap-2.5 fr:text-small fr:text-text-muted">
            <Symbol name="people" size="small" />
            <span>
              {WORDS.readBy}
              <br />
              {WORDS.nameSeenBy(chapter)}
            </span>
          </p>
        </>
      }
    />
  );
}
