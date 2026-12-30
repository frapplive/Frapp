import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "expo-router";
import { GateOpenProvider } from "@repo/hooks/kept-gate";

const ahead = vi.hoisted(() => vi.fn());
vi.mock("@repo/hooks/read-ahead", () => ({ useReadPagesAhead: ahead }));

import { PagesAhead } from "./pages-ahead";

/** Loading every page's list before its tap (#9459). */
describe("PagesAhead", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    vi.clearAllMocks();
  });

  it("waits for the access check, then looks again at each move", () => {
    const draw = (open: boolean) => (
      <GateOpenProvider value={open}>
        <PagesAhead />
      </GateOpenProvider>
    );
    vi.mocked(usePathname).mockReturnValue("/chat");
    act(() => {
      tree = create(draw(false));
    });
    expect(ahead).not.toHaveBeenCalled();

    act(() => tree!.update(draw(true)));
    expect(ahead).toHaveBeenLastCalledWith("/chat");
    vi.mocked(usePathname).mockReturnValue("/directory");
    act(() => tree!.update(draw(true)));
    expect(ahead).toHaveBeenLastCalledWith("/directory");
  });
});
