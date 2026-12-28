import { useSuggestionComment } from "@repo/hooks/use-suggestions";
import {
  SUGGESTION_COMMENT_MAX,
  SUGGESTION_WORDS as WORDS,
} from "@repo/validation";
import { DropFoot } from "../ui/drop-foot";
import { DropWords } from "../ui/drop-words";
import { SendButton } from "../ui/send-button";
import { tellAs } from "@repo/ui/phone/toast";

const TELL = tellAs("suggestions: comment");

/**
 * The box at the foot of a suggestion: a comment every chapter reads, or
 * for Frapp's team, Frapp's own answer, edged in its gold.
 */
export function SuggestionComposer({
  id,
  asFrapp,
}: {
  id: string;
  asFrapp: boolean;
}) {
  const comment = useSuggestionComment({ id, asFrapp, tell: TELL });
  const ready = comment.reason === null && !comment.pending;
  const placeholder = asFrapp ? WORDS.answer : WORDS.comment;
  return (
    <DropFoot
      asFrapp={asFrapp}
      after={
        ready || comment.pending ? (
          <SendButton
            label={WORDS.send}
            track={asFrapp ? "Send answer" : "Send comment"}
            glyph="send"
            ready={ready}
            why={comment.reason}
            inert={!ready}
            onPress={comment.send}
          />
        ) : null
      }
    >
      <DropWords
        value={comment.text}
        empty={comment.text.length === 0}
        onChangeText={comment.setText}
        placeholder={placeholder}
        maxLength={SUGGESTION_COMMENT_MAX}
      />
    </DropFoot>
  );
}
