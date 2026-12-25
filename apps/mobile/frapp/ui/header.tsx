import { isValidElement, type ReactNode, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useMainActionTaken } from "@repo/hooks/main-action";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import {
  backLabel,
  closeLabel,
  CONTROL_WORDS,
  moreLabel,
} from "@repo/validation";
import {
  color,
  opacity,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { Beside, type Box, openBeside } from "./beside";
import { Button, IconButton } from "./button";
import { emojiText } from "./emoji";
import { Glass } from "./glass";
import { useHeaderMarks } from "./header-marks";
import { type MenuEntry, MoreMenu } from "./menu";
import { Symbol, type SymbolName } from "./symbol";
import { SMALL_SYMBOL_REACH } from "./touch";

/** One of the two buttons in a floating header's pair (`pair`). */
type HeaderTool = {
  symbol: SymbolName;
  label: string;
  /** The name its presses are recorded under (`IconButton`'s). */
  track: string;
  onPress: () => void;
};

type HeaderProps = {
  /**
   * The screen's title. A record's page (an event, a task) passes none: its
   * title is the first thing in its content, under the header's buttons.
   */
  title?: string;
  /**
   * The title on a line of its own under the buttons, for a page whose
   * buttons leave no room for its name beside them (Recruitment: Paul,
   * 2026-12-24, #8866), as Apple's own apps set a large title. A title that
   * opens something, or carries a face, stays in the row.
   */
  titleBelow?: boolean;
  /**
   * What the page is, which names its buttons in the title's place: a page
   * that draws no title ("this event" reads "More for this event"), or one
   * whose title would misname them (a photo viewer's is whose photo it is,
   * #8280).
   */
  thing?: string;
  /**
   * What sits before the title. `none` on a tab's own screen, which has
   * nothing under it; `back` on a pushed screen; `close` on a form;
   * `cancel`, the worded Cancel, on a form whose commit is the header's
   * `action` (R15Calendar's New event and New task: "Cancel and the main
   * button on top").
   */
  lead?: "none" | "back" | "close" | "cancel";
  /** Where back goes, when the screen knows: "Calendar" reads "Back to Calendar". */
  backTo?: string;
  /** What the lead does. Back by default, so the arrow and the swipe agree. */
  onLead?: () => void;
  /**
   * The title is a door: a press opens what it names, and a chevron after
   * it says so (the chapter's name atop Chat opens the chapter's page,
   * R10Phones). `titleLabel` is what a screen reader hears in the title's
   * place.
   */
  onTitle?: () => void;
  titleLabel?: string;
  /**
   * The chevron after a title that is a door: `expand` (down, the default)
   * as the board draws it after the chapter's name atop Chat (R10Phones);
   * `open` (right) after a conversation's title, which pushes its details
   * and members (#6993, #7038, as Discord marks "# intros >").
   */
  titleCue?: "expand" | "open";
  /**
   * One quiet line under a title that is a door, and what a press on it
   * opens: a channel's next meeting, "Meets tomorrow at 6:30 PM" (#7689).
   * It adds no row of its own to the screen. Under a title with a face
   * (`titleIcon`) it is only words.
   */
  titleLine?: string;
  onTitleLine?: () => void;
  titleLineLabel?: string;
  /**
   * In the title's place, on a screen that is a search: its `SearchField`,
   * beside the way back (R10Phones, "Search"). `thing` still names the
   * screen for its buttons.
   */
  field?: ReactNode;
  /** The page's views: one `ViewSwitch`, on its own line under the title. */
  views?: ReactNode;
  /**
   * A search over the screen's own list, on its own line under the title,
   * as iOS Settings and Outlook's settings keep their name over the field
   * (Settings and Chapter settings, 2026-12-19). A screen that is only a
   * search puts its field in the title's place instead (`field`).
   */
  searchBar?: ReactNode;
  /**
   * The trailing controls, always in this order, the same as web's page
   * header: search, filter, the one action, then More.
   */
  search?: ReactNode;
  filter?: ReactNode;
  /**
   * A status symbol that opens its own words, before the action:
   * Resources' Google Drive symbol (3C11, #7303), as web's header carries it
   * among its pane symbols. The app's own status mark (the connection, a
   * recording, an update) leads the buttons by itself (`useHeaderMarks`).
   */
  status?: ReactNode;
  /**
   * The one worded action: a base (36) main button ("Save", "Done"). An empty
   * screen draws its own instead (`EmptyPlace`).
   */
  action?: ReactNode;
  /** The page's menu: the same entries a long press on the thing opens. */
  more?: readonly MenuEntry[];
  /**
   * The menu is the page's settings: its button is the gear, named
   * `moreLabel` (your Profile's, Paul 2026-12-14), not "...".
   */
  moreIsSettings?: { label: string };
  /**
   * A conversation's header, floating over messages that scroll under it
   * (#7834; redrawn 2026-12-14 after Paul's device test, Paul's pick
   * "one round ··· on the right"): separate pieces of glass, as iOS draws
   * its own bars. The way back is a round glass button on its own, the
   * title is centred in a glass pill with `titleIcon` before it, and `more`
   * is a round glass button. Its screen puts Search first in `more`, so
   * `search`, `filter`, `status` and `action` are not drawn. The screen
   * draws the blur under it (`EdgeBlur`), since the glass is mostly clear.
   * Changed 2026-12-23 (#8548): Frapp Intelligence has two things to press
   * and nothing for a ···, so its header ends in a `pair`.
   */
  floating?: boolean;
  /**
   * In a floating header, in `more`'s place: two buttons in one piece of
   * glass, for a screen with exactly two things to do.
   */
  pair?: readonly [HeaderTool, HeaderTool];
  /**
   * In a floating header, drawn in the title's words' place: a name that is
   * its own mark. `title` still says it to a screen reader.
   */
  titleMark?: ReactNode;
  /**
   * Before the title: in a floating header a channel's mark (`TitleMark`)
   * or a person's face; in any other, the face of the person the page is
   * about (a prospect, R14Phones), whose name is then set in the text face
   * with `titleLine` under it.
   */
  titleIcon?: ReactNode;
  /**
   * In a floating header, in `onTitle`'s place: what a press on the title
   * opens under it, for a thing whose few facts need no screen of their own
   * (an open file's, Paul 2026-12-21). `titleLabel` names it.
   */
  titlePanel?: (close: () => void) => ReactNode;
};

/**
 * A phone screen's header: the way back, the title, the actions. Every
 * pushed screen draws one, so there is always a visible way back beside the
 * swipe.
 *
 * The title is the light display face, large on a tab's own screen and a
 * step down beside a back arrow or a close, as the boards draw them
 * (R10Phones, R9bPhones). Its slots are web's page header's, in web's
 * order, so a page reads the same on both apps.
 */
export function Header({
  title,
  titleBelow = false,
  thing,
  lead = "none",
  backTo,
  onLead,
  onTitle,
  titleLabel,
  titleCue = "expand",
  titleLine,
  onTitleLine,
  titleLineLabel,
  field,
  views,
  searchBar,
  search,
  filter,
  status,
  action: screenAction,
  more,
  moreIsSettings,
  floating = false,
  pair,
  titleMark,
  titleIcon,
  titlePanel,
}: HeaderProps) {
  const router = useRouter();
  // The app's one status mark, drawn with the buttons on the header in
  // front (`../shell/status-marks.tsx`).
  const marks = useHeaderMarks();
  // An empty screen's own button is the one white button while it shows. A
  // round + isn't white, and stays where it always is.
  const taken = useMainActionTaken();
  const round =
    isValidElement(screenAction) && screenAction.type === IconButton;
  const action = taken && !round ? undefined : screenAction;
  // Inside a screen-wide swipe (the Chat tab's), a slide that starts on the
  // title is the swipe's, never a tap (`lib/swipe-claim.ts`).
  const titlePress = useGuardedBySwipe(onTitle) ?? undefined;
  const titleLinePress = useGuardedBySwipe(onTitleLine) ?? undefined;
  const name = thing ?? title;
  const leadLabel =
    lead === "close"
      ? name
        ? closeLabel(name)
        : CONTROL_WORDS.close
      : backTo
        ? backLabel(backTo)
        : CONTROL_WORDS.back;
  const onBack = onLead ?? (() => router.back());
  if (floating) {
    return (
      <FloatingHeader
        lead={lead}
        leadLabel={leadLabel}
        onBack={onBack}
        title={title ?? ""}
        titleMark={titleMark}
        titleIcon={titleIcon}
        titleLabel={titleLabel}
        titleCue={titleCue}
        onTitle={titlePress}
        titlePanel={titlePanel}
        titleLine={titleLine}
        onTitleLine={titleLinePress}
        titleLineLabel={titleLineLabel}
        marks={marks}
        pair={pair}
        more={more}
        moreLabel={name ? moreLabel(name) : CONTROL_WORDS.more}
      />
    );
  }
  // The role the title is set in: large on a tab's own screen, a step down
  // beside a back arrow, another on a form. An emoji in it is sized by the
  // same role (a channel's name).
  const titleRole =
    lead === "back"
      ? "display"
      : lead === "close" || lead === "cancel"
        ? "displaySmall"
        : "displayLarge";
  const titleStyle = text(titleRole);
  const plainTitle =
    title && !field && !onTitle && !titleIcon ? (
      <Text
        accessibilityRole="header"
        accessibilityLabel={title}
        numberOfLines={1}
        style={[titleBelow ? styles.titleBelow : styles.title, titleStyle]}
      >
        {emojiText(title, titleRole)}
      </Text>
    ) : null;
  const trails =
    search || filter || status || marks || (more && more.length > 0) || action;
  const row = (
    <View style={styles.row}>
      {lead === "none" ? null : lead === "cancel" ? (
        <Button label={CONTROL_WORDS.cancel} onPress={onBack} />
      ) : (
        <IconButton
          surface="glass"
          symbol={lead}
          label={leadLabel}
          // Named for what it does: its label carries the page's own name.
          track={lead === "close" ? "Close" : "Back"}
          onPress={onBack}
        />
      )}
      {field ? (
        <View style={styles.fill}>{field}</View>
      ) : title && onTitle ? (
        <View style={styles.fill}>
          {/* The whole title is the door to a finger. To a screen reader
                it is two things, so the screen keeps its heading: the title,
                still a heading, then the door as a button named for where
                it leads. */}
          <Pressable
            accessible={false}
            onPress={titlePress}
            style={({ pressed }) => [
              styles.door,
              pressed && styles.doorPressed,
            ]}
          >
            <Text
              accessibilityRole="header"
              accessibilityLabel={title}
              numberOfLines={1}
              style={[styles.doorTitle, titleStyle]}
            >
              {emojiText(title, titleRole)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={titleLabel ?? title}
              onPress={titlePress}
              hitSlop={SMALL_SYMBOL_REACH}
            >
              <Symbol name={titleCue} size="small" tint={color.textMuted} />
            </Pressable>
          </Pressable>
          {titleLine ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={titleLineLabel ?? titleLine}
              onPress={titleLinePress}
              hitSlop={SMALL_SYMBOL_REACH}
              style={({ pressed }) => [
                styles.titleLine,
                pressed && styles.doorPressed,
              ]}
            >
              <Text numberOfLines={1} style={styles.titleLineText}>
                {titleLine}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : title && titleIcon ? (
        <View style={styles.person}>
          {titleIcon}
          <View style={styles.fill}>
            <Text
              accessibilityRole="header"
              accessibilityLabel={title}
              // The name gives way last: a long one takes a second line.
              numberOfLines={2}
              style={styles.personName}
            >
              {emojiText(title, "title")}
            </Text>
            {titleLine ? (
              <Text numberOfLines={1} style={styles.titleLineText}>
                {titleLine}
              </Text>
            ) : null}
          </View>
        </View>
      ) : plainTitle && !titleBelow ? (
        plainTitle
      ) : (
        <View style={styles.fill} />
      )}
      {trails ? (
        <View style={styles.actions}>
          {/* The status mark leads the header's buttons, so the ones a
              member reaches for never move when it comes or goes; only
              the title gives up its room. */}
          {marks}
          {search}
          {filter}
          {status}
          {action}
          {more ? (
            <MoreMenu
              surface="glass"
              label={
                moreIsSettings?.label ??
                (name ? moreLabel(name) : CONTROL_WORDS.more)
              }
              symbol={moreIsSettings ? "settings" : "more"}
              entries={more}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
  return (
    <View>
      {row}
      {titleBelow ? plainTitle : null}
      {views ? <View style={styles.views}>{views}</View> : null}
      {searchBar ? <View style={styles.views}>{searchBar}</View> : null}
    </View>
  );
}

/**
 * A channel's or a thread's mark before its title in a floating header's
 * pill: its symbol in a round fill, a face's size, so a channel's pill and
 * a person's (their face) line up.
 */
export function TitleMark({
  symbol,
  label,
}: {
  symbol: SymbolName;
  /** Read out, when the mark says something the title doesn't. */
  label?: string;
}) {
  return (
    <View
      accessible={label !== undefined}
      accessibilityLabel={label}
      style={styles.mark}
    >
      <Symbol name={symbol} size="small" tint={color.textMuted} />
    </View>
  );
}

/** The most of the screen a title's panel takes before it scrolls. */
const PANEL_SHARE = 0.5;

/**
 * The floating header's three pieces (`floating`): the way back, the title's
 * pill, the menu or the `pair`. The two sides share the width the pill
 * leaves, so the pill stays centred on the screen whichever buttons are
 * there. The row between the pieces is see-through, and so is it to a touch:
 * the messages under it take their own presses.
 */
function FloatingHeader({
  lead,
  leadLabel,
  onBack,
  title,
  titleMark,
  titleIcon,
  titleLabel,
  titleCue,
  onTitle,
  titlePanel,
  titleLine,
  onTitleLine,
  titleLineLabel,
  marks,
  pair,
  more,
  moreLabel: menuLabel,
}: {
  lead: NonNullable<HeaderProps["lead"]>;
  leadLabel: string;
  onBack: () => void;
  title: string;
  titleMark?: ReactNode;
  titleIcon?: ReactNode;
  titleLabel?: string;
  titleCue: "expand" | "open";
  onTitle?: () => void;
  titlePanel?: HeaderProps["titlePanel"];
  titleLine?: string;
  onTitleLine?: () => void;
  titleLineLabel?: string;
  marks: ReactNode | null;
  pair?: HeaderProps["pair"];
  more?: readonly MenuEntry[];
  moreLabel: string;
}) {
  const pill = useRef<View>(null);
  const [panelAt, setPanelAt] = useState<Box | null>(null);
  const closePanel = () => setPanelAt(null);
  const isDoor = Boolean(onTitle ?? titlePanel);
  const onDoor = () =>
    onTitle ? onTitle() : openBeside(pill.current, setPanelAt);
  const { height: frameHeight } = useWindowDimensions();
  return (
    <View pointerEvents="box-none" style={styles.floating}>
      <View
        pointerEvents="box-none"
        style={[styles.side, marks && !pair ? styles.sideMarked : null]}
      >
        {lead === "none" ? null : (
          // The button fills its round glass, which clips its press to the
          // circle: a press lights the whole circle, never a square in it.
          <Glass style={styles.circle}>
            <IconButton
              surface="inGlass"
              symbol={lead === "cancel" ? "close" : lead}
              label={leadLabel}
              track={lead === "back" ? "Back" : "Close"}
              onPress={onBack}
            />
          </Glass>
        )}
      </View>
      {title ? (
        <Glass style={styles.pill}>
          {/* The whole pill is the door to a finger. To a screen reader it
              is the title, still a heading, then the door as a button named
              for where it leads, then the line under it. */}
          <Pressable
            ref={pill}
            accessible={false}
            disabled={!isDoor}
            onPress={onDoor}
            style={({ pressed }) => [
              styles.pillDoor,
              titleIcon ? styles.pillDoorMarked : null,
              (pressed || panelAt !== null) && styles.pillPressed,
            ]}
          >
            {titleIcon ?? null}
            <View style={styles.pillWords}>
              <View style={styles.pillTitleRow}>
                <Text
                  accessibilityRole="header"
                  accessibilityLabel={title}
                  numberOfLines={1}
                  // Beside a status mark a narrow phone's pill is a few
                  // points short of a mark, which is drawn smaller, not cut.
                  adjustsFontSizeToFit={titleMark !== undefined}
                  style={[styles.doorTitle, text("body", "semibold")]}
                >
                  {titleMark ?? emojiText(title, "body")}
                </Text>
                {isDoor ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={titleLabel ?? title}
                    accessibilityState={
                      titlePanel ? { expanded: panelAt !== null } : undefined
                    }
                    onPress={onDoor}
                    hitSlop={SMALL_SYMBOL_REACH}
                  >
                    <Symbol
                      name={titleCue}
                      size="small"
                      tint={color.textMuted}
                    />
                  </Pressable>
                ) : null}
              </View>
              {titleLine && onTitleLine ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={titleLineLabel ?? titleLine}
                  onPress={onTitleLine}
                  hitSlop={SMALL_SYMBOL_REACH}
                  style={({ pressed }) => pressed && styles.doorPressed}
                >
                  <Text numberOfLines={1} style={styles.titleLineText}>
                    {titleLine}
                  </Text>
                </Pressable>
              ) : titleLine ? (
                // A line that opens nothing is only words (a photo's when).
                <Text numberOfLines={1} style={styles.titleLineText}>
                  {titleLine}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </Glass>
      ) : (
        <View style={styles.fill} />
      )}
      {titlePanel ? (
        <Beside
          at={panelAt}
          align="middle"
          label={titleLabel}
          onClose={closePanel}
          style={styles.panel}
        >
          <ScrollView
            style={{ maxHeight: frameHeight * PANEL_SHARE }}
            contentContainerStyle={styles.panelBody}
            alwaysBounceVertical={false}
            indicatorStyle={scrollbar.indicatorOnPhone}
          >
            {titlePanel(closePanel)}
          </ScrollView>
        </Beside>
      ) : null}
      <View
        pointerEvents="box-none"
        style={[
          styles.side,
          styles.sideEnd,
          // A pair's side is as wide as the pair; the way back's isn't
          // widened to match, so on a narrow phone the pill sits a little
          // left of the middle rather than cutting its words.
          marks
            ? pair
              ? styles.sidePairMarked
              : styles.sideMarked
            : pair
              ? styles.sidePair
              : null,
        ]}
      >
        {marks}
        {pair ? (
          <Glass style={styles.pair}>
            {pair.map((tool) => (
              <IconButton
                key={tool.symbol}
                surface="inGlass"
                symbol={tool.symbol}
                label={tool.label}
                track={tool.track}
                onPress={tool.onPress}
              />
            ))}
          </Glass>
        ) : more && more.length > 0 ? (
          <Glass style={styles.circle}>
            <MoreMenu surface="inGlass" label={menuLabel} entries={more} />
          </Glass>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.paneHeaderCompact,
    // The title, or the back button before it, starts at the screen's one
    // edge, and the last button ends at it (#6706).
    paddingHorizontal: size.screenInset,
  },
  fill: { flex: 1 },
  title: { flex: 1, color: color.text },
  titleBelow: {
    color: color.text,
    paddingHorizontal: size.screenInset,
    paddingTop: space[2],
  },
  person: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
  },
  personName: { ...text("title"), color: color.text },
  // A title that opens something is as wide as its words, so the press
  // lands on the name and its chevron, not on the empty row beside them.
  door: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: space[1.5],
    minHeight: size.touch,
  },
  doorPressed: { opacity: opacity.pressed },
  // Tucked under the title, so the header grows by one small line only.
  titleLine: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    marginTop: -space[1],
  },
  titleLineText: { ...text("meta"), color: color.textMuted },
  doorTitle: { flexShrink: 1, color: color.text },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  views: { paddingHorizontal: size.screenInset, paddingTop: space[3] },
  floating: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  // Each side takes half of what the pill leaves, at least its button: a
  // phone's layout gives a side no least width of its own, so a long title
  // would cover the way back.
  side: {
    flex: 1,
    minWidth: size.touch,
    flexDirection: "row",
    alignItems: "center",
  },
  // The mark before the menu stands off it as the header's pieces do.
  sideEnd: { justifyContent: "flex-end", gap: space[2] },
  // With the mark up, both sides keep room for two rounds, so the title
  // pill gives way and stays centred rather than the mark covering it.
  sideMarked: { minWidth: size.touch + space[2] + size.touch },
  sidePair: { minWidth: size.touch + size.touch },
  sidePairMarked: { minWidth: size.touch + space[2] + size.touch + size.touch },
  pair: {
    flexDirection: "row",
    height: size.touch,
    borderRadius: radius.full,
  },
  circle: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.full,
  },
  pill: { flexShrink: 1, minHeight: size.touch, borderRadius: radius.full },
  pillDoor: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.touch,
    paddingLeft: space[4],
    paddingRight: space[3.5],
  },
  // A face or a mark sits a step in from the pill's round end.
  pillDoorMarked: { paddingLeft: space[1] },
  pillPressed: { backgroundColor: color.fillActive },
  panel: { width: size.dialogPhone, padding: 0 },
  panelBody: { padding: space[4] },
  pillWords: { flexShrink: 1, paddingVertical: space[0.5] },
  pillTitleRow: { flexDirection: "row", alignItems: "center", gap: space[1] },
  mark: {
    width: size.faceMedium,
    height: size.faceMedium,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillActive,
  },
});
