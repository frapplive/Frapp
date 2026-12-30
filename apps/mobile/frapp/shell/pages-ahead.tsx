import { usePathname } from "expo-router";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { useReadPagesAhead } from "@repo/hooks/read-ahead";

/**
 * Loads every page's list before anyone taps it (Paul, 2026-12-30, #9459), as
 * web's shell does and by the same rules (`useReadPagesAhead`): once the
 * first screen has settled, one at a time, and only the old ones. It waits
 * for the access check, and draws nothing.
 */
export function PagesAhead() {
  return useGateOpen() ? <ReadAhead /> : null;
}

function ReadAhead() {
  useReadPagesAhead(usePathname());
  return null;
}
