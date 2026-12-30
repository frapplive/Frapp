import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { chapterTagLook } from "./chapter-tag.look";
import { chapterTagDrawn, type ChapterTagProps } from "./chapter-tag.model";

export { chapterTagDrawn, type ChapterTagProps };

const ui = phoneLook(chapterTagLook);
/** Room beside words in a run, which takes no padding and never breaks here. */
const ROOM = "\u00a0";

/**
 * The chapter someone speaks for, and what they do there. `inline` when it
 * stands in a line of words, whose runs take a fill but no corners.
 */
export function ChapterTag({
  inline = false,
  ...props
}: ChapterTagProps & { inline?: boolean }) {
  const { letters, stub, near, picks, spoken } = chapterTagDrawn(props);
  const lit = { backgroundColor: stub };
  const dark = { backgroundColor: near };
  const written = ui("letters", picks);
  const does = ui("role");
  if (inline) {
    return (
      <>
        <Text {...written} style={[written.style, lit]}>
          {`${ROOM}${letters}${ROOM}`}
        </Text>
        {props.role ? (
          <Text {...does} style={[does.style, dark]}>
            {`${ROOM}${props.role}${ROOM}`}
          </Text>
        ) : null}
      </>
    );
  }
  const frame = ui("frame");
  const end = ui("stub");
  return (
    <View
      {...frame}
      accessible
      accessibilityLabel={spoken}
      style={[frame.style, dark]}
    >
      <View {...end} style={[end.style, lit]}>
        <Text {...written} numberOfLines={1}>
          {letters}
        </Text>
      </View>
      {props.role ? (
        <View {...ui("rest")}>
          <Text {...does} numberOfLines={1}>
            {props.role}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
