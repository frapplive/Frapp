import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { profileOpening } from "./profile-records";
import {
  profileAddressProps,
  useProfileOpening,
} from "./use-profile-opening";

/**
 * Your Profile opened from an address (3D7, #7439), as both apps read it:
 * the tab `?open=` names, New's Log hours, and every move said back.
 */
describe("profileAddressProps", () => {
  const props = (query: Record<string, string>) => {
    const write = vi.fn();
    return {
      write,
      ...profileAddressProps((name) => query[name] ?? null, write),
    };
  };

  it("opens the tab the address names, with Log hours for New's mark", () => {
    expect(props({ open: "points" }).opening).toEqual(profileOpening("points"));
    expect(props({ open: "service", new: "1" }).opening.logHours).toBe(true);
    expect(props({}).opening.tab).toBe("about");
  });

  it("writes the tab back as `open`, and drops New's mark once used", () => {
    const { write, onDoor, onLogOpened } = props({ open: "service", new: "1" });
    onDoor("points");
    expect(write).toHaveBeenLastCalledWith({ open: "points" });
    onDoor(null);
    expect(write).toHaveBeenLastCalledWith({ open: null });
    onLogOpened();
    expect(write).toHaveBeenLastCalledWith({ new: null });
  });
});

describe("useProfileOpening", () => {
  it("says a move it makes itself back, so the address names what shows", () => {
    const onDoor = vi.fn();
    const { result, rerender } = renderHook(
      ({ open }: { open: string | null }) =>
        useProfileOpening(profileOpening(open), onDoor),
      { initialProps: { open: "points" as string | null } },
    );
    expect(result.current.tab).toBe("points");
    // The phone shows a running study session (not a pick).
    act(() => result.current.show("hours", "study"));
    expect(onDoor).toHaveBeenLastCalledWith("study");
    // The address follows; a later notice naming Points moves it back.
    rerender({ open: "study" });
    rerender({ open: "points" });
    expect(result.current.tab).toBe("points");
  });
});
