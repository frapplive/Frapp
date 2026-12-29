import { type ReactNode, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useGuardedBySwipe } from "@repo/ui/phone/swipe-claim";
import { CONTROL_WORDS, moreLabel } from "@repo/validation";
import { type as typeRole } from "@repo/theme/tokens";
import type { PictureName } from "@repo/theme/pictures";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { Picture } from "@repo/ui/phone/drawing";
import { emojiText } from "@repo/ui/phone/emoji";
import { useHeaderMarks } from "@repo/ui/phone/header-marks";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Symbol } from "@repo/ui/phone/symbol";
import { SMALL_SYMBOL_REACH, touchReach } from "@repo/ui/phone/touch";
import { useBackRoom, useTopName } from "@repo/ui/phone/way-back";

type HeaderProps = {
  /** The page's name: a place's, or a record's own (an event, a task). */
  title?: string;
  /**
   * The most lines the name is drawn on, where the top stays put over what
   * scrolls (an open file) and a long name would leave little room for it.
   */
  titleLines?: number;
  /**
   * What the page is, which names its menu in the title's place: "this
   * event" reads "More for this event".
   */
  thing?: string;
  /**
   * The name is a door: a press opens what it names, and a chevron after it
   * says so: to the right for a page of its own, as Messages atop Chat, or
   * down for a pick over this one, as the chapter's name for someone in
   * several. `titleLabel` is what a screen reader hears in the door's place.
   */
  onTitle?: () => void;
  titleOpens?: "page" | "pick";
  titleLabel?: string;
  /** Before the name: the face of the person the page is about. */
  lead?: ReactNode;
  /**
   * The place's own picture at the end of its name: a mailbox for Messages.
   * A place has one, and a record or a form doesn't.
   */
  picture?: PictureName;
  /** One quiet line under the name: what a file is and where it lives. */
  line?: string;
  /** The view the person is in, the name's own second line (`ViewWord`). */
  view?: ReactNode;
  /**
   * A symbol of its own beside the menu, about the whole page: Resources'
   * Google Drive status. It is on no glass and no fill.
   */
  aside?: ReactNode;
  /**
   * The page's menu: the same entries a long press on the thing opens. A menu
   * of one is that one's own button, never a ··· of one (`loneMenuRow`).
   */
  more?: readonly MenuEntry[];
};

/**
 * The top of a phone screen (#9141): its name, large, on the ground, and
 * under it the view the person is in. It is the first thing in the content,
 * so it goes away under the clock as the page is read (`Screen`). Nothing
 * stands on glass here: the way back is a chevron before the name
 * (`WayBackPlace`), and the page's main button and its search are in the bar
 * at the bottom, where a thumb is (`Screen`'s `bar`, #9140).
 */
