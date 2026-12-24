import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * Says a line to a screen reader as it appears or changes its words, once
 * (#6682). By hand, because iOS has no live region: what uses this leaves
 * Android's off, so TalkBack doesn't say it twice. A line already standing
 * when the screen opens isn't read out unasked.
 */
export function useSays(line: string | null): void {
  const said = useRef(line);
  useEffect(() => {
    if (line === said.current) return;
    said.current = line;
    // Queued, so the errors one submit shows are each heard: on iPhone a
    // plain announcement cuts off the one before it. Android has no such
    // option and takes it as a plain announcement.
    if (line) {
      AccessibilityInfo.announceForAccessibilityWithOptions(line, {
        queue: true,
      });
    }
  }, [line]);
}
