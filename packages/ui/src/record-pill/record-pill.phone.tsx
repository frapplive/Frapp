import { Text } from "react-native";
import { phoneLook } from "../look/phone";
import { useWordsOn } from "../message-words/words-on";
import { recordPillLook } from "./record-pill.look";
import { factSaid, titleSaid, type RecordPillProps } from "./record-pill.model";

const ui = phoneLook(recordPillLook);

/**
 * A linked record in a message's words. A tap goes to it. It is a run in the
 * words' one `Text`, which takes a fill but no room, corners or symbol.
 */
export function RecordPill({
  onOpen,
  onHold,
  ...record
}: RecordPillProps & {
  onOpen?: () => void;
  /** The press and hold of the message it stands in, which its touch covers. */
  onHold?: () => void;
}) {
  const { title, facts = [], quiet } = record;
  const { fill } = useWordsOn();
  return (
    <Text
      {...ui("frame", { fill, ink: quiet ? "quiet" : undefined })}
      accessibilityRole={onOpen ? "link" : undefined}
      onPress={onOpen}
      onLongPress={onOpen ? onHold : undefined}
    >
      {titleSaid(title, onOpen !== undefined)}
      {facts.map(({ says, late }) => (
        <Text key={says} {...ui("fact", { ink: late ? "late" : undefined })}>
          {factSaid(says)}
        </Text>
      ))}
    </Text>
  );
}
