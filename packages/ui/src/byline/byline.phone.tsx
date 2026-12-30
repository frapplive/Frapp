import { StyleSheet, Text, View } from "react-native";
import { ChapterTag } from "../chapter-tag/chapter-tag.phone";
import { NameFlair } from "../flair/flair.phone";
import { phoneLook } from "../look/phone";
import { MessageMarks } from "../message-words/message-words.phone";
import { bylineLook } from "./byline.look";
import type { BylineProps, SenderNameProps } from "./byline.model";

const ui = phoneLook(bylineLook);

type Opens = {
  onOpen?: () => void;
  /** Holding the name still does what holding the message does. */
  onHold?: () => void;
};

function Name({
  name,
  tint,
  onOpen,
  onHold,
  place,
}: Omit<SenderNameProps, "flair" | "tag"> & Opens & { place?: "lead" }) {
  const said = ui("name", { place });
  return (
    <Text
      {...said}
      numberOfLines={place ? undefined : 1}
      onPress={onOpen}
      onLongPress={onOpen ? onHold : undefined}
      style={[said.style, tint ? { color: tint } : null]}
    >
      {name}
    </Text>
  );
}

/** The time and the sender's name, where they lead the words themselves. */
export function LeadName({
  time,
  tag,
  flair,
  ...who
}: SenderNameProps & Opens & { time: string }) {
  return (
    <Text>
      <Text {...ui("time")}>{time} </Text>
      <Name {...who} place="lead" />
      {tag ? (
        <>
          {" "}
          <ChapterTag {...tag} inline />
        </>
      ) : null}
      {flair ? (
        <>
          {" "}
          <NameFlair {...flair} inline />
        </>
      ) : null}{" "}
    </Text>
  );
}

/** When it was sent. */
export const SentTime = ({ time }: { time: string }) => (
  <Text {...ui("time")}>{time}</Text>
);

/** Who sent it and when, over a message. The viewer's own is the time alone. */
export function Byline({
  own = false,
  time,
  tag,
  flair,
  flag,
  hidden = false,
  ...who
}: BylineProps &
  Opens & {
    /** A screen reader has heard it already. */
    hidden?: boolean;
  }) {
  const row = ui("row", { side: own ? "own" : undefined });
  return (
    <View
      {...row}
      collapsable={false}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={[row.style, styles.row]}
    >
      {own ? null : <Name {...who} />}
      {tag && !own ? <ChapterTag {...tag} /> : null}
      {flair && !own ? <NameFlair {...flair} /> : null}
      <SentTime time={time} />
      {flag ? <MessageMarks marks={[flag]} under /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // What doesn't fit beside a long name wraps under it; the name isn't cut.
  row: { alignItems: "baseline" },
});
