import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import * as Clipboard from "expo-clipboard";
import { selectionHaptic } from "@/lib/haptics";
import { appAlert } from "@/lib/ask";

/** How long a Copy glyph reads "Copied" before it goes back: web's `COPIED_RESET_MS`. */
export const COPIED_RESET_MS = 2000;

/**
 * A Copy glyph's behaviour on the phone, web's `useCopyToClipboard`: write
 * the text, tick a selection haptic, say `announcement` to a screen reader
 * and read `copied` for two seconds. Each press restarts the two seconds,
 * and nothing fires after the component is gone.
 *
 * A refused clipboard leaves `copied` as it was. With `failureDescription`
 * it also says so, in web's words ("Copy failed" and how to copy by hand);
 * without one it stays quiet, as the copy under an Ask answer always has.
 */
export function useCopyToClipboard(
  announcement: string,
  failureDescription?: string,
) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = useCallback(
    (text: string) => {
      void Clipboard.setStringAsync(text).then(
        () => {
          if (!mounted.current) return;
          selectionHaptic();
          AccessibilityInfo.announceForAccessibility(announcement);
          setCopied(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            timer.current = null;
            setCopied(false);
          }, COPIED_RESET_MS);
        },
        () => {
          if (failureDescription && mounted.current) {
            appAlert("Copy failed", failureDescription);
          }
        },
      );
    },
    [announcement, failureDescription],
  );

  return { copied, copy };
}
