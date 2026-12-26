import { BackHandler } from "react-native";
import { act } from "react-test-renderer";
import { vi } from "vitest";

/**
 * Android's back button, over the native stand-in: the handler added last is
 * asked first. Make it before the screen is drawn.
 */
export function androidBack() {
  const held: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  vi.mocked(BackHandler.addEventListener).mockImplementation((_, handler) => {
    held.push(handler);
    return { remove: () => held.splice(held.indexOf(handler), 1) } as never;
  });
  return {
    /** Whether something took the press, so the page doesn't go back. */
    press: () => {
      let taken = false;
      act(() => {
        taken = [...held]
          .reverse()
          .some((handler) => handler({} as never) === true);
      });
      return taken;
    },
  };
}
