import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { releaseLineLook } from "./release-line.look";
import {
  FRESH,
  releaseLineDrawn,
  type ReleaseLineProps,
} from "./release-line.model";

const ui = phoneLook(releaseLineLook);

/** One change in What's new, one thing to a screen reader. */
export function ReleaseLine(props: ReleaseLineProps) {
  const { change, fresh } = props;
  const { where, on, ink } = releaseLineDrawn(props);
  return (
    <View
      {...ui("frame", { on })}
      accessible
      accessibilityLabel={`${fresh ? FRESH : ""}${where}. ${change.line}`}
    >
      <Text {...ui("place")}>{where}</Text>
      <Text {...ui("says", { ink })}>{change.line}</Text>
    </View>
  );
}
