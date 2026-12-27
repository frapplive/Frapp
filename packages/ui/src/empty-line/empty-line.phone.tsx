import { size } from "@repo/theme/phone";
import { Text, View } from "react-native";
import { useOwnInset } from "../edge/edge.phone";
import { phoneLook } from "../look/phone";
import { SkeletonLine } from "../skeleton/skeleton.phone";
import { emptyLineLook } from "./empty-line.look";
import { type EmptyLineProps, NO_WORDS } from "./empty-line.model";

const ui = phoneLook(emptyLineLook);

/**
 * The empty line: one muted line where the rows would be, and at most one
 * quiet action after it. For what is gone, off, offline or not this person's,
 * a picker with nothing to pick, and one quiet section among others. A screen
 * or a list with nothing in it yet is an `EmptyPlace`. Never a card, never a
 * paragraph. Inside a `Group` it reads as the group's only row.
 */
export function EmptyLine({ line, action }: EmptyLineProps) {
  const paddingHorizontal = useOwnInset(size.controlInset);
  const frame = ui("frame");
  return (
    <View {...frame} style={[frame.style, { paddingHorizontal }]}>
      {line === null ? <SkeletonLine /> : null}
      <Text {...ui("line")}>{line ?? NO_WORDS}</Text>
      {line === null ? null : action}
    </View>
  );
}
