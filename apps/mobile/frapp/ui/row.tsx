import { codeWordName } from "@repo/observability";
import {
  Children,
  createContext,
  Fragment,
  isValidElement,
  type ReactNode,
  useContext,
  useRef,
  useState,
} from "react";
import {
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { settingTestId } from "@repo/hooks/settings-search";
import { moreLabel } from "@repo/validation";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { useGuardedBySwipe } from "@repo/ui/phone/swipe-claim";
import { useAccent } from "@repo/ui/phone/around";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { EdgeTaken, useOwnInset } from "@repo/ui/phone/edge";
import { emojiText } from "@repo/ui/phone/emoji";
import { LitWords } from "./lit";
import { type MenuEntry, useThingMenu } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { SkeletonWords } from "@repo/ui/phone/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/** Which group a row sits in: a bare one rounds its own fills. */
type GroupLookName = "pane" | "bare" | "ground";
const GroupLook = createContext<GroupLookName>("pane");

/**
 * A group: rows on one edged surface, ruled apart by a line. A list is rows
 * in a group, never a card around every row. On the
 * phone a group is the pane itself: it takes the pane's surface and corners
 * and sits inside the screen's inset (the boards' `.fone .grp`).
 *
 * `bare` drops the surface: the rows sit on the screen's own background,
 * unruled, each pressed or current row filling a rounded patch of its own,
 * (R6Phones' `.ch`, #7834). The rows keep the inset a pane gives them, so their words line up
 * with the section headings either way.
 *
 * `ground` is `bare` with no inset of its own: each row starts on the screen's
 * edge, under its heading (Chat's channels, #9142).
 */
export function Group({
  children,
  look = "pane",
  setting,
}: {
  children: ReactNode;
  look?: GroupLookName;
  /** The Settings entry the group draws (`settingTestId`, #7900). */
  setting?: string;
}) {
  const rows = Children.toArray(children);
  const bare = look !== "pane";
  const own = useOwnInset(size.screenInset);
  const inset = look === "ground" ? 0 : own;
  // With no rows, the surface's two edges would show as a line of their own.
  if (rows.length === 0) return null;
  return (
    <GroupLook.Provider value={look}>
      <View
        testID={setting ? settingTestId(setting) : undefined}
        style={[bare ? null : styles.group, { marginHorizontal: inset }]}
        accessibilityRole="list"
      >
        {/* Inside it a line keeps the inset the rows have, wherever the group
            itself stands. */}
        <EdgeTaken.Provider value={false}>
          {rows.map((row, index) => (
            // The row's own key, so what a row holds (an open menu) stays with
            // its item when the list reorders.
            <Fragment key={isValidElement(row) && row.key ? row.key : index}>
              {index > 0 && !bare ? <View style={styles.rule} /> : null}
              {row}
            </Fragment>
          ))}
        </EdgeTaken.Provider>
      </View>
    </GroupLook.Provider>
  );
}

/**
 * A short line under a group (or over a screen that can't change), on the
 * group's own edge, as iOS Settings sets a section's footer: what a
 * setting does, why it can't be changed, what failed. Until 2026-12-19
 * each Settings page drew its own at 4 pt from the screen's edge, ten pt
 * left of the group above it (Paul's recording).
 */
export function GroupNote({
  children,
  tone = "muted",
  role = "meta",
  alert = false,
}: {
  children: ReactNode;
  /** `bad` for what failed, in red. */
  tone?: "muted" | "bad";
  /** `label` for a line that must be read before the group (a plan's banner). */
  role?: "meta" | "label";
  /** Said at once by a screen reader as it appears. */
  alert?: boolean;
}) {
  const inset = useOwnInset(size.screenInset);
  return (
    <Text
      accessibilityRole={alert ? "alert" : undefined}
      style={[
        styles.note,
        role === "label" && styles.noteLabel,
        tone === "bad" && styles.noteBad,
        { paddingHorizontal: inset },
      ]}
    >
      {children}
    </Text>
  );
}

export type RowSize = "large" | "base" | "compact";
type RowEmphasis = "normal" | "unread" | "read";

type RowProps = {
  /** A face, a symbol on a tile, a time. */
  lead?: ReactNode;
  /**
   * A control before the row's words that takes its own press (a
   * suggestion's upvote, #8869). `lead` is part of the row's press.
   */
  leadControl?: ReactNode;
  title: string;
  /**
   * Drawn in the title's words' place: Search's row that names Frapp
   * Intelligence by its mark (#8548). `title` still says it aloud.
   */
  titleMark?: ReactNode;
  /**
   * A search's words to light in the title where they appear (R15Directory's
   * "Search": a name with the match lit), as web's `lit`.
   */
  lit?: readonly string[];
  /** One line: the facts people decide by, in the same order on both apps. */
  meta?: string;
  /** The meta line is still being read: a bar holds its place. */
  metaComing?: boolean;
  /**
   * `bad` when the meta line says what went wrong (a number a settings row
   * couldn't save, #7573): it takes the destructive tone. `warn` when it is
   * one to notice in a long list: late ("Due yesterday", #8301), or the row's
   * standing (a suspended chapter, #8570).
   */
  metaTone?: "muted" | "warn" | "bad";
  /**
   * What the meta line opens with, in the ok green, a dot apart from the
   * rest: "Until 8:30 PM" on an event that is on (#8304).
   */
  metaLive?: string;
  /** After the meta line, on the same line: the faces of who upvoted. */
  metaEnd?: ReactNode;
  /** The standing's symbol before the meta line, in its tone. */
  metaSymbol?: SymbolName;
  /**
   * A role's own colour the meta line wears: a member's title in a
   * channel's members (Paul, 2026-12-17), as web's members pane paints it.
   */
  metaTint?: string | null;
  /**
   * A planned second line under the meta, cut to one line: when an
   * invitation was sent. A line of its own, never a wrapped meta, so a long
   * name never breaks the row. Most rows have none.
   */
  detail?: string;
  /**
   * The title and the meta line may each take two lines: a settings row
   * whose title is a sentence ("Flag adjustments of this many points or
   * more") beside a number box at its end (#7573), on a phone too narrow
   * for both on one line; or a row of the sign-ups card in chat, whose
   * referrer has to read whole (#5985); or a study hours row, whose name and
   * place sit beside a wide figure (#8758). Every other row keeps one line.
   */
  wrap?: boolean;
  /**
   * At the trailing edge: an arrow, a date, a count, or a control of its
   * own (a status symbol, the one action done most). A control inside it
   * takes its own press; anywhere else on the row opens the thing.
   */
  trailing?: ReactNode;
  /**
   * What the row's thing is set to, in a word at its far edge ("Fall 2026",
   * "3"), before the arrow of a row that opens. It is read out with the title.
   */
  value?: string;
  /**
   * The row unfolds more under it instead of opening a page, and whether it
   * has: its arrow points down while it is.
   */
  unfolded?: boolean;
  /** A press picks what the row is set to, beside it: its arrow points down. */
  picks?: boolean;
  /**
   * Controls or a line of their own under the words, on the words' edge: a
   * vote's answers (#7674). The lead and the trailing thing then stand at the
   * row's top. Only for a row that opens nothing and has no menu.
   */
  under?: ReactNode;
  /**
   * `large` (60) is the phone's own list row, a title over a meta line.
   * `base` (52) and `compact` (44) are web's two, for a row that is only a
   * title and for a long plain list.
   */
  size?: RowSize;
  /** For a list that marks what is new: unread is white and bold, read is grey. */
  emphasis?: RowEmphasis;
  /** Opens the row's thing. The whole row takes the press. */
  onOpen?: () => void;
  /**
   * A finger has landed on the row, before it lifts: what the row opens can
   * start loading (Settings' lists, #7605).
   */
  onPressIn?: () => void;
  /**
   * Press and hold, for a row inside something that has its own: a card in
   * chat, whose message's sheet a hold opens. A row with a `menu` opens that.
   */
  onHold?: () => void;
  /** This row's thing is the one that is open or picked. */
  current?: boolean;
  /** The thing's menu: a long press opens it, the same rows as its More button. */
  menu?: readonly MenuEntry[];
  /**
   * A tap opens the menu too, beside the row: one that has a few actions and
   * no page. `onOpen` still hears the tap.
   */
  tapsMenu?: boolean;
  /**
   * Draws the menu's "..." at the row's trailing edge, the visible way in
   * to what a long press opens, as web's rows have (#7900, Paul's
   * 2026-12-14 brief: rows with a menu show it). Nothing is drawn while the
   * menu is empty.
   */
  more?: boolean;
  /** What a screen reader hears, when the title and the meta line aren't it. */
  label?: string;
  /**
   * The name its presses are recorded under (#8313). A row's words are a
   * member's name, a title or a message, so they never are: a row is named
   * by this, or by its Settings entry, or it is recorded unnamed.
   */
  track?: string;
  /**
   * The row destroys something when opened (Delete account, Delete your
   * History): its title is red, and it sits last (the menu's rule).
   */
  danger?: boolean;
  /**
   * Actions a screen reader offers on the row beside its menu's (a rotor
   * entry on VoiceOver, TalkBack's actions menu), for what a finger does by
   * a gesture no screen reader can discover: the Chat list's swipe back to
   * the last conversation (#7155).
   */
  spokenActions?: readonly SpokenAction[];
  /**
   * The Settings entry this row draws, as its `testID` (`settingTestId` in
   * `@repo/hooks`, #7900): Settings' `settings-drawn.spec.ts` holds every
   * entry to one on its screen.
   */
  setting?: string;
};

/** A screen-reader action on a row (`spokenActions`). */
export type SpokenAction = { label: string; onSelect: () => void };

const META_TINT = {
  muted: color.textMuted,
  warn: color.warn,
  bad: color.bad,
} as const;

/** Spoken actions are named apart from the menu's, which go by place. */
const SPOKEN_PREFIX = "spoken-";

/**
 * The compact list row: a lead, a title, one meta line and a trailing
 * thing. A row only opens its thing; every other action lives on the
 * thing's own page. The title and the meta line each stay on
 * one line and truncate: a long name never breaks the row.
 */
export function Row(props: RowProps) {
  return <RowView {...props} />;
}

/**
 * A row, or a radio row (`radio`): the press is the same; a screen reader
 * hears a radio, checked or not, where a row is a button.
 */
function RowView({
  lead,
  leadControl,
  title,
  titleMark,
  lit,
  meta,
  metaComing = false,
  metaTone = "muted",
  metaLive,
  metaEnd,
  metaSymbol,
  metaTint = null,
  detail,
  wrap = false,
  trailing,
  value,
  unfolded,
  picks = false,
  under,
  size: step = "large",
  emphasis = "normal",
  onOpen,
  onPressIn,
  onHold,
  current = false,
  menu,
  tapsMenu = false,
  more = false,
  label,
  track,
  spokenActions,
  danger = false,
  radio = false,
  setting,
}: RowProps & { radio?: boolean }) {
  const [pressed, setPressed] = useState(false);
  const bare = useContext(GroupLook) === "bare";
  const named =
    label ?? [title, value, metaLive, meta, detail].filter(Boolean).join(", ");
  const recorded = track ?? setting;
  const valued = value !== undefined;
  const metaLine =
    metaComing && !meta && !metaLive ? (
      <SkeletonWords size="meta" width="short" />
    ) : meta || metaLive ? (
      <Text
        numberOfLines={wrap ? 2 : 1}
        style={[
          styles.meta,
          { color: metaTint ?? META_TINT[metaTone] },
          metaSymbol && styles.standingWord,
          metaEnd ? styles.metaBeside : null,
        ]}
      >
        {metaLive ? (
          <>
            <Text style={styles.metaLive}>{metaLive}</Text>
            {meta ? ` · ${meta}` : null}
          </>
        ) : (
          meta
        )}
      </Text>
    ) : null;
  const leading = lead ? <View style={styles.lead}>{lead}</View> : null;
  const lines = (
    <>
      <Text
        // An emoji in the title is an image, so the words name themselves
        // where no row around them does (the head of a sheet).
        accessibilityLabel={title}
        numberOfLines={wrap ? 2 : 1}
        style={[
          styles.title,
          emphasis === "unread" && styles.titleUnread,
          emphasis === "read" && styles.titleRead,
          danger && styles.titleDanger,
        ]}
      >
        {titleMark ? (
          titleMark
        ) : lit && lit.length > 0 ? (
          <LitWords text={title} words={lit} role="bodyLarge" />
        ) : (
          emojiText(title, "bodyLarge")
        )}
      </Text>
      {metaSymbol && metaLine ? (
        <View style={styles.standing}>
          <Symbol name={metaSymbol} size="small" tint={META_TINT[metaTone]} />
          {metaLine}
        </View>
      ) : metaEnd ? (
        <View style={styles.standing}>
          {metaLine}
          {metaEnd}
        </View>
      ) : (
        metaLine
      )}
      {detail ? (
        <Text numberOfLines={1} style={styles.meta}>
          {detail}
        </Text>
      ) : null}
    </>
  );
  // A name beside a value takes the width it needs. A second line under it
  // may run to any length, so there the value takes its own width instead.
  const nameFirst = valued && !metaLine && !detail;
  const words = (
    <>
      {leading}
      <View style={[styles.words, nameFirst && styles.wordsValued]}>
        {lines}
      </View>
    </>
  );
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: named, box });
  const pressable = Boolean(onOpen) || thing.has;
  const moreButton =
    more && thing.has ? (
      <IconButton
        symbol="more"
        label={moreLabel(title)}
        track={recorded ? `${recorded}: more` : "Row more"}
        size="small"
        held={thing.isOpen}
        onPress={thing.open}
      />
    ) : null;
  const end =
    trailing || moreButton || valued ? (
      <>
        {valued ? (
          <>
            <Text style={styles.value} numberOfLines={1}>
              {value}
            </Text>
            {onOpen ? (
              <Symbol
                name={unfolded || picks ? "expand" : "open"}
                size="small"
                tint={color.textFaint}
              />
            ) : null}
          </>
        ) : null}
        {trailing}
        {moreButton}
      </>
    ) : null;
  // Inside a screen-wide swipe (the Chat list's), the release of a slide
  // that started on the row is the swipe's, never a tap (`packages/ui/src/swipe-claim`).
  const open = useGuardedBySwipe(
    tapsMenu && thing.has
      ? (event: GestureResponderEvent) => {
          thing.open(event);
          onOpen?.();
        }
      : onOpen && (() => onOpen()),
  );
  const press = {
    onPress: open,
    onPressIn: () => {
      setPressed(true);
      onPressIn?.();
    },
    onPressOut: () => setPressed(false),
    onLongPress: thing.onLongPress ?? onHold,
  };
  if (under) {
    return (
      <View
        testID={setting ? settingTestId(setting) : undefined}
        style={[styles.row, bare && styles.rowBare, styles.rowTop]}
      >
        {leading}
        <View style={styles.column}>
          <View style={styles.top}>
            <View accessible accessibilityLabel={named} style={styles.words}>
              {lines}
            </View>
            {trailing ? <View style={styles.beside}>{trailing}</View> : null}
          </View>
          {under}
        </View>
      </View>
    );
  }
  return (
    <View
      ref={box}
      collapsable={false}
      testID={setting ? settingTestId(setting) : undefined}
      style={[
        styles.row,
        bare && styles.rowBare,
        step === "base" && styles.rowBase,
        step === "compact" && styles.rowCompact,
        current && styles.current,
        (pressed || thing.isOpen) && pressable && !current && styles.pressed,
      ]}
    >
      {leadControl ? (
        <View style={styles.leadControl}>{leadControl}</View>
      ) : null}
      {pressable ? (
        <Pressable
          {...pressTag(recorded)}
          accessibilityRole={radio ? "radio" : "button"}
          accessibilityLabel={named}
          accessibilityState={
            radio
              ? { checked: current }
              : { selected: current || undefined, expanded: unfolded }
          }
          {...withSpoken(thing.actions, spokenActions)}
          style={[styles.main, nameFirst && styles.mainValued]}
          {...press}
        >
          {words}
        </Pressable>
      ) : (
        <View
          accessible
          accessibilityLabel={named}
          // A radio in a group that can't change (a closed form's answer)
          // still says which one is picked; a current row says it's held.
          accessibilityRole={radio ? "radio" : undefined}
          accessibilityState={
            radio
              ? { checked: current, disabled: true }
              : current
                ? { selected: true }
                : undefined
          }
          style={[styles.main, nameFirst && styles.mainValued]}
        >
          {words}
        </View>
      )}
      {end ? (
        pressable ? (
          // The row's press reaches to its edge; a control inside takes its
          // own. Not one accessible element, so that control stays reachable.
          <Pressable
            {...pressTag(recorded)}
            accessible={false}
            style={[
              styles.trailing,
              valued &&
                (nameFirst ? styles.trailingValued : styles.trailingBeside),
            ]}
            {...press}
          >
            <View style={styles.trailingLine}>{end}</View>
          </Pressable>
        ) : (
          <View
            style={[
              styles.trailing,
              valued &&
                (nameFirst ? styles.trailingValued : styles.trailingBeside),
            ]}
          >
            <View style={styles.trailingLine}>{end}</View>
          </View>
        )
      ) : null}
      {thing.node}
    </View>
  );
}

