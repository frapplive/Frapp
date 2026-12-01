import { vi } from "vitest";
import { MENU_IN_PLACE_QUERY } from "@/components/ui/menu-drill";

/**
 * Makes `window.matchMedia` answer as a 375px phone does for the menus'
 * breakpoint (`MENU_IN_PLACE_QUERY`), so a submenu opens in place. It
 * replaces `tests/setup.ts`'s stand-in, which matches nothing. Undo it with
 * `vi.unstubAllGlobals()`.
 */
export function stubPhoneWidth() {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: query === MENU_IN_PLACE_QUERY,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}
