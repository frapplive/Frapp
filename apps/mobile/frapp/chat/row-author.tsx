import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatTimeOfDay } from "@repo/formatting";
import { color, size, space, text } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { touchReach } from "@repo/ui/phone/touch";
import { FaceHat, NameFlair } from "./flair";
import { rowStyles } from "./row-styles";
import type { RowParts } from "./use-row-parts";

/**
 * The sender's name, in the colour of the role that marks it. A tap opens
 * their page; holding it still opens the row's menu (#6978).
 */
function AuthorName({
  parts: { message, kit, quiet, author, openAuthor, menu },
  leads = false,
}: {
  parts: RowParts;
  /** Compact's: it leads the words' first line, one step above them. */
  leads?: boolean;
}) {
  const { nameDrawn } = kit;
  const { id: messageId } = message;
  const { name: drawn } = author;
  useEffect(
    () =>
      quiet ? undefined : nameDrawn?.({ on: "message", messageId, drawn }),
    [nameDrawn, quiet, messageId, drawn],
  );
  return (
    <Text
      numberOfLines={leads ? undefined : 1}
      onPress={openAuthor}
      onLongPress={openAuthor ? menu.hold : undefined}
      style={[
        leads ? styles.leadName : styles.name,
        author.roleColor ? { color: author.roleColor } : null,
      ]}
    >
      {author.name}
    </Text>
  );
}

/**
 * Compact's lead: the clock, then the name one step above the words at 700
 * (#6642), before the words' first line. The day stays on the day line above,
 * as web's gutter of clocks keeps it.
 */
export function CompactLead({ parts }: { parts: RowParts }) {
  const { message, kit, flair } = parts;
  return (
    <Text>
      <Text style={rowStyles.small}>
        {formatTimeOfDay(message.created_at)}{" "}
      </Text>
      <AuthorName parts={parts} leads />
      {flair ? (
        <>
          {" "}
          <NameFlair candles={kit.flair.candles} inline />
        </>
      ) : null}{" "}
    </Text>
  );
}

/** The name, its mark and the time, on one line where a run starts. */
export function RowByline({ parts }: { parts: RowParts }) {
  const { inTurn, own, kit, flair, time } = parts;
  return (
    <View
      // Read from `RowSpoken` instead where the row is read in turn.
      accessibilityElementsHidden={inTurn}
      importantForAccessibility={inTurn ? "no-hide-descendants" : "auto"}
      style={[styles.byline, own && styles.bylineOwn]}
    >
      {own ? null : <AuthorName parts={parts} />}
      {flair && !own ? <NameFlair candles={kit.flair.candles} /> : null}
      <Text style={rowStyles.small}>{time}</Text>
    </View>
  );
}

/**
 * The sender's face, in a box of its own so the hat sits on the face
 * wherever the face sits in its gutter (Bubbles puts it at the foot).
 */
export function RowFace({ parts }: { parts: RowParts }) {
  const { author, flair, openAuthor, menu } = parts;
  const face = (
    <>
      <Face name={author.name} src={author.src} tint={author.tint} />
      {flair ? <FaceHat /> : null}
    </>
  );
  return openAuthor ? (
    <Pressable
      testID="row-face"
      // The row reads the name; its actions open the page (`openProfileAction`).
      accessible={false}
      hitSlop={FACE_REACH}
      onPress={openAuthor}
      onLongPress={menu.hold}
    >
      {face}
    </Pressable>
  ) : (
    <View testID="row-face">{face}</View>
  );
}

const FACE_REACH = touchReach(size.face, { width: size.face });

const styles = StyleSheet.create({
  // A long name and a day's time (#8536) wrap the time under the name
  // rather than cut the name short.
  byline: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space[2],
  },
  bylineOwn: { justifyContent: "flex-end" },
  name: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  leadName: { ...text("title", "bold"), color: color.text },
});
