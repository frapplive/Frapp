import { Children, createContext, type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ScreenBottomEdge } from "@/lib/keyboard";
import {
  color,
  composerAnatomy,
  elevation,
  radius,
  size,
  space,
} from "@repo/theme/phone";
import { BAR_EDGE, OnBarProvider } from "@repo/ui/phone/stands-on";
import { Glass } from "@repo/ui/phone/glass";

/** Says the words need more than the room beside Send (`DropWords`). */
export const DropRoomContext = createContext<(tall: boolean) => void>(() => {});

/** Where the bar stands, on a page that draws its own. */
function BarPlace({
  children,
  testID,
}: {
  children: ReactNode;
  testID?: string;
}) {
  return (
    <ScreenBottomEdge
      gap={space[2]}
      rests={size.floatingBarFoot}
      pointerEvents="box-none"
      style={styles.foot}
      testID={testID}
    >
      {children}
    </ScreenBottomEdge>
  );
}

/**
 * Two answers where the words are written, until one is given. As tall as the
 * box with a line in it (`DropFoot`), which takes its place.
 */
export function DropAnswers({ children }: { children: ReactNode }) {
  return (
    <BarPlace>
      <View style={styles.drop} testID="drop">
        <Glass style={styles.glass} />
        <OnBarProvider value="own">
          <View style={styles.row} testID="drop-answers">
            {Children.map(children, (answer) => (
              <View style={styles.answer}>{answer}</View>
            ))}
          </View>
        </OnBarProvider>
      </View>
    </BarPlace>
  );
}

/**
 * The bar's shape where a page is for writing (#9140): the same glass, in the
 * same place, with the well the words are in, and Send. The page draws it
 * itself, since the words have to rise with the keyboard frame by frame and
 * grow over the messages, and the shared bar waits off screen.
 *
 * `over` stands on the row inside the glass: what is being replied to, photos
 * on their way, what is scheduled. `above` stands over the glass, inside the
 * foot, so the page gives it room as it does the bar: what the plus offers
 * to make (#9544). The row's elements never change, so the
 * field is never moved or remounted and keeps its focus (a focused field
 * taken out of its parent loses it on iOS).
 *
 * Words that don't fit beside Send take the whole width, and the buttons
 * stand in a row under them, as ChatGPT's and Claude's boxes do (Paul picked
 * two rows for writing in #7627). Only styles change, so the field keeps its
 * place in the tree.
 *
 * It isn't animated: an animated frame would grow from its top while the box
 * stands on its foot, lifting it off the keyboard until the animation caught
 * up (Paul, 2026-12-19). Its margins pass touches through to what is under
 * them.
 */
export function DropFoot({
  above,
  over,
  start,
  lead,
  tail,
  after,
  asFrapp = false,
  children,
  testID,
}: {
  above?: ReactNode;
  over?: ReactNode;
  /** Before the well: dictation's X, a note's. */
  start?: ReactNode;
  /** Before the words, in their well: a plus, a mark. */
  lead?: ReactNode;
  /** After them: the mic. */
  tail?: ReactNode;
  /** After the well: Send. */
  after?: ReactNode;
  /**
   * Where Frapp is spoken to, or speaks: a solid box in its gold light, in
   * place of the glass and its well.
   */
  asFrapp?: boolean;
  /** What is in the well. */
  children: ReactNode;
  testID?: string;
}) {
  const [tall, setTall] = useState(false);
  const leads = Boolean(start);
  return (
    <BarPlace testID={testID}>
      {/* Always there, so what comes and goes in it never moves the field
          in the tree. Out to the screen's edges, so a row scrolls to them. */}
      <View pointerEvents="box-none" style={styles.above} testID="drop-above">
        {above}
      </View>
      <View style={styles.drop} testID="drop">
        {asFrapp ? (
          <View style={[styles.glass, styles.frapp]} testID="drop-frapp" />
        ) : (
          <Glass style={styles.glass} />
        )}
        <View style={styles.over}>{over}</View>
        <View style={styles.row} testID="drop-row">
          {/* Over the well, which runs under it once the words are tall. */}
          {start ? (
            <View style={styles.onWell} testID="drop-start">
              {start}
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
    </BarPlace>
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
  above: { marginHorizontal: -size.screenInset },
  drop: { paddingHorizontal: BAR_EDGE, paddingBottom: BAR_EDGE },
  glass: { ...StyleSheet.absoluteFill, borderRadius: radius.drop },
  // Halves, whatever their words.
  answer: { flex: 1 },
  // Out to the glass's own edge, so a strip of photos scrolls under its
  // corners and never past them.
  over: {
    marginHorizontal: -BAR_EDGE,
    borderTopLeftRadius: radius.drop,
    borderTopRightRadius: radius.drop,
    overflow: "hidden",
  },
  // The words grow up from the foot, where Send stays.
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
  frapp: {
    ...elevation("askGlow"),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
  },
  wellFrapp: { backgroundColor: color.clear },
});

/**
 * What stands over the words (`DropFoot`'s `over`): a card keeps an even edge
 * from the glass, and a line of words starts where the words under it do.
 */
export const dropParts = StyleSheet.create({
  card: { marginTop: space[2.5], marginHorizontal: space[2.5] },
  line: { marginTop: space[3], marginHorizontal: BAR_EDGE + size.controlInset },
});
