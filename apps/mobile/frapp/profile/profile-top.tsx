import { Image } from "expo-image";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MEMBER_STATUS_TONE } from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { type ProfileFigure } from "@repo/hooks/profile-records";
import { SHELL_WORDS } from "@repo/validation";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { Face } from "../ui/face";
import { Menu, type MenuEntry, MoreMenu, useMenu } from "../ui/menu";
import { SkeletonWords } from "../ui/states";
import { FigureBars } from "./profile-bars";

type Status = {
  status: keyof typeof MEMBER_STATUS_TONE | null;
  line: string;
  until: string | null;
};

/** How dark the poster is under the clock, so the time stays readable. */
const CLOCK_SHADE = 0.45;

/** How tall the poster is against the screen's width. */
const POSTER_RATIO = 1.1;

/**
 * The top of your Profile (Paul, 2026-12-14, "Photo poster"): your photo,
 * your name, your status, and your three numbers.
 *
 * With a photo, the photo is a poster: it fills the screen's width from its
 * very top, under the status bar, and fades into the ground where your name
 * and status sit on it (BeReal's profile). With none, a portrait: your
 * initials on your tint at 128, centred, your name under it (Telegram), so
 * the page never stretches a placeholder across the top.
 *
 * The gear, with the page's menu, is at the end of your name's row, where a
 * thumb reaches and nothing stands on the photo (#9141).
 *
 * A press on the photo opens its own short menu (take one, choose one,
 * remove it), where Telegram, Discord and Instagram put it. A press on
 * your status line opens the status sheet; the dot before it is the status
 * as a mark (Paul, 2026-11-30), the line says it in words. Each number
 * opens its page.
 */
export function ProfileTop({
  name,
  photoUrl,
  tint,
  status,
  statusComing,
  onStatus,
  photoEntries,
  settingsEntries,
  points,
  hours,
  figuresComing,
  study,
  onPoints,
  onHours,
  onStudy,
}: {
  name: string;
  /** Your photo, or `null` for the portrait. */
  photoUrl: string | null;
  tint: { fill: string; text: string } | null;
  status: Status | null;
  /** Your status is on its way, so its line is held. */
  statusComing: boolean;
  onStatus: () => void;
  /** The photo's menu: take, choose, remove. */
  photoEntries: readonly MenuEntry[];
  /** The page's own menu, behind the gear. */
  settingsEntries: readonly MenuEntry[];
  points: ProfileFigure | null;
  hours: ProfileFigure | null;
  /** The numbers are on their way, so their places are held. */
  figuresComing: boolean;
  study: ProfileFigure | null;
  onPoints: () => void;
  onHours: () => void;
  onStudy: () => void;
}) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const menu = useMenu();
  const poster = photoUrl !== null;
  const who = (
    <View style={[styles.who, !poster && styles.centred]}>
      <View style={styles.nameRow}>
        {/* As wide as the gear, so a centred name stays centred. */}
        {poster ? null : <View style={styles.gearsTwin} />}
        <Text
          style={[styles.name, !poster && styles.nameCentred]}
          accessibilityRole="header"
          numberOfLines={2}
        >
          {name}
        </Text>
        <View style={styles.gear}>
          <MoreMenu
            symbol="settings"
            label={SHELL_WORDS.settings}
            entries={settingsEntries}
          />
        </View>
      </View>
      {status ? (
        <StatusLine status={status} onPress={onStatus} centred={!poster} />
      ) : statusComing ? (
        <View style={styles.statusComing}>
          <SkeletonWords size="label" width="full" />
        </View>
      ) : null}
    </View>
  );
  const figures =
    figuresComing || points || hours || study ? (
      <View style={[styles.figures, !poster && styles.figuresCentred]}>
        {figuresComing ? <FigureBars /> : null}
        {!figuresComing && points ? (
          <Figure figure={points} onPress={onPoints} />
        ) : null}
        {!figuresComing && hours ? (
          <Figure figure={hours} onPress={onHours} />
        ) : null}
        {!figuresComing && study ? (
          <Figure figure={study} onPress={onStudy} />
        ) : null}
      </View>
    ) : null;
  const photoMenu = (
    <Menu
      at={menu.at}
      entries={photoEntries}
      onClose={menu.close}
      label={WORDS.changePhoto}
    />
  );

  if (poster) {
    const height = Math.round(window.width * POSTER_RATIO);
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={WORDS.changePhoto}
          onPress={menu.openAt}
          style={{ height }}
        >
          <Image
            source={{ uri: photoUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Fade width={window.width} height={height} top={insets.top} />
        </Pressable>
        {/* Over the photo's faded foot, outside its press. */}
        <View style={styles.onPoster} pointerEvents="box-none">
          {who}
        </View>
        {figures}
        {photoMenu}
      </View>
    );
  }

  return (
    // Without a photo the screen already keeps the content clear of the
    // status bar (no bleed), so only a step here.
    <View style={styles.portraitTop}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={WORDS.changePhoto}
        onPress={menu.openAt}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Face size="portrait" name={name} tint={tint} />
      </Pressable>
      {who}
      {figures}
      {photoMenu}
    </View>
  );
}

