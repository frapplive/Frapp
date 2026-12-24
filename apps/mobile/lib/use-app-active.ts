import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

function subscribe(onChange: () => void): () => void {
  const subscription = AppState.addEventListener("change", onChange);
  return () => subscription.remove();
}

function isActive(): boolean {
  return AppState.currentState === "active";
}

/** True while the app is in the foreground. */
export function useAppActive(): boolean {
  return useSyncExternalStore(subscribe, isActive, isActive);
}
