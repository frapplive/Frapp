import { size, space } from "@repo/theme/phone";
import type { ReactNode, Ref } from "react";
import { Pressable, type PressableProps, StyleSheet, View } from "react-native";
import { chapterLook } from "../look/phone";
import type { ReplyQuoteProps } from "../reply-quote/reply-quote.model";
import { ReplyLine } from "../reply-quote/reply-quote.phone";
import { messageFrameLook } from "./message-frame.look";
import {
  framePicks,
  type MessageFrameProps,
  type MessageLeadProps,
  replyAnchor,
} from "./message-frame.model";

const useLook = chapterLook(messageFrameLook);

/** One row of a conversation: a message, or a line that is no one's. */
export function MessageFrame({
  density,
  startsRun,
  quiet,
  pinged,
  lit,
  held,
  boxRef,
  children,
  ...row
}: Omit<MessageFrameProps, "still"> &
  Omit<PressableProps, "style" | "children"> & {
    /** Its box, which its menu opens over. */
    boxRef?: Ref<View>;
    children: ReactNode;
  }) {
  const picks = framePicks(
    { density, startsRun, quiet, pinged, lit, held },
    "touch",
  );
  return (
    <Pressable ref={boxRef} {...useLook()("row", picks)} {...row}>
      {children}
    </Pressable>
  );
}

/** A run's first row while it loads: at its own measures, and nothing answers. */
export function MessageShape({
  density,
  children,
}: Pick<MessageFrameProps, "density"> & { children: ReactNode }) {
  const picks = framePicks({ density, startsRun: true }, "touch");
  return <View {...useLook()("row", picks)}>{children}</View>;
}

/**
 * What leads it: the sender's face, or the room for one. Compact has none:
 * its time is on the words' first line.
 */
export function MessageLead({
  density,
  quiet,
  children,
}: MessageLeadProps & { children?: ReactNode }) {
  const ui = useLook();
  if (density === "compact") return null;
  const space = quiet ? "quiet" : undefined;
  return (
    <View {...ui("lead", { density, space, edge: "touch" })}>{children}</View>
  );
}

/**
 * A message with the quote it answers over the whole row, so the quote's line
 * can rise from the face into it. `children` are its lead and its words.
 */
export function QuotedMessage({
  density,
  quote,
  onOpen,
  onLongPress,
  children,
}: Pick<MessageFrameProps, "density"> &
  ReplyQuoteProps<string | number> & {
    /** The row's press and hold, since a pressable quote takes the touch. */
    onLongPress?: () => void;
    children: ReactNode;
  }) {
  const ui = useLook();
  const { from, to } = replyAnchor(density, {
    face: size.face,
    gap: space[2.5],
    words: 0,
  });
  return (
    <View style={styles.quoted}>
      <ReplyLine
        quote={quote}
        from={from}
        to={to}
        onOpen={onOpen}
        onLongPress={onLongPress}
      />
      <View {...ui("line", { edge: "touch" })}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({ quoted: { flex: 1, minWidth: 0 } });
