import { space } from "@repo/theme/phone";
import { StyleSheet, View } from "react-native";
import { chapterLook, colorsOf } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { editBadgeLook } from "./edit-badge.look";
import type { EditBadgeProps } from "./edit-badge.model";

const useLook = chapterLook(editBadgeLook);

/**
 * The pencil on the corner of a picture a press changes. It goes inside that
 * press, which says what it does and is what the corner is measured from.
 */
export function EditBadge({ as }: EditBadgeProps) {
  const ui = useLook();
  const frame = ui("frame", { as });
  return (
    <View {...frame} style={[frame.style, corners[as]]}>
      <Symbol name="edit" size="small" tint={colorsOf(frame).color} />
    </View>
  );
}

const corners = StyleSheet.create({
  accent: { right: 0, bottom: 0 },
  paper: { right: -space[1.5], bottom: -space[1.5] },
});
