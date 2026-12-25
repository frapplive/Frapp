import { Text, View } from "react-native";
import Svg, { Line } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { flyerLook } from "./flyer.look";
import { HOLES, tabsOf, type FlyerProps } from "./flyer.model";

const ui = phoneLook(flyerLook);

/**
 * Something anyone may take, as a flyer. What a press does is the caller's,
 * whose own press for taking it lies over the tabs.
 */
export function Flyer({ title, line, tab, held, size, lean }: FlyerProps) {
  return (
    <View {...ui("frame", { size, lean })}>
      <View {...ui("words", { size })}>
        <Text {...ui("title", { size })} numberOfLines={3}>
          {title}
        </Text>
        {line ? (
          <Text {...ui("line")} numberOfLines={3}>
            {line}
          </Text>
        ) : null}
      </View>
      {tab ? (
        <>
          <View {...ui("tear")}>
            <Svg {...ui("cut")}>
              <Line
                x2="100%"
                y1="50%"
                y2="50%"
                strokeWidth={2}
                strokeDasharray={HOLES}
                {...ui("holes")}
              />
            </Svg>
          </View>
          <View {...ui("tabs", { size, state: held ? "held" : undefined })}>
            {Array.from({ length: tabsOf(size) }, (_, at) => (
              <View key={at} {...ui("tab", { at: at ? undefined : "first" })}>
                {/* A tab is one size, so its word is fitted to it. */}
                <Text
                  {...ui("word", { size })}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {tab}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}
