import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWholeWindowForm } from "@repo/ui/web/window-form";
import { PanelBesideContext, useWindowForm } from "./use-window-form";

describe("useWindowForm", () => {
  afterEach(() => vi.unstubAllGlobals());

  const formAt = (width: number, beside: boolean, read = useWindowForm) => {
    vi.stubGlobal("innerWidth", width);
    return renderHook(() => read(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <PanelBesideContext.Provider value={beside}>
          {children}
        </PanelBesideContext.Provider>
      ),
    }).result.current;
  };

  it("reads a wide window as narrow for the page beside Frapp Intelligence (#7997)", () => {
    expect(formAt(1400, false)).toBe("wide");
    expect(formAt(1400, true)).toBe("narrow");
    // Narrower windows keep their own form: the panel is over the page there.
    expect(formAt(900, true)).toBe("narrow");
    expect(formAt(600, true)).toBe("rail");
  });

  it("knows the window's own form, whatever is docked in it (#7674)", () => {
    expect(formAt(1400, true, useWholeWindowForm)).toBe("wide");
    expect(formAt(900, true, useWholeWindowForm)).toBe("narrow");
  });
});
