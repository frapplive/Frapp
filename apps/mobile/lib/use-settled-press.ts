import { useCallback, useLayoutEffect, useRef } from "react";
import { Keyboard, Platform } from "react-native";

const SETTLE_MS = 50;

export function useSettledPress(press: () => void): () => void {
  const latest = useRef(press);
  useLayoutEffect(() => {
    latest.current = press;
  }, [press]);
  const waiting = useRef(false);
  return useCallback(() => {
    if (Platform.OS !== "ios" || !Keyboard.isVisible()) {
      latest.current();
      return;
    }
    if (waiting.current) return;
    waiting.current = true;
    setTimeout(() => {
      waiting.current = false;
      latest.current();
    }, SETTLE_MS);
  }, []);
}
