import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import type { ShapeSetName } from "@repo/theme/tokens";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));

import { SHAPE_STORAGE_KEY, shapeCss, ShapeStyle, useShape } from "./shape";

// Density, a member's own setting (#7947; corners and spacing until then, #6720).
const require = createRequire(import.meta.url);
const THEME_CSS = readFileSync(
  require.resolve("@repo/theme/frapp.css"),
  "utf8",
);

describe("shapeCss", () => {
  it("writes nothing for Soft, the tokens as they are", () => {
    expect(shapeCss("soft")).toBe("");
  });

  it("writes the set's spacing over the stylesheet's own variables, and no corner", () => {
    const css = shapeCss("balanced");
    expect(css).not.toContain("--fr-radius-");
    expect(css).toContain("--fr-spacing-window-inset: 8px;");
    expect(css).toContain("--fr-spacing-pane-pad: 24px;");
  });

  it("names only variables the theme declares", () => {
    const css = shapeCss("crisp");
    const names = [...css.matchAll(/--fr-([a-z-]+):/g)].map(
      (match) => match[1],
    );
    expect(names.length).toBe(4);
    for (const name of names) {
      // The theme declares `--spacing-pane-pad`; the new tree's `fr` prefix makes
      // it `--fr-spacing-pane-pad` in the built stylesheet.
      expect(THEME_CSS).toContain(`--${name}:`);
    }
  });
});

describe("the member's set on web", () => {
  /** What the account holds, as the fake API answers and saves it. */
  let account: { shape: ShapeSetName };
  let failSave: boolean;
  const GET = vi.fn(async () => ({ data: { ...account } }));
  const PATCH = vi.fn(async (_path: string, init: { body: object }) => {
    if (failSave) return { error: { message: "no" } };
    account = { ...account, ...init.body };
    return { data: { ...account } };
  });
  let choose: (next: ShapeSetName) => void;

  function Picker() {
    choose = useShape()[1];
    return null;
  }

  function draw() {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queries}>
        <FrappClientProvider client={{ GET, PATCH } as never}>
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    );
    return render(
      <>
        <ShapeStyle />
        <Picker />
      </>,
      { wrapper },
    );
  }
  const style = (container: HTMLElement) =>
    container.querySelector("style[data-shape]")?.textContent ?? "";

  beforeEach(() => {
    account = { shape: "soft" };
    failSave = false;
    window.localStorage.removeItem(SHAPE_STORAGE_KEY);
    GET.mockClear();
    PATCH.mockClear();
    toast.mockReset();
  });
  afterEach(() => window.localStorage.removeItem(SHAPE_STORAGE_KEY));

  it("reads no settings where nobody may be signed in, and draws this browser's copy", async () => {
    // The public pages (#7422): a 401 here would go to the rejected-session
    // check on a page a prospect opened with no account.
    window.localStorage.setItem(SHAPE_STORAGE_KEY, "crisp");
    const queries = new QueryClient();
    const { container } = render(
      <QueryClientProvider client={queries}>
        <FrappClientProvider client={{ GET, PATCH } as never}>
          <ShapeStyle account={false} />
        </FrappClientProvider>
      </QueryClientProvider>,
    );
    await act(async () => {});
    expect(GET).not.toHaveBeenCalled();
    expect(style(container)).toBe(shapeCss("crisp"));
  });

  it("draws this browser's copy first, so a tighter set doesn't flash Soft", () => {
    window.localStorage.setItem(SHAPE_STORAGE_KEY, "crisp");
    account = { shape: "crisp" };
    const { container } = draw();
    // Before the settings read has answered.
    expect(style(container)).toContain("--fr-spacing-pane-pad: 20px;");
  });

  it("lets the account's set beat the copy, and rewrites the copy", async () => {
    window.localStorage.setItem(SHAPE_STORAGE_KEY, "crisp");
    account = { shape: "balanced" };
    const { container } = draw();
    await waitFor(() =>
      expect(style(container)).toContain("--fr-spacing-pane-pad: 24px;"),
    );
    await waitFor(() =>
      expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("balanced"),
    );
  });

  it("draws the account's set even when the copy can't be rewritten", async () => {
    window.localStorage.setItem(SHAPE_STORAGE_KEY, "crisp");
    account = { shape: "balanced" };
    // A full or refused store: the old copy stays readable.
    const refuse = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("quota");
      });
    try {
      const { container } = draw();
      await waitFor(() =>
        expect(style(container)).toContain("--fr-spacing-pane-pad: 24px;"),
      );
      expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("crisp");
    } finally {
      refuse.mockRestore();
    }
  });

  it("leaves the copy alone when another tab writes it, so two tabs never overwrite each other", async () => {
    account = { shape: "balanced" };
    const { container } = draw();
    await waitFor(() =>
      expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("balanced"),
    );
    // Another tab saved Crisp: this tab's settings read is still Balanced.
    act(() => {
      window.localStorage.setItem(SHAPE_STORAGE_KEY, "crisp");
      window.dispatchEvent(
        new StorageEvent("storage", { key: SHAPE_STORAGE_KEY }),
      );
    });
    await act(async () => {
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("crisp");
    expect(style(container)).toContain("--fr-spacing-pane-pad: 24px;");
  });

  it("draws Soft over a tighter copy once the account says Soft", async () => {
    window.localStorage.setItem(SHAPE_STORAGE_KEY, "crisp");
    const { container } = draw();
    await waitFor(() => expect(style(container)).toBe(""));
    expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("soft");
  });

  it("reads what the preview's switch kept on this device as Soft", () => {
    window.localStorage.setItem(
      SHAPE_STORAGE_KEY,
      '{"set":"tighter","roundControls":false}',
    );
    const { container } = draw();
    expect(style(container)).toBe("");
  });

  it("saves a pick to the account and redraws at once", async () => {
    const { container } = draw();
    await waitFor(() => expect(GET).toHaveBeenCalled());
    await waitFor(() =>
      expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("soft"),
    );
    act(() => choose("crisp"));
    await waitFor(() =>
      expect(style(container)).toContain("--fr-spacing-pane-pad: 20px;"),
    );
    await waitFor(() =>
      expect(PATCH).toHaveBeenCalledWith("/v1/settings", {
        body: { shape: "crisp" },
      }),
    );
    await waitFor(() =>
      expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("crisp"),
    );
    expect(toast).not.toHaveBeenCalled();
  });

  it("takes a pick back, copy included, when the save fails, and says so", async () => {
    account = { shape: "balanced" };
    failSave = true;
    const { container } = draw();
    await waitFor(() =>
      expect(style(container)).toContain("--fr-spacing-pane-pad: 24px;"),
    );
    act(() => choose("crisp"));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "That didn't save.",
        }),
      ),
    );
    await waitFor(() =>
      expect(style(container)).toContain("--fr-spacing-pane-pad: 24px;"),
    );
    await waitFor(() =>
      expect(window.localStorage.getItem(SHAPE_STORAGE_KEY)).toBe("balanced"),
    );
  });
});