type RadioGroupState = {
  value: string | null;
  onChange: (value: string) => void;
  disabled: boolean;
};

const RadioGroupContext = createContext<RadioGroupState | null>(null);

/**
 * A set of `RadioRow`s: pick one of a few, each with its line (Appearance's
 * density; "This event" or "All upcoming events"), web's
 * `RadioGroup` on the phone. The rows sit in one `Group`, and a screen
 * reader hears one radio group, named by `label`, of radios checked or not.
 *
 * `value` is one of its rows' values, or `null` while nothing is picked
 * yet (a form's question not answered). `disabled` shows the pick without
 * letting it change: a closed form's answers, as web's does.
 */
export function RadioGroup<T extends string>({
  label,
  value,
  onChange,
  disabled = false,
  pictures = false,
  children,
  setting,
}: {
  /** What is being picked, for a screen reader: "Density". */
  label: string;
  value: T | null;
  disabled?: boolean;
  /**
   * Called with the row pressed, the checked one too: a screen that must
   * act on a pick it already holds (Appearance draws a pick made on another
   * device) can, and any other ignores it.
   */
  onChange: (value: T) => void;
  /** `RadioPicture`s side by side, in place of rows. */
  pictures?: boolean;
  /** `RadioRow`s, or `RadioPicture`s. */
  children: ReactNode;
  /** The Settings entry the group draws (`Group`'s `setting`, #7900). */
  setting?: string;
}) {
  return (
    <RadioGroupContext
      value={{
        value,
        onChange: onChange as (value: string) => void,
        disabled,
      }}
    >
      <View accessibilityRole="radiogroup" accessibilityLabel={label}>
        {pictures ? (
          <View
            testID={setting ? settingTestId(setting) : undefined}
            style={styles.pictures}
          >
            {children}
          </View>
        ) : (
          <Group setting={setting}>{children}</Group>
        )}
      </View>
    </RadioGroupContext>
  );
}

