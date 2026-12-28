import { size } from "@repo/theme/phone";
import { Text, View } from "react-native";
import { useOwnInset } from "../edge/edge.phone";
import { phoneLook } from "../look/phone";
import { daySectionLook } from "./day-section.look";
import { daySays, type DaySectionProps } from "./day-section.model";

const ui = phoneLook(daySectionLook);

/** One day: its name and date over what is on it, on the line a `Group` starts on. */
export function DaySection({ heading, date, children }: DaySectionProps) {
  const paddingHorizontal = useOwnInset(size.screenInset);
  const line = ui("heading");
  return (
    <View {...ui("section")}>
      <View
        {...line}
        accessible
        accessibilityRole="header"
        accessibilityLabel={daySays({ heading, date })}
        style={[line.style, { alignItems: "baseline", paddingHorizontal }]}
      >
        <Text {...ui("name")}>{heading}</Text>
        {date ? <Text {...ui("after")}>{date}</Text> : null}
      </View>
      {children}
    </View>
  );
}
