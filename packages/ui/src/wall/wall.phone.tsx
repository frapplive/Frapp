import type { ReactNode } from "react";
import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { wallLook } from "./wall.look";
import {
  RING,
  wallDayPicks,
  type WallDayProps,
  type WallProps,
} from "./wall.model";

const ui = phoneLook(wallLook);

/** A month on the wall. What a press on a day does is the caller's. */
export function Wall({
  month,
  today,
  aside,
  letters,
  foot,
  size,
  children,
}: WallProps) {
  return (
    <View {...ui("frame")}>
      <View {...ui("far")} />
      <View {...ui("under")} />
      <View {...ui("card")}>
        <View {...ui("band", { size })}>
          <Text
            accessibilityRole="header"
            adjustsFontSizeToFit
            numberOfLines={1}
            {...ui("month", { size })}
          >
            {month}
          </Text>
          {today}
          {aside}
        </View>
        <View {...ui("sheet")}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            {...ui("letters")}
          >
            {letters.map((letter, at) => (
              <Text key={at} {...ui("letter")}>
                {letter}
              </Text>
            ))}
          </View>
          {children}
          {foot}
        </View>
      </View>
    </View>
  );
}

/** Seven days, side by side. */
export function WallWeek({ children }: { children: ReactNode }) {
  return <View {...ui("week")}>{children}</View>;
}

/** One day: its number, the ring, and its dots. */
export function WallDay(props: WallDayProps) {
  const { number, dots, picked } = props;
  return (
    <View {...ui("day")}>
      <View {...ui("number")}>
        {picked ? (
          <View {...ui("ring")}>
            <Svg
              viewBox={RING.view}
              preserveAspectRatio="none"
              width="100%"
              height="100%"
            >
              <Path
                d={RING.line}
                fill="none"
                strokeWidth={RING.width}
                strokeLinecap="round"
                {...ui("ringLine")}
              />
            </Svg>
          </View>
        ) : null}
        <Text {...ui("digits", wallDayPicks(props))}>{number}</Text>
      </View>
      <View {...ui("dots")}>
        {dots.map((dot, at) => (
          <View key={at} {...ui("dot", { dot })} />
        ))}
      </View>
    </View>
  );
}
