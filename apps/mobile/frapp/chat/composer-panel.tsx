import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  Keyboard,
  type LayoutChangeEvent,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { color, radius, size, space, timing } from "@repo/theme/phone";
import { useAndroidBack } from "@repo/ui/phone/android-back";
import { useUi } from "@repo/ui/phone/around";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { useInFront } from "@repo/ui/phone/in-front";
import { useScreenCovered } from "@repo/ui/phone/layer";
import { COMPOSER_WORDS } from "@repo/validation";
import { useKeyboardHeard } from "@/lib/keyboard";
import {
  KeyboardPanel,
  keyboardLastStood,
  panelGlide,
  panelLetsGo,
  panelRestHeight,
  usePanelSeat,
} from "@/lib/keyboard-panel";
import { PhotoLibrary } from "@/modules/photo-picker";
import type { ComposerLibrary } from "./composer-attach";

/** What the plus has out: nothing, the library keyboard-high, or pulled up. */
export type PanelStage = "closed" | "open" | "up";

/** Where the card is now, whatever it is on its way to. */
type PanelPlace = "off" | "rest" | "up";

/**
 * How the library goes: gliding down, at once (its screen left), or held
 * for the keyboard that takes its place.
 */
type PanelClose = "glide" | "cut" | "keyboard";

const GRABBER_HEIGHT = space[1];
const HEAD_PAD = space[2];
const ROW_FOOT = space[3];
/** The grabber and the row of chips, over the grid. */
const HEAD =
  HEAD_PAD + GRABBER_HEIGHT + HEAD_PAD + size.controlSmall + ROW_FOOT;
/** The row alone, where the phone can't draw its library here. */
const HEAD_ONLY = ROW_FOOT + size.controlSmall + ROW_FOOT;
/** The library's grid is three across, and shows two rows at least. */
const LEAST_ROWS = 2;
const GRID_COLUMNS = 3;

/** A pull this far, or this fast, moves the card on a state (`BarGrown`'s). */
const PULL_DISTANCE = size.barRow;
const PULL_VELOCITY = 900;

const PLACES: readonly PanelPlace[] = ["off", "rest", "up"];

/**
 * The photo library the chat composer's plus opens where the keyboard was
 * (#9544): what is out, and every way it comes and goes.
 *
 * - The plus opens it at the keyboard's last height (`panelRestHeight`). With
 *   the keyboard up it is there whole at once and the keyboard goes down in
 *   front of it, so the bar never moves.
 * - Focusing the field gives the place back: the card holds its height until
 *   the keyboard rests, then is gone at once where the two are as tall and
 *   glides where they aren't. With no keyboard coming it glides after a short
 *   wait.
 * - Android's back steps down one state; leaving the screen closes it, and so
 *   does a sheet, a menu or a photo coming up over the chat, as each puts the
 *   keyboard away. Android's library is drawn above everything in the window,
 *   so there it would cover them.
 *
 * `offered` is false where the plus can't open it now (gone, or waiting for
 * a card to be sent), which closes it too.
 */
