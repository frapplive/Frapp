import { createContext, type ReactNode, useContext } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { size } from "@repo/theme/phone";

/**
 * Whether what is drawn already stands at the screen's inset, because the
 * box around it put it there: a sheet's body does (#8192). A group, a
 * section heading, an empty line and an error card add the 14 pt inset
 * themselves on a screen, and add nothing inside such a box, so every line in
 * a sheet starts at the sheet's one edge whatever it is (`frapp-ui.md` § Edges
 * and heights). A group's own rows start over: a line in one keeps its inset.
 */
export const EdgeTaken = createContext(false);

/** The inset a group, a heading or a card adds: none where it is taken. */
export function useOwnInset(inset: number): number {
  return useContext(EdgeTaken) ? 0 : inset;
}

/**
 * A screen's parts, stood at its inset together. A screen has no inset of its
 * own, so a button, a field or a plain line put straight in one touches the
 * glass, as New type and Start new semester did. In here each part starts on
 * the one line, and a group or a heading adds nothing more.
 */
export function AtInset({
  children,
  style,
}: {
  children: ReactNode;
  /** The gap between them; never an inset. */
  style?: StyleProp<ViewStyle>;
}) {
  const paddingHorizontal = useOwnInset(size.screenInset);
  return (
    <EdgeTaken.Provider value>
      <View style={[style, { paddingHorizontal }]}>{children}</View>
    </EdgeTaken.Provider>
  );
}
