import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeInLeft,
  FadeInRight,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { weekdayColumns } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  useWallCalendar,
  type CalendarDrawn,
  type WallCell,
  type WallPage,
} from "@repo/hooks";
import { paper } from "@repo/theme/paper";
import {
  curve,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { Wall, WallDay, WallWeek } from "@repo/ui/phone/wall";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import {
  createSwipeClaim,
  SwipeClaimProvider,
  useGuardedBySwipe,
} from "@repo/ui/phone/swipe-claim";
import { pressTag } from "@repo/ui/phone/press-name";
import { useUi } from "@repo/ui/phone/around";

import { useScrollLock } from "@repo/ui/phone/scroll-lock";
import { Symbol } from "@repo/ui/phone/symbol";

const WEEKDAY_LETTERS = weekdayColumns().map(({ letter }) => letter);

/** A day's height until one has been measured. */
const DAY = space[12];
/** How far a finger goes sideways before the page turns under it. */
const TURNS = space[3];
/** How far down it goes on the pull before the month follows. */
const PULLS = space[1];
/** Points a second at which a flick settles it, wherever it was let go. */
const FLICK = 300;

const OPENS = {
  duration: motion.context.duration,
  easing: Easing.bezier(...curve[motion.context.curve]),
};

/**
 * The calendar on the wall, atop Calendar (#9143): this week, or the month
 * once it is pulled down or its pull is pressed, as Apple's and Google's
 * calendars open theirs. A swipe across the days turns the page. Which page it
 * is on and the day picked are `useWallPage`'s.
 */
export function WallCalendar({
  data,
  now,
  wall,
  day,
  aside,
}: {
  data: CalendarDrawn;
  now: Date;
  wall: WallPage;
  /** The day picked, or today. */
  day: string;
  /** Beside Today on its band: what it shows, and what is on it. */
  aside?: ReactNode;
}) {
  const { title, weeks } = useWallCalendar(data, now, { page: wall.page, day });
  const { reduceMotion } = useUi();
  const lockScroll = useScrollLock();
  const [row, setRow] = useState<number>(DAY);
  const at = weeks.findIndex(({ shown }) => shown);
  const more = (weeks.length - 1) * row;

  // 0 is one week, 1 the month.
  const pulled = useSharedValue(wall.open ? 1 : 0);
  const from = useSharedValue(0);
  const { open, setOpen } = wall;
  useEffect(() => {
    const to = open ? 1 : 0;
    pulled.set(reduceMotion ? to : withTiming(to, OPENS));
  }, [open, pulled, reduceMotion]);
  const box = useAnimatedStyle(() => ({ height: row + more * pulled.get() }));
  const page = useAnimatedStyle(() => ({
    transform: [{ translateY: -at * row * (1 - pulled.get()) }],
  }));

  const pull = useMemo(() => {
    const settle = (to: number) => {
      "worklet";
      pulled.set(reduceMotion ? to : withTiming(to, OPENS));
      scheduleOnRN(setOpen, to === 1);
    };
    return Gesture.Pan()
      .activeOffsetY([-PULLS, PULLS])
      .onStart(() => {
        from.set(pulled.get());
        scheduleOnRN(lockScroll, true);
      })
      .onUpdate(({ translationY }) => {
        pulled.set(
          Math.min(
            1,
            Math.max(0, from.get() + translationY / Math.max(more, 1)),
          ),
        );
      })
      .onEnd(({ velocityY }) => {
        settle(
          Math.abs(velocityY) > FLICK
            ? velocityY > 0
              ? 1
              : 0
            : pulled.get() > 0.5
              ? 1
              : 0,
        );
      })
      .onFinalize(() => scheduleOnRN(lockScroll, false));
  }, [from, lockScroll, more, pulled, reduceMotion, setOpen]);

  // A page comes in from the side it was turned from.
  const [turned, setTurned] = useState({ count: 0, by: 1 });
  const move = (by: 1 | -1, go: () => void) => {
    setTurned(({ count }) => ({ count: count + 1, by }));
    go();
  };
  const turn = (by: 1 | -1) => move(by, () => wall.turn(by));
  const comes = turned.by > 0 ? FadeInRight : FadeInLeft;
  const [claim] = useState(createSwipeClaim);
  const swipe = Gesture.Pan()
    .activeOffsetX([-TURNS, TURNS])
    .failOffsetY([-TURNS, TURNS])
    .runOnJS(true)
    .onBegin(() => claim.begin())
    .onStart(() => claim.claim())
    .onEnd(({ translationX }, done) => {
      if (done) turn(translationX < 0 ? 1 : -1);
    })
    .onFinalize(() => claim.release());

  return (
    <View style={styles.wall}>
      <Wall
        month={title}
        aside={
          <>
            {wall.toToday ? (
              <Pressable
                {...pressTag("Calendar today")}
                accessibilityRole="button"
                onPress={wall.toToday}
                style={({ pressed }) => [
                  styles.toToday,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.todayWords}>{CALENDAR_WORDS.today}</Text>
              </Pressable>
            ) : null}
            {aside}
          </>
        }
        letters={WEEKDAY_LETTERS}
        foot={
          <View style={styles.foot}>
            <Arrow
              symbol="back"
              label={
                open
                  ? CALENDAR_WORDS.previousMonth
                  : CALENDAR_WORDS.previousWeek
              }
              onPress={() => turn(-1)}
            />
            <GestureDetector gesture={pull}>
              <Pressable
                {...pressTag("Calendar pull")}
                accessibilityRole="button"
                accessibilityLabel={
                  open ? CALENDAR_WORDS.closeMonth : CALENDAR_WORDS.openMonth
                }
                accessibilityState={{ expanded: open }}
                onPress={() => setOpen(!open)}
                style={styles.pull}
              >
                <View style={styles.grip} />
              </Pressable>
            </GestureDetector>
            <Arrow
              symbol="open"
              label={open ? CALENDAR_WORDS.nextMonth : CALENDAR_WORDS.nextWeek}
              onPress={() => turn(1)}
            />
          </View>
        }
      >
        <SwipeClaimProvider value={claim}>
          <GestureDetector gesture={swipe}>
            <Animated.View collapsable={false} style={[styles.days, box]}>
              <Animated.View
                key={turned.count}
                entering={
                  turned.count === 0 || reduceMotion
                    ? undefined
                    : comes.duration(motion.standard.duration)
                }
              >
                <Animated.View style={page}>
                  {weeks.map(({ shown, days }) => (
                    <View
                      key={days[0]!.day}
                      collapsable={false}
                      onLayout={
                        shown
                          ? ({ nativeEvent }) =>
                              setRow(nativeEvent.layout.height)
                          : undefined
                      }
                      accessibilityElementsHidden={!open && !shown}
                      importantForAccessibility={
                        open || shown ? "auto" : "no-hide-descendants"
                      }
                    >
                      <WallWeek>
                        {days.map((cell) => (
                          <Day
                            key={cell.day}
                            cell={cell}
                            month={open}
                            onPick={wall.pick}
                          />
                        ))}
                      </WallWeek>
                    </View>
                  ))}
                </Animated.View>
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        </SwipeClaimProvider>
      </Wall>
    </View>
  );
}

function Day({
  cell,
  month,
  onPick,
}: {
  cell: WallCell;
  /** The whole month shows, so a day either side of it is a quieter one. */
  month: boolean;
  onPick: (day: string) => void;
}) {
  const press = useGuardedBySwipe(() => {
    selectionHaptic();
    onPick(cell.day);
  });
  return (
    <Pressable
      {...pressTag("Calendar day")}
      accessibilityRole="button"
      accessibilityLabel={cell.label}
      accessibilityState={{ selected: cell.picked }}
      onPress={press}
      style={({ pressed }) => [styles.day, pressed && styles.pressed]}
    >
      <WallDay
        number={cell.number}
        dots={cell.dots}
        outside={month && cell.outside}
        today={cell.today}
        picked={cell.picked}
      />
    </Pressable>
  );
}

function Arrow({
  symbol,
  label,
  onPress,
}: {
  symbol: "back" | "open";
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
    >
      <Symbol name={symbol} tint={paper.inkLight} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wall: { paddingHorizontal: size.screenInset },
  days: { overflow: "hidden" },
  day: { flex: 1 },
  pressed: { opacity: opacity.pressed },
  toToday: {
    minHeight: size.touch,
    justifyContent: "center",
    paddingHorizontal: space[2],
  },
  todayWords: { ...text("body", "semibold"), color: paper.inkLight },
  // Its presses come down over the sheet's own edge.
  foot: { flexDirection: "row", marginBottom: -space[2] },
  arrow: {
    width: size.touch,
    height: size.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  pull: {
    flex: 1,
    height: size.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  grip: {
    width: space[8],
    height: space[1],
    borderRadius: radius.full,
    backgroundColor: paper.inkLightMuted,
  },
});
