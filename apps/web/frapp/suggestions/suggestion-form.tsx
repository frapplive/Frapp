"use client";

import { useLayoutEffect } from "react";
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
import { TextArea } from "../ui/field";
import { FORM_TITLE_CLASS, FormPane, useFocusFirst } from "../ui/form-pane";
import { growField } from "../ui/grow-field";
import { Group } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { S } from "../ui/symbol";
import { useUnsavedGuard } from "../ui/unsaved-guard";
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
  const title = useFocusFirst<HTMLTextAreaElement>();
  useLayoutEffect(() => growField(title.current), [title, form.draft.title]);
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
        <textarea
          ref={title}
          data-grows
          rows={1}
          value={form.draft.title}
          maxLength={SUGGESTION_TITLE_MAX}
          placeholder={WORDS.titlePlaceholder}
          aria-label={WORDS.titleLabel}
          onChange={(event) =>
            form.set({ title: event.target.value.replace(/\n/g, " ") })
          }
          onKeyDown={(event) => {
            // One line, however many it wraps to.
            if (event.key === "Enter") event.preventDefault();
          }}
          className={`${FORM_TITLE_CLASS} fr:shrink-0 fr:resize-none`}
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
            <S.people
              aria-hidden="true"
              className="fr:size-icon-small fr:shrink-0"
            />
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
