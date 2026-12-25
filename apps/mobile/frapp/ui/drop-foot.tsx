import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { backLabel, CONTROL_WORDS } from "@repo/validation";
import { ScreenBottomEdge } from "@/lib/keyboard";
import { color, composerAnatomy, radius, size, space } from "@repo/theme/phone";
import { Round } from "./bar-middle";
import { BAR_EDGE } from "./bar-move";
import { BarTeller } from "./bar-host";
import { Glass } from "./glass";
import { useOnePress, useSettle } from "./one-press";

/** The way out of a page whose foot is a box to write in. */
type DropBack = {
  /** Where it goes, when the page knows: "Channels" reads "Back to Channels". */
  to?: string;
  /** What it does, when it isn't going back. */
  onPress?: () => void;
};

type DropPlace = DropBack & {
  /** A box to write in is up, and holds the way back. */
  held: boolean;
  /** Its box says it is up, until the returned function is called. */
  hold: () => () => void;
};

const DropBackContext = createContext<DropPlace | null>(null);

/** Gives a page's foot its way back (`DropFoot`, `BackInBar`). */
export function DropBackPlace({
  to,
  onPress,
  children,
}: DropBack & { children: ReactNode }) {
  const [boxes, setBoxes] = useState(0);
  const hold = useCallback(() => {
    setBoxes((up) => up + 1);
    return () => setBoxes((up) => up - 1);
  }, []);
  const held = boxes > 0;
  const back = useMemo(
    () => ({ to, onPress, held, hold }),
    [to, onPress, held, hold],
  );
  return <DropBackContext value={back}>{children}</DropBackContext>;
}

/**
 * The phone's bar while a page for writing has no box to write in (it is
 * still loading, or gone), so the way back is where it always is. The page's
 * frame draws it (`ConversationFrame`), so no state can be left without one.
 */
export function BackInBar() {
  const back = useContext(DropBackContext);
  if (!back || back.held) return null;
  return <BarTeller bar={{ backTo: back.to, onBack: back.onPress }} />;
}

/** Says the words need more than the room between Back and Send (`DropWords`). */
export const DropRoomContext = createContext<(tall: boolean) => void>(() => {});

/**
 * The bar's shape where a page is for writing (#9140): the same glass, in the
 * same place, with the way back, the well the words are in, and Send. The
 * page draws it itself, since the words have to rise with the keyboard frame
 * by frame and grow over the messages, and the shared bar waits off screen.
 *
 * `over` stands on the row inside the glass: what is being replied to, photos
 * on their way, what is scheduled. The row's elements never change, so the
 * field is never moved or remounted and keeps its focus (a focused field
 * taken out of its parent loses it on iOS).
 *
 * Words that don't fit between Back and Send take the whole width, and the
 * buttons stand in a row under them, as ChatGPT's and Claude's boxes do: a
 * phone leaves the words about 200 across beside them, too little to write
 * more than a line in (Paul picked two rows for writing in #7627). Only
 * styles change, so the field keeps its place in the tree.
 *
 * It isn't animated: an animated frame would grow from its top while the box
 * stands on its foot, lifting it off the keyboard until the animation caught
 * up (Paul, 2026-12-19). Its margins pass touches through to what is under
 * them.
 */
