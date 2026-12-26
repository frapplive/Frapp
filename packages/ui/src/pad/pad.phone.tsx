import { Text, View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { TickBox } from "../box/box.phone";
import { phoneLook } from "../look/phone";
import { padLook } from "./pad.look";
import {
  STITCH_WIDTH,
  STITCHES,
  type PadHeadingProps,
  type PadLineProps,
  type PadProps,
} from "./pad.model";

const ui = phoneLook(padLook);

/** A pad of yellow paper, with `PadHeading`s and `PadLine`s on its page. */
export function Pad({ children }: PadProps) {
  return (
    <View {...ui("frame")}>
      <View {...ui("far")} />
      <View {...ui("under")} />
      <View {...ui("card")}>
        <View {...ui("band")}>
          <View {...ui("seam")}>
            <Svg {...ui("stitch")}>
              <Line
                x2="100%"
                y1="60%"
                y2="60%"
                strokeWidth={STITCH_WIDTH}
                strokeDasharray={STITCHES}
                {...ui("thread")}
              />
            </Svg>
          </View>
        </View>
        <View {...ui("page")}>
          <View {...ui("margin")} />
          {children}
        </View>
      </View>
    </View>
  );
}

export function PadHeading({ children, count, late }: PadHeadingProps) {
  return (
    <View {...ui("heading")}>
      <Text
        {...ui("headingWord", { line: late ? "late" : undefined })}
        accessibilityRole="header"
      >
        {children}
        {count ? "  " : null}
        {count ? <Text {...ui("headingCount")}>{count}</Text> : null}
      </Text>
    </View>
  );
}

/** One thing on the pad. What a press does, and a tick, is the caller's. */
export function PadLine({ title, when, late, box, current }: PadLineProps) {
  const at = current ? "current" : undefined;
  return (
    <View {...ui("row", { at })}>
      <View {...ui("box")}>
        <TickBox state={box} />
      </View>
      <View {...ui("words")}>
        <Text
          {...ui("title", { state: box === "done" ? "done" : undefined })}
          numberOfLines={2}
        >
          {title}
        </Text>
        {when ? (
          <Text
            {...ui("when", { line: late ? "late" : undefined, at })}
            numberOfLines={2}
          >
            {when}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** What shows the rest of a heading's lines. */
export function PadMore({ children }: { children: string }) {
  return <Text {...ui("more")}>{children}</Text>;
}
