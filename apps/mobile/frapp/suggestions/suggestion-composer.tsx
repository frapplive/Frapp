import { StyleSheet } from "react-native";
import { useSuggestionComment } from "@repo/hooks/use-suggestions";
import {
  SUGGESTION_COMMENT_MAX,
  SUGGESTION_WORDS as WORDS,
} from "@repo/validation";
import { ScreenBottomEdge } from "@/lib/keyboard";
import { size, space } from "@repo/theme/phone";
import { SendButton } from "../ui/send-button";
import { tellAs } from "../ui/toast";
import { WriteBox } from "../ui/write-box";
import { FrappFace } from "./parts";

const TELL = tellAs("suggestions: comment");

/**
 * The box at the foot of a suggestion: a comment every chapter reads, or
 * for Frapp's team, Frapp's own answer, edged in gold under its mark.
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
    <ScreenBottomEdge gap={space[3]} style={styles.foot}>
      <WriteBox
        layout="row"
        asFrapp={asFrapp}
        value={comment.text}
        onChange={comment.setText}
        placeholder={placeholder}
        label={placeholder}
        maxLength={SUGGESTION_COMMENT_MAX}
        mark={asFrapp ? <FrappFace size="base" /> : undefined}
        send={
          <SendButton
            label={WORDS.send}
            track={asFrapp ? "Send answer" : "Send comment"}
            glyph="send"
            ready={ready}
            why={comment.reason}
            inert={!ready}
            onPress={comment.send}
          />
        }
      />
    </ScreenBottomEdge>
  );
}

const styles = StyleSheet.create({
  foot: { paddingHorizontal: size.screenInset, paddingTop: space[2] },
});