export function DropFoot({
  over,
  start,
  lead,
  tail,
  after,
  asFrapp = false,
  children,
  testID,
}: {
  over?: ReactNode;
  /** In the way back's place: dictation's X. */
  start?: ReactNode;
  /** Before the words, in their well: a plus, a mark. */
  lead?: ReactNode;
  /** After them: the mic. */
  tail?: ReactNode;
  /** After the well: Send. */
  after?: ReactNode;
  /** Frapp's own voice: the well's edge is its gold. */
  asFrapp?: boolean;
  /** What is in the well. */
  children: ReactNode;
  testID?: string;
}) {
  const router = useRouter();
  const back = useContext(DropBackContext);
  const once = useOnePress();
  const [tall, setTall] = useState(false);
  const leads = Boolean(start ?? back);
  const hold = back?.hold;
  useLayoutEffect(() => hold?.(), [hold]);
  const afterStart = useSettle();
  const started = Boolean(start);
  useEffect(() => {
    if (started) return afterStart.start;
  }, [started, afterStart]);
  return (
    <ScreenBottomEdge
      gap={space[2]}
      rests={size.floatingBarFoot}
      pointerEvents="box-none"
      style={styles.foot}
      testID={testID}
    >
      <View style={styles.drop} testID="drop">
        <Glass style={styles.glass} />
        <View style={styles.over}>{over}</View>
        <View style={styles.row} testID="drop-row">
          {/* Over the well, which runs under it once the words are tall. */}
          {leads ? (
            <View style={styles.onWell} testID="drop-start">
              {start ??
                (back ? (
                  <Round
                    symbol="back"
                    label={back.to ? backLabel(back.to) : CONTROL_WORDS.back}
                    track="Back"
                    onPress={once(() => {
                      if (!afterStart.settled()) return;
                      if (back.onPress) back.onPress();
                      else router.back();
                    })}
                  />
                ) : null)}
            </View>
          ) : null}
          <View
            style={[
              styles.well,
              !lead && styles.wellStarts,
              !tail && styles.wellEnds,
              tall && styles.wellTall,
              tall && leads && styles.underStart,
              tall && Boolean(after) && styles.underEnd,
              asFrapp && styles.wellFrapp,
            ]}
            testID="drop-well"
          >
            {lead ? (
              <View
                style={
                  tall && [styles.leadUnder, leads && styles.leadBesideStart]
                }
              >
                {lead}
              </View>
            ) : null}
            <DropRoomContext value={setTall}>{children}</DropRoomContext>
            {tail ? (
              <View
                testID="drop-tail"
                style={
                  tall && [
                    styles.tailUnder,
                    after ? styles.tailBesideEnd : null,
                  ]
                }
              >
                {tail}
              </View>
            ) : null}
          </View>
          {after}
        </View>
      </View>
    </ScreenBottomEdge>
  );
}

/** A round button's width in the row, and the gap after it. */
const BESIDE = size.barControl + BAR_EDGE;

/** Its ends are round at one line, and stay that round as it grows. */
const WELL_RADIUS = size.barControl / 2;
const WELL_PAD = (size.barControl - size.control) / 2;

const styles = StyleSheet.create({
  foot: {
    paddingHorizontal: size.screenInset,
    paddingTop: composerAnatomy.above,
  },
  drop: { paddingHorizontal: BAR_EDGE, paddingBottom: BAR_EDGE },
  glass: { ...StyleSheet.absoluteFill, borderRadius: radius.drop },
  // Out to the glass's own edge, so a strip of photos scrolls under its
  // corners and never past them.
  over: {
    marginHorizontal: -BAR_EDGE,
    borderTopLeftRadius: radius.drop,
    borderTopRightRadius: radius.drop,
    overflow: "hidden",
  },
  // The words grow up from the foot, where Back and Send stay.
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: BAR_EDGE,
    // Here, not on the glass, whose top edge is `over`'s where there is any.
    paddingTop: BAR_EDGE,
  },
  well: {
    flex: 1,
    minHeight: size.barControl,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space[1],
    padding: WELL_PAD,
    borderRadius: WELL_RADIUS,
    backgroundColor: color.barWell,
  },
  wellStarts: { paddingLeft: size.controlInset },
  wellEnds: { paddingRight: size.controlInset },
  wellTall: {
    paddingTop: space[1.5],
    paddingBottom: size.barControl + space[1],
    paddingHorizontal: size.controlInset,
  },
  underStart: { marginLeft: -BESIDE },
  underEnd: { marginRight: -BESIDE },
  // At every height, not only the tall one: a sibling whose `zIndex` changes
  // has the ones after it taken out and put back, and the field, one of them,
  // would lose its focus and what is typed next.
  onWell: { zIndex: 1 },
  leadUnder: { position: "absolute", left: WELL_PAD, bottom: WELL_PAD },
  leadBesideStart: { left: BESIDE },
  tailUnder: { position: "absolute", right: WELL_PAD, bottom: WELL_PAD },
  tailBesideEnd: { right: BESIDE },
  wellFrapp: { borderWidth: 1, borderColor: color.houseGoldLine },
});

/**
 * What stands over the words (`DropFoot`'s `over`): a card keeps an even edge
 * from the glass, and a line of words starts where the words under it do.
 */
export const dropParts = StyleSheet.create({
  card: { marginTop: space[2.5], marginHorizontal: space[2.5] },
  line: { marginTop: space[3], marginHorizontal: BAR_EDGE + size.controlInset },
});
