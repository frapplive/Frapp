import { Text, View } from "react-native";
import { TickBox } from "../box/box.phone";
import { phoneLook } from "../look/phone";
import { noteLook } from "./note.look";
import { notePicks, type NoteProps } from "./note.model";

const ui = phoneLook(noteLook);

export { noteSize, type NoteSize } from "./note.model";

/** What waits on somebody, as a note. What a press does is the caller's. */
export function Note(props: NoteProps) {
  const { title, line, box, lead, take } = props;
  const {
    size,
    paper,
    state,
    line: late,
    foot,
    titleLines,
    lines,
  } = notePicks(props);
  return (
    <View {...ui("frame", { size, paper, foot })}>
      {box ? (
        <TickBox state={box} size={size === "small" ? size : undefined} />
      ) : lead ? (
        <View {...ui("lead", { size })}>{lead}</View>
      ) : null}
      <View {...ui("words", { size, state, foot })}>
        <Text {...ui("title", { size })} numberOfLines={titleLines}>
          {title}
        </Text>
        {line ? (
          <Text {...ui("line", { size, line: late })} numberOfLines={lines}>
            {line}
          </Text>
        ) : null}
      </View>
      {take ? (
        <View {...ui("take", { foot })}>
          <Text {...ui("takeWord")} numberOfLines={1} adjustsFontSizeToFit>
            {take}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
