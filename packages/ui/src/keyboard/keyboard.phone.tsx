import { type ComponentType, createContext, useContext } from "react";
import { View, type ViewProps } from "react-native";
import { type SharedValue, useSharedValue } from "react-native-reanimated";

export type KeyboardRoom = {
  up: boolean;
  /** How tall it is now, frame by frame: 0 while it is down. */
  height: SharedValue<number>;
};

/**
 * The phone's keyboard, for what stands on it. The app hands it down
 * (`FrappUi`), because following it takes a native module that Expo Go
 * doesn't have, and only the app knows where it runs.
 */
export type Keyboard = {
  useRoom: () => KeyboardRoom;
  /** Holds what the keyboard would cover, and lifts it clear. */
  Area: ComponentType<ViewProps>;
};

/** Outside `FrappUi` no keyboard ever comes up. */
export const KeyboardContext = createContext<Keyboard>({
  useRoom: () => ({ up: false, height: useSharedValue(0) }),
  Area: View,
});

export function useKeyboardRoom(): KeyboardRoom {
  const { useRoom } = useContext(KeyboardContext);
  return useRoom();
}

/** Keeps `children` over the keyboard. */
export function OverKeyboard(props: ViewProps) {
  const { Area } = useContext(KeyboardContext);
  return <Area {...props} />;
}
