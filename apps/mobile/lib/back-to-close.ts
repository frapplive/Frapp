import { useContext, useEffect } from "react";
import { BackHandler, Platform } from "react-native";
import { NavigationContext } from "expo-router/react-navigation";

/**
 * While `open`, Android's back button calls `close` and goes no further: a
 * step of a flow (the founder's open screen, Add your chapter over Find)
 * goes back a step rather than the navigator popping the flow from under it.
 * Only for the screen in front: a screen that stays mounted under a pushed
 * one (Find your chapter under `/found`) leaves the press to the screen
 * over it, since `BackHandler` itself knows nothing of screens.
 * Nothing is held while it is closed, nor on web, where there is no
 * hardware back and react-native-web's `BackHandler` only logs an error.
 * The new tree's sheets and menus hold back through their layer
 * (`frapp/ui/layer.tsx`).
 */
export function useBackToClose(open: boolean, close: () => void): void {
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    if (!open || Platform.OS === "web") return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (navigation && !navigation.isFocused()) return false;
        close();
        return true;
      },
    );
    return () => subscription.remove();
  }, [open, close, navigation]);
}