export function useComposerPanel(
  library: ComposerLibrary | null,
  offered: boolean,
) {
  const { reduceMotion } = useUi();
  const seat = usePanelSeat();
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const inFront = useInFront();
  const covered = useScreenCovered();
  const [stage, setStage] = useState<PanelStage>("closed");
  const [place, setPlace] = useState<PanelPlace>("off");
  const [rest, setRest] = useState(0);
  // The library is costly to bring up, so it is from the first open on.
  const [everOpen, setEverOpen] = useState(false);
  const [area, setArea] = useState<number | null>(null);
  const inline = library?.inline === true;
  const under = frame.height - insets.top;
  const tall = inline ? Math.min(area ?? under, under) : rest;
  const waits = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holding = useRef(false);

  const glide = (to: number) => seat.shown.set(panelGlide(to, reduceMotion));
  const restHeight = (keyboard: number) =>
    inline
      ? panelRestHeight({
          keyboard,
          windowHeight: frame.height,
          least: HEAD + LEAST_ROWS * (frame.width / GRID_COLUMNS),
        })
      : HEAD_ONLY + insets.bottom;
  const letGo = (how: "glide" | "cut") => {
    if (waits.current) clearTimeout(waits.current);
    waits.current = null;
    if (!holding.current) return;
    holding.current = false;
    if (how === "cut") seat.shown.set(0);
    else glide(0);
  };
  const waitFor = (ms: number) => {
    if (waits.current) clearTimeout(waits.current);
    waits.current = setTimeout(() => letGo("glide"), ms);
  };

  const open = () => {
    if (!library || !offered) return;
    if (waits.current) clearTimeout(waits.current);
    waits.current = null;
    holding.current = false;
    const keyboardUp = Keyboard.isVisible();
    const keyboard =
      (keyboardUp ? Keyboard.metrics()?.height : undefined) ??
      keyboardLastStood();
    const height = restHeight(keyboard);
    setRest(height);
    seat.rest.set(height);
    // In the keyboard's place before it has moved, or up from the foot.
    if (keyboardUp) seat.shown.set(height);
    else glide(height);
    setStage("open");
    setEverOpen(true);
    Keyboard.dismiss();
    library.opened();
  };
  const close = (how: PanelClose = "glide") => {
    if (stage === "closed") return;
    setStage("closed");
    library?.closed();
    if (how === "keyboard") {
      holding.current = true;
      waitFor(timing.panelAwaitsKeyboard);
    } else if (how === "cut") seat.shown.set(0);
    else glide(0);
  };
  const expand = () => {
    if (stage === "closed" || !inline) return;
    setStage("up");
    glide(tall);
  };
  const toRest = () => {
    if (stage === "closed") return;
    setStage("open");
    glide(rest);
  };

  useKeyboardHeard((what, height) => {
    if (!holding.current) return;
    if (what === "coming") waitFor(timing.panelKeyboardRests);
    if (what === "up") letGo(panelLetsGo(height, rest));
  });
  useAndroidBack(
    stage === "closed" ? undefined : stage === "up" ? toRest : () => close(),
  );

  const leave = useEffectEvent(() => close("cut"));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- closing also tells the library and moves the card, which a render can't
    if (!inFront || !offered) leave();
  }, [inFront, offered]);
  const giveWay = useEffectEvent(() => close());
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- as above
    if (covered) giveWay();
  }, [covered]);
  // The system's picker went away under an open card: its row alone is left.
  const shrink = useEffectEvent(() => {
    if (stage === "closed" || inline) return;
    const height = restHeight(0);
    setRest(height);
    seat.rest.set(height);
    setStage("open");
    glide(height);
  });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the card is moved to its new height with the state that names it
    if (!inline) shrink();
  }, [inline]);
  // The screen turned, or its header changed, under a pulled-up card.
  const fill = useEffectEvent(() => {
    if (stage === "up" && inline) seat.shown.set(tall);
  });
  useEffect(() => fill(), [tall]);
  // The seat is the screen's, and outlives this box.
  useEffect(
    () => () => {
      if (waits.current) clearTimeout(waits.current);
      seat.shown.set(0);
    },
    [seat],
  );

  const placed = (at: number) => setPlace(PLACES[at]!);
  useAnimatedReaction(
    () => {
      const shown = seat.shown.get();
      return shown <= 0.5 ? 0 : shown <= seat.rest.get() + 0.5 ? 1 : 2;
    },
    (now, before) => {
      if (now !== before) scheduleOnRN(placed, now);
    },
  );

  return {
    stage,
    place,
    inline,
    rest,
    tall,
    seat,
    reduceMotion,
    /** The library itself is drawn: it has been opened once. */
    everOpen,
    /** Something is over the chat, so the library isn't drawn on its way out. */
    covered,
    setArea,
    open,
    close,
    expand,
    toRest,
  };
}

export type ComposerPanel = ReturnType<typeof useComposerPanel>;

/** A chip on the card's row: greyed with `unmet`, which a press says. */
export type PanelChip = { onPress: () => void; unmet: string | null };

/**
 * The card the library is on. A grabber and a row (Camera and GIF, and the
 * round button that pulls it up; pulled up, Camera and a white Done), then
 * the phone's own grid. Where the phone can't draw its library here, the row
 * alone: Photos, which opens the whole library, Camera and GIF.
 *
 * It is always laid out at its pulled-up height and only ever moved, so
 * nothing is laid out again as it comes. The grid is keyboard-high at rest
 * and the whole card from the moment it starts up, one change a move. The
 * system's library stops taking touches under anything see-through on iOS
 * and under anything at all on Android, so nothing here fades and nothing is
 * drawn over the grid, whose corners are square.
 */