/**
 * One choice in a `RadioGroup`: a row on the held grey with a check at its
 * trailing edge while it is the picked one. A press on a row not yet picked
 * gives the selection tick, as a picker's row does.
 */
export function RadioRow({
  value,
  title,
  meta,
  lead,
  size: step = "large",
}: {
  value: string;
  title: string;
  /** One line under the title: a date, a note. A screen reader hears it with the title. */
  meta?: string;
  /** A drawing, a symbol: for the eye; the title and meta say it. */
  lead?: ReactNode;
  size?: RowSize;
}) {
  const group = useContext(RadioGroupContext);
  if (!group) throw new Error("A RadioRow sits inside a RadioGroup.");
  const checked = group.value === value;
  return (
    <RowView
      radio
      // Named by its value only where that is a word written in code: some
      // groups hold record ids, and a title may be a member's words.
      track={codeWordName(value) ?? "Radio option"}
      lead={lead}
      title={title}
      meta={meta}
      size={step}
      current={checked}
      trailing={
        checked ? (
          <View testID="radio-checked">
            <Symbol name="check" tint={color.text} />
          </View>
        ) : null
      }
      onOpen={
        group.disabled
          ? undefined
          : () => {
              if (!checked) selectionHaptic();
              group.onChange(value);
            }
      }
    />
  );
}