export function Header({
  title,
  titleLines,
  thing,
  onTitle,
  titleOpens = "page",
  titleLabel,
  lead,
  picture,
  line,
  view,
  aside,
  more,
}: HeaderProps) {
  // The app's one status mark, with the page's buttons while the top is in
  // sight; the shell floats it once this has scrolled away.
  const marks = useHeaderMarks();
  const backRoom = useBackRoom();
  useTopName(title);
  const name = thing ?? title;
  const hasMenu = more !== undefined && more.length > 0;
  const trails = aside || marks || hasMenu;
  // With Back before the name, what is under it starts at the page's edge.
  const lineOwn = Boolean(line) && backRoom > 0 && !lead;
  const pictured = usePictured() && picture !== undefined;
  // Under a word the name is at the top, where it is on a page with no
  // picture. It stays there when the word goes (a search looks everywhere),
  // so neither the name nor the "..." moves under a finger.
  const [worded, setWorded] = useState(Boolean(view));
  if (view && !worded) setWorded(true);
  // A page with no title and nothing to press has no row to leave empty.
  if (!title && !trails && !view && !backRoom) return null;
  return (
    <View
      style={[
        styles.top,
        pictured && styles.topPictured,
        // Back is on the name's first line, at the top.
        pictured && !worded && backRoom === 0 && styles.topNameOnly,
      ]}
    >
      {/* A status mark takes the picture's place while there is one. The
          room stays, so nothing moves as the mark comes and goes. */}
      {pictured && !marks ? (
        <View
          pointerEvents="none"
          style={[styles.picture, hasMenu && styles.pictureBeside]}
        >
          <Picture name={picture} style={styles.drawn} />
        </View>
      ) : null}
      {title || trails || backRoom ? (
        <View style={[styles.row, backRoom > 0 && { paddingLeft: backRoom }]}>
          {lead}
          <View style={styles.names}>
            {title ? (
              <Name
                title={title}
                lines={titleLines}
                label={titleLabel}
                opens={titleOpens}
                onPress={onTitle}
              />
            ) : null}
            {line && !lineOwn ? <Text style={styles.line}>{line}</Text> : null}
          </View>
          {/* Only the menu is over a picture's corner: a symbol of the
              page's own stands before it. */}
          {pictured && aside ? (
            <View style={hasMenu && styles.beforePicture}>{aside}</View>
          ) : null}
          {trails ? (
            <View style={[styles.actions, pictured && styles.actionsOver]}>
              {/* The mark leads, so the buttons a member reaches for never
                  move when it comes or goes; only the name gives up room. */}
              {marks}
              {pictured ? null : aside}
              {more ? (
                <HeaderMenu
                  label={name ? moreLabel(name) : CONTROL_WORDS.more}
                  entries={more}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {lineOwn ? <Text style={styles.line}>{line}</Text> : null}
      {view}
    </View>
  );
}

/**
 * A form's name, for a screen reader alone: what is drawn first is the paper
 * the form fills in, and its main button says the rest. The app's mark
 * stands in the gap over that paper, taking no room, so what is being written
 * never moves as it comes and goes.
 */
export function SpokenTitle({ title }: { title: string }) {
  const marks = useHeaderMarks();
  return (
    <>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={title}
        style={styles.spoken}
      />
      {marks ? <View style={styles.marks}>{marks}</View> : null}
    </>
  );
}

/**
 * Whether there is room for a picture beside a name. On the narrowest phones,
 * and with words set very large, the name has the whole line.
 */
function usePictured(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return width >= PICTURED_FROM && fontScale <= PICTURED_WORDS;
}
const PICTURED_FROM = 360;
const PICTURED_WORDS = 1.2;

/** The role every page's name is set in, and an emoji in it. */
const NAME = "pageName";

function Name({
  title,
  lines,
  label,
  opens,
  onPress,
}: {
  title: string;
  lines?: number;
  label?: string;
  opens: "page" | "pick";
  onPress?: () => void;
}) {
  // Inside a screen-wide swipe (the Chat tab's), a slide that starts on the
  // name is the swipe's, never a tap (`packages/ui/src/swipe-claim`).
  const press = useGuardedBySwipe(onPress) ?? undefined;
  const words = (
    <Text
      accessibilityRole="header"
      accessibilityLabel={title}
      numberOfLines={lines}
      style={styles.name}
    >
      {emojiText(title, NAME)}
    </Text>
  );
  if (!onPress) return words;
  return (
    // The whole name is the door to a finger. To a screen reader it is two
    // things, so the screen keeps its heading: the name, still a heading,
    // then the door as a button named for where it leads.
    <Pressable
      accessible={false}
      onPress={press}
      hitSlop={NAME_REACH}
      style={({ pressed }) => [styles.door, pressed && styles.pressed]}
    >
      {words}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? title}
        onPress={press}
        hitSlop={SMALL_SYMBOL_REACH}
      >
        <Symbol
          name={opens === "page" ? "open" : "expand"}
          size="small"
          tint={color.textMuted}
        />
      </Pressable>
    </Pressable>
  );
}

/** The name is a line tall, and a touch on it answers across 44. */
const NAME_REACH = touchReach(typeRole[NAME].lineHeight);

/** From the row's top to the first line's, so one line sits by the buttons. */
const NAME_TOP = space[1];

const styles = StyleSheet.create({
  // The name starts at the screen's one edge (#6706).
  top: { paddingHorizontal: size.screenInset, paddingTop: space[1] },
  topPictured: {
    minHeight: size.pagePicture + space[2],
    paddingRight: size.screenInset + size.pagePicture,
  },
  topNameOnly: { justifyContent: "center" },
  picture: {
    position: "absolute",
    top: space[1],
    right: size.screenInset,
    width: size.pagePicture,
    height: size.pagePicture,
    transform: [{ rotate: "3deg" }],
  },
  // Clear of the page's menu, which is over its corner.
  pictureBeside: { right: size.screenInset + space[5], top: space[2] },
  drawn: { width: "100%", height: "100%" },
  // By the first line, so a name of two lines never moves the buttons.
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2.5],
    minHeight: size.touch,
  },
  names: { flex: 1, paddingTop: NAME_TOP },
  name: { ...text(NAME), color: color.text, flexShrink: 1 },
  // As wide as its words, so the press lands on the name and its chevron,
  // not on the empty row beside them.
  door: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: space[1.5],
  },
  pressed: { opacity: opacity.pressed },
  spoken: {
    position: "absolute",
    left: 0,
    right: 0,
    height: space[1],
  },
  // The symbol, not the touch area around it, ends just over the paper.
  marks: {
    position: "absolute",
    right: size.screenInset - space[2.5],
    marginTop: -space[5],
    zIndex: 1,
  },
  line: { ...text("label"), color: color.textMuted, marginTop: space[0.5] },
  // A bare symbol's own edge is the screen's, not its touch area's.
  actions: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: -space[2.5],
  },
  beforePicture: { marginRight: space[5] },
  actionsOver: {
    position: "absolute",
    top: 0,
    right: -size.pagePicture,
  },
});
