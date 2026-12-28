import { View } from "react-native";
import { phoneLook } from "../look/phone";
import { roleDotLook } from "./role-dot.look";
import { roleDotDrawn, type RoleDotProps } from "./role-dot.model";

const ui = phoneLook(roleDotLook);

/** A role's color, as the dot before its name. */
export function RoleDot(props: RoleDotProps) {
  const { picks, style } = roleDotDrawn(props);
  const dot = ui("dot", picks);
  return <View {...dot} style={[dot.style, style]} />;
}