export function ComposerLibraryCard({
  panel,
  library,
  camera,
  gif,
  photos,
}: {
  panel: ComposerPanel;
  library: ComposerLibrary;
  camera: PanelChip | null;
  /** `null` where there is none to send, or photos are picked. */
  gif: PanelChip | null;
  /** The whole library, where this card has no grid. */
  photos: PanelChip | null;
}) {
  const { stage, place, inline, rest, tall, seat, reduceMotion } = panel;
  // Taken apart here: lint reads the whole object as a ref once one part of
  // it is handed to `ref`.
  const { library: view, limit, onPick, onUnpick, onUnavailable } = library;
  const { shown } = seat;
  const up = stage === "up";
  const move = useAnimatedStyle(() => ({
    transform: [{ translateY: tall - shown.get() }],
  }));
  const from = useSharedValue(0);
  const { close, expand, toRest } = panel;
  const pull = Gesture.Pan()
    .onStart(() => {
      from.set(shown.get());
    })
    .onUpdate((event) => {
      const least = up ? rest : 0;
      shown.set(
        Math.min(tall, Math.max(least, from.get() - event.translationY)),
      );
    })
    .onEnd((event) => {
      const down =
        event.translationY > PULL_DISTANCE || event.velocityY > PULL_VELOCITY;
      const higher =
        event.translationY < -PULL_DISTANCE || event.velocityY < -PULL_VELOCITY;
      if (down) scheduleOnRN(up ? toRest : close);
      else if (higher && !up) scheduleOnRN(expand);
      else shown.set(panelGlide(up ? tall : rest, reduceMotion));
    });
  const head = (
    <View style={inline ? styles.head : styles.headOnly} testID="library-head">
      {inline ? <View style={styles.grabber} /> : null}
      <View style={styles.row}>
        {photos ? (
          <Chip
            label={COMPOSER_WORDS.photos}
            symbol="photos"
            track="composer: photos"
            chip={photos}
          />
        ) : null}
        {camera ? (
          <Chip
            label={COMPOSER_WORDS.camera}
            symbol="camera"
            track="composer: camera"
            chip={camera}
          />
        ) : null}
        {gif && !up ? (
          <Chip
            label={COMPOSER_WORDS.gif}
            symbol="gif"
            track="composer: gif"
            chip={gif}
          />
        ) : null}
        <View style={styles.between} />
        {!inline ? null : up ? (
          <Button
            label={COMPOSER_WORDS.done}
            track="composer: done"
            variant="main"
            size="small"
            onPress={toRest}
          />
        ) : (
          <IconButton
            label={COMPOSER_WORDS.showAll}
            track="composer: show all photos"
            symbol="expandPane"
            size="small"
            surface="filled"
            onPress={expand}
          />
        )}
      </View>
    </View>
  );
  return (
    <KeyboardPanel covers={up}>
      <View
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
        onLayout={(event: LayoutChangeEvent) =>
          panel.setArea(event.nativeEvent.layout.height)
        }
      >
        <Animated.View
          pointerEvents={stage === "closed" ? "none" : "auto"}
          accessibilityViewIsModal={up}
          accessibilityElementsHidden={stage === "closed"}
          importantForAccessibility={
            stage === "closed" ? "no-hide-descendants" : "auto"
          }
          style={[
            styles.card,
            { height: tall, paddingBottom: inline ? 0 : insetOf(rest) },
            move,
          ]}
          testID="composer-library"
        >
          {inline ? (
            <GestureDetector gesture={pull}>{head}</GestureDetector>
          ) : (
            head
          )}
          {inline && panel.everOpen ? (
            <View
              style={{ height: (place === "up" ? tall : rest) - HEAD }}
              testID="library-grid"
            >
              <PhotoLibrary
                ref={view}
                style={styles.grid}
                limit={limit}
                expanded={up}
                shown={place !== "off" && !panel.covered}
                onPick={onPick}
                onUnpick={onUnpick}
                onDone={toRest}
                onUnavailable={onUnavailable}
              />
            </View>
          ) : null}
        </Animated.View>
      </View>
    </KeyboardPanel>
  );
}

/** What is under the row where it stands alone: the home bar's room. */
const insetOf = (rest: number) => Math.max(0, rest - HEAD_ONLY);

function Chip({
  label,
  symbol,
  track,
  chip,
}: {
  label: string;
  symbol: "photos" | "camera" | "gif";
  track: string;
  chip: PanelChip;
}): ReactNode {
  return (
    <Button
      label={label}
      track={track}
      symbol={symbol}
      size="small"
      unmet={chip.unmet}
      onPress={chip.onPress}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.drop,
    borderTopRightRadius: radius.drop,
    backgroundColor: color.float,
  },
  head: {
    height: HEAD,
    paddingTop: HEAD_PAD,
    paddingHorizontal: size.screenInset,
  },
  headOnly: {
    height: HEAD_ONLY,
    paddingTop: ROW_FOOT - HEAD_PAD,
    paddingHorizontal: size.screenInset,
  },
  grabber: {
    alignSelf: "center",
    width: space[10],
    height: GRABBER_HEIGHT,
    borderRadius: radius.full,
    backgroundColor: color.lineStrong,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    marginTop: HEAD_PAD,
    height: size.controlSmall,
  },
  between: { flex: 1 },
  grid: { flex: 1 },
});