/**
 * One choice in a `RadioGroup` of `pictures`: what it looks like, and its name
 * under it. The picked one has a ring in the chapter's color.
 */
export function RadioPicture({
  value,
  title,
  picture,
}: {
  value: string;
  title: string;
  /** For the eye: the name says it. */
  picture: ReactNode;
}) {
  const group = useContext(RadioGroupContext);
  const accent = useAccent();
  if (!group) throw new Error("A RadioPicture sits inside a RadioGroup.");
  const checked = group.value === value;
  return (
    <Pressable
      {...pressTag(codeWordName(value) ?? "Radio option")}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityState={{ checked, disabled: group.disabled }}
      style={styles.picture}
      onPress={
        group.disabled
          ? undefined
          : () => {
              if (!checked) selectionHaptic();
              group.onChange(value);
            }
      }
    >
      <View
        style={[
          styles.pictureRing,
          { borderColor: checked ? accent.primary : color.clear },
        ]}
      >
        {picture}
      </View>
      <Text style={[styles.pictureName, checked && styles.picturePicked]}>
        {title}
      </Text>
    </Pressable>
  );
}

/** The menu's actions, then the spoken ones. */
function withSpoken(
  actions: {
    accessibilityActions: { name: string; label: string }[];
    onAccessibilityAction: (event: AccessibilityActionEvent) => void;
  },
  spoken: readonly SpokenAction[] | undefined,
) {
  if (!spoken || spoken.length === 0) return actions;
  return {
    accessibilityActions: [
      ...actions.accessibilityActions,
      ...spoken.map((action, index) => ({
        name: `${SPOKEN_PREFIX}${index}`,
        label: action.label,
      })),
    ],
    onAccessibilityAction: (event: AccessibilityActionEvent) => {
      const name = event.nativeEvent.actionName;
      if (name.startsWith(SPOKEN_PREFIX)) {
        spoken[Number(name.slice(SPOKEN_PREFIX.length))]?.onSelect();
      } else {
        actions.onAccessibilityAction(event);
      }
    },
  };
}

