import { StyleSheet, View } from "react-native";
import { useChapterBranding } from "@/lib/chapter-branding";

/**
 * The mark of a row that is about the viewer: the accent-subtle fill behind
 * the whole row with a 2px accent bar on its leading edge
 * (`foundations.md` § Where the accent goes, 7 and 8). Chat draws it on a
 * message that @-mentions the viewer (`components.md` §11); the Directory's
 * standings draw it on the viewer's own row, so their place is found at a
 * glance (#5579). Web's twin is `ADDRESSED_ROW`.
 *
 * An overlay filling its parent, drawn first so the row's content sits over
 * it: the bar takes no layout room, so nothing in the row moves. `pressed`
 * dims it a step, the row's press feedback while it wears the mark.
 */
export function AddressedHighlight({
  pressed = false,
  testID,
}: {
  pressed?: boolean;
  testID?: string;
}) {
  const { accentSubtle, accentPrimary } = useChapterBranding();
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[
        styles.fill,
        { backgroundColor: accentSubtle, borderLeftColor: accentPrimary },
        pressed ? styles.pressed : null,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderLeftWidth: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
