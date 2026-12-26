import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { pointsLook } from "./points.look";
import type { PointProps, PointsProps } from "./points.model";

const ui = phoneLook(pointsLook);

/** What happened, a line each. */
export function Points({ children }: PointsProps) {
  return <View {...ui("frame")}>{children}</View>;
}

export function Point({ words }: PointProps<ReturnType<typeof ui>>) {
  return (
    <View {...ui("point")}>
      <View {...ui("mark")}>
        <View {...ui("dot")} />
      </View>
      <View {...ui("said")}>
        {typeof words === "string" ? (
          <Text {...ui("words")}>{words}</Text>
        ) : (
          words(ui("words"))
        )}
      </View>
    </View>
  );
}
