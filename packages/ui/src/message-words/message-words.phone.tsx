import { font, italicFont, monoFont, text } from "@repo/theme/phone";
import type { TypeRoleName } from "@repo/theme/tokens";
import {
  createContext,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import { Emoji } from "../emoji/emoji.phone";
import { chapterLook } from "../look/phone";
import { messageWordsLook } from "./message-words.look";
import {
  TITLE_PARTS,
  type MessageMarksProps,
  type MessageWordsProps,
  type TitleLevel,
  wordsPicks,
} from "./message-words.model";
import { OnOwnBubble, useWordsOn } from "./words-on";

export { OnBackground } from "./words-on";

const useLook = chapterLook(messageWordsLook);

/** A message's words: one `Text`, so a screen reader hears them as one. */
export function MessageWords({
  lead,
  children,
  ...props
}: MessageWordsProps & {
  /** Before the words, on their first line. */
  lead?: ReactNode;
  children: ReactNode;
}): ReactElement {
  const ui = useLook();
  return (
    <OnOwnBubble value={props.own ?? false}>
      <Text {...ui("words", wordsPicks(props))}>
        {lead}
        {children}
      </Text>
    </OnOwnBubble>
  );
}

/**
 * Whether the run being drawn is bold or italic. A `Text` in another takes its
 * family, and each face carries its own weight and slant, so italic inside
 * bold has to name the bold italic itself.
 */
const Emphasis = createContext({ bold: false, italic: false });
const facing = ({ bold, italic }: { bold: boolean; italic: boolean }) => {
  if (italic) return bold ? italicFont.bold : italicFont.regular;
  return bold ? font.bold : font.regular;
};

/** Bold or italic words. */
export function MessageEmphasis({
  bold = false,
  italic = false,
  children,
}: {
  bold?: boolean;
  italic?: boolean;
  children?: ReactNode;
}) {
  const around = useContext(Emphasis);
  const now = useMemo(
    () => ({ bold: around.bold || bold, italic: around.italic || italic }),
    [around, bold, italic],
  );
  return (
    <Emphasis value={now}>
      <Text style={{ fontFamily: facing(now) }}>{children}</Text>
    </Emphasis>
  );
}

/** The role an emoji in the words is sized by. */
const Role = createContext<TypeRoleName>("body");
const TITLE_ROLES = { 1: "heading", 2: "title", 3: "body" } as const;

/** An emoji, as tall as the words it stands in. */
export function MessageEmoji({ emoji }: { emoji: string }) {
  return <Emoji emoji={emoji} role={useContext(Role)} />;
}

/** A title someone typed, on a line of its own. */
export function MessageTitle({
  level,
  children,
}: {
  level: TitleLevel;
  children?: ReactNode;
}) {
  const ui = useLook()(TITLE_PARTS[level]);
  const { italic } = useContext(Emphasis);
  const now = useMemo(() => ({ bold: true, italic }), [italic]);
  return (
    <Role value={TITLE_ROLES[level]}>
      <Emphasis value={now}>
        <Text
          {...ui}
          style={[ui.style, italic ? { fontFamily: italicFont.bold } : null]}
        >
          {children}
        </Text>
      </Emphasis>
    </Role>
  );
}

/** Code, on a fill of its own. A run in words takes no corners or room. */
export function MessageCode({ children }: { children?: ReactNode }) {
  const ui = useLook()("code", useWordsOn());
  return (
    <Text {...ui} style={[ui.style, styles.code]}>
      {children}
    </Text>
  );
}

/** A link in the words. */
export function MessageLink({
  onOpen,
  onHold,
  children,
}: {
  onOpen: () => void;
  /** The press and hold of the message it stands in, which its touch covers. */
  onHold?: () => void;
  children?: ReactNode;
}) {
  return (
    <Text
      {...useLook()("link", useWordsOn())}
      accessibilityRole="link"
      onPress={onOpen}
      onLongPress={onHold}
    >
      {children}
    </Text>
  );
}

/**
 * Someone the message named, in the chapter's color or their role's. A tap
 * goes to them where they can be opened.
 */
export function MessageMention({
  tint,
  onOpen,
  onHold,
  children,
}: {
  tint?: string | null;
  onOpen?: (() => void) | null;
  onHold?: () => void;
  children?: ReactNode;
}) {
  const ui = useLook()("mention", useWordsOn());
  const around = useContext(Emphasis);
  // Never lighter than the bold it stands in.
  const heavier =
    around.bold || around.italic ? facing({ ...around, bold: true }) : null;
  return (
    <Text
      {...ui}
      accessibilityRole={onOpen ? "link" : undefined}
      onPress={onOpen ?? undefined}
      onLongPress={onOpen ? onHold : undefined}
      style={[
        ui.style,
        heavier ? { fontFamily: heavier } : null,
        tint ? { color: tint } : null,
      ]}
    >
      {children}
    </Text>
  );
}

/** What marks a message, after its last word or on a line of its own. */
export function MessageMarks({
  marks,
  under = false,
  own = false,
  hidden = false,
}: MessageMarksProps & {
  /** A screen reader has heard them already. */
  hidden?: boolean;
}) {
  const ui = useLook();
  const { on } = useWordsOn();
  if (marks.length === 0) return null;
  const said = marks.map(({ says, important }) => (
    <Text
      key={says}
      {...ui("mark", { on, ink: important ? "important" : undefined })}
    >
      {under ? says : ` ${says}`}
    </Text>
  ));
  return under ? (
    <View
      {...ui("marks", { side: own ? "own" : undefined })}
      collapsable={false}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
    >
      {said}
    </View>
  ) : (
    said
  );
}

const styles = StyleSheet.create({
  code: { fontFamily: monoFont, fontSize: text("meta").fontSize },
});