/** Your status: its dot, its words, when it clears; a press opens the sheet. */
function StatusLine({
  status,
  onPress,
  centred,
}: {
  status: Status;
  onPress: () => void;
  centred: boolean;
}) {
  const tone = status.status ? MEMBER_STATUS_TONE[status.status] : "faint";
  const shown = status.until ? `${status.line} · ${status.until}` : status.line;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${WORDS.status}: ${shown}`}
      onPress={onPress}
      hitSlop={space[2]}
      style={({ pressed }) => [
        styles.status,
        centred && styles.statusCentred,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.dot, { backgroundColor: TONE[tone] }]} />
      <Text style={styles.statusLine} numberOfLines={1}>
        {shown}
      </Text>
    </Pressable>
  );
}

/** One number under your name and its label; a press opens its page. */
function Figure({
  figure,
  onPress,
}: {
  figure: ProfileFigure;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={figure.spoken}
      onPress={onPress}
      hitSlop={space[2]}
      style={({ pressed }) => [styles.figure, pressed && styles.pressed]}
    >
      <Text style={styles.figureValue}>{figure.figure}</Text>
      <Text style={styles.figureLabel}>{figure.label}</Text>
    </Pressable>
  );
}

/**
 * The poster's shading: a little dark under the status bar so the clock reads
 * on a bright photo, clear through the middle, then into the ground at the
 * foot, where the name sits.
 */
function Fade({
  width,
  height,
  top,
}: {
  width: number;
  height: number;
  top: number;
}) {
  const head = Math.min(0.3, (top + space[14]) / height);
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="poster-fade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color.ground} stopOpacity={CLOCK_SHADE} />
          <Stop offset={head} stopColor={color.ground} stopOpacity={0} />
          <Stop offset="0.55" stopColor={color.ground} stopOpacity={0} />
          <Stop offset="1" stopColor={color.ground} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect width={width} height={height} fill="url(#poster-fade)" />
    </Svg>
  );
}

const TONE = {
  ok: color.ok,
  warn: color.warn,
  bad: color.bad,
  faint: color.textFaint,
} as const;

const styles = StyleSheet.create({
  pressed: { opacity: opacity.pressed },
  portraitTop: { alignItems: "center", gap: space[3], paddingTop: space[4] },
  who: {
    alignSelf: "stretch",
    gap: space[1],
    paddingHorizontal: size.screenInset,
  },
  centred: { alignItems: "center" },
  // Up over the photo's faded foot: the name's two lines and the status.
  onPoster: { marginTop: -(space[16] + space[4]) },
  name: { flex: 1, ...text("pageName"), color: color.text },
  nameCentred: { textAlign: "center" },
  nameRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space[2],
    alignSelf: "stretch",
  },
  // A bare symbol's own edge is the screen's, not its touch area's.
  gear: { marginRight: -space[2.5] },
  gearsTwin: { width: size.touch - space[2.5] },
  status: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[1.5],
  },
  statusComing: { width: "40%" },
  statusCentred: { alignSelf: "center" },
  dot: { width: size.dot, height: size.dot, borderRadius: radius.full },
  statusLine: { ...text("label"), color: color.textMuted, flexShrink: 1 },
  figures: {
    flexDirection: "row",
    // Three across at the largest text take a second line.
    flexWrap: "wrap",
    columnGap: space[8],
    rowGap: space[3],
    paddingHorizontal: size.screenInset,
    paddingTop: space[4],
  },
  figuresCentred: { justifyContent: "center", paddingTop: space[1] },
  figure: { gap: space[0.5] },
  figureValue: { ...text("title", "semibold"), color: color.text },
  figureLabel: { ...text("meta"), color: color.textMuted },
});
