import { createContext, useContext } from "react";
import type { ScrollView } from "react-native";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";

/** A screen's scroll view, for what is dragged on it to scroll near an edge. */
export interface DragScroll {
  view: AnimatedRef<ScrollView>;
  /** How far it is scrolled. */
  y: SharedValue<number>;
  /** What covers its top and its foot: the clock, and the phone's bar. */
  top: number;
  bottom: number;
}

const DragScrollContext = createContext<DragScroll | null>(null);
export const DragScrollProvider = DragScrollContext.Provider;
/** `null` outside a screen: nothing scrolls there. */
export const useDragScroll = () => useContext(DragScrollContext);