const styles = StyleSheet.create({
  group: {
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    overflow: "hidden",
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  note: { ...text("meta"), color: color.textMuted, marginTop: space[1] },
  noteLabel: text("label"),
  noteBad: { color: color.bad },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    minHeight: size.rowLarge,
  },
  // On the background, a row's fill is its own rounded patch (`.ch`).
  rowBare: { borderRadius: radius.control, overflow: "hidden" },
  rowBase: { minHeight: size.row },
  rowCompact: { minHeight: size.rowCompact },
  current: { backgroundColor: color.held },
  pressed: { backgroundColor: color.fillHover },
  main: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingLeft: size.controlInset,
    paddingRight: space[3],
    paddingVertical: space[1.5],
  },
  // A row with something under its words: all of it starts at the row's top.
  rowTop: {
    alignItems: "flex-start",
    gap: space[3],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  column: { flex: 1, gap: space[2] },
  top: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  // Level with the title's first line, however far it wraps.
  beside: {
    minHeight: text("bodyLarge").lineHeight,
    justifyContent: "center",
  },
  head: { flexDirection: "row", alignItems: "center", gap: space[3] },
  lead: { flexShrink: 0, alignItems: "center", justifyContent: "center" },
  // The words' own inset is the gap after it.
  leadControl: {
    flexShrink: 0,
    justifyContent: "center",
    paddingLeft: size.controlInset,
  },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  title: { ...text("bodyLarge", "semibold"), color: color.text },
  titleUnread: { ...text("bodyLarge", "bold") },
  titleRead: { ...text("bodyLarge", "regular"), color: color.textMuted },
  titleDanger: { color: color.bad },
  meta: { ...text("meta"), color: color.textMuted },
  metaLive: { color: color.ok },
  standing: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  standingWord: { ...text("meta", "semibold"), flexShrink: 1 },
  metaBeside: { flexShrink: 1 },
  // A control in a row is centred on the row, with the same gap on its
  // right as the row's words have on the left (#6706). The column centres
  // whatever it holds: a pill, a chip or a switch hugs with `alignSelf`,
  // which a row's own `alignItems` could not centre.
  trailing: {
    flexShrink: 0,
    justifyContent: "center",
    paddingRight: size.controlInset,
  },
  pictures: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  picture: { flex: 1, alignItems: "center", gap: space[2] },
  // The ring's room, so a pick moves nothing.
  pictureRing: {
    width: "100%",
    padding: space[0.5],
    borderWidth: 2,
    borderRadius: radius.pane,
  },
  pictureName: { ...text("label"), color: color.textMuted },
  picturePicked: { ...text("label", "semibold"), color: color.text },
  // The row's name gives way last: beside a value it takes the width it needs,
  // and the value is cut to what is left. The value's side starts at nothing
  // and grows, rather than shrinking beside the name: a name asked to shrink
  // by a fraction of a point loses its last letters. (`flex: 1` would hold the
  // name's basis at 0 on the phone whatever `flexBasis` says.)
  mainValued: { flexGrow: 0, flexShrink: 1, flexBasis: "auto" },
  wordsValued: { flexBasis: "auto" },
  trailingBeside: { maxWidth: "50%" },
  trailingValued: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 0,
    minWidth: size.rowValue,
  },
  value: {
    ...text("body"),
    flexShrink: 1,
    textAlign: "right",
    color: color.textMuted,
  },
  trailingLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
