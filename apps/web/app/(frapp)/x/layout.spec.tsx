import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/frapp/frapp.css", () => ({}));
const wrap = vi.hoisted(
  () => (id: string) =>
    function Wrapper({ children }: { children: ReactNode }) {
      return <div data-testid={id}>{children}</div>;
    },
);
vi.mock("@/frapp/root/frapp-root", () => ({ FrappRoot: wrap("root") }));
vi.mock("@/frapp/preview-gate", () => ({ PreviewGate: wrap("preview-gate") }));
vi.mock("@/frapp/gate/app-gate", () => ({ AppGate: wrap("app-gate") }));
vi.mock("@/frapp/shell/frapp-shell", () => ({ FrappShell: wrap("shell") }));
const runtime = vi.hoisted(() => ({ linkFor: undefined as unknown }));
vi.mock("@/lib/desktop/desktop-runtime", () => ({
  DesktopRuntime: ({ linkFor }: { linkFor?: unknown }) => {
    runtime.linkFor = linkFor;
    return <span data-testid="desktop-runtime" />;
  },
}));

import { entryAddress } from "@/frapp/shell/bell";
import NewFrappLayout from "./layout";

/**
 * The new tree's acceptance line (#6447): an account that hasn't agreed to
 * the Terms or has no access sees no page, and no shell either, because the
 * shell's bell and channel list are member data. So the shell sits inside
 * both gates, which sit inside the new tree's own root.
 */
describe("the new Frapp's layout", () => {
  it("puts the shell and the page behind the preview gate and the app gate", () => {
    render(
      <NewFrappLayout>
        <p data-testid="page" />
      </NewFrappLayout>,
    );
    const chain = ["root", "preview-gate", "app-gate", "shell", "page"];
    for (let i = 1; i < chain.length; i += 1) {
      expect(
        screen
          .getByTestId(chain[i - 1]!)
          .contains(screen.getByTestId(chain[i]!)),
      ).toBe(true);
    }
  });

  it("runs the desktop app's runtime beside the app gate, so a Terms page or a chapter switch never stops it (#6723)", () => {
    render(
      <NewFrappLayout>
        <p data-testid="page" />
      </NewFrappLayout>,
    );
    const desktop = screen.getByTestId("desktop-runtime");
    expect(screen.getByTestId("preview-gate").contains(desktop)).toBe(true);
    expect(screen.getByTestId("app-gate").contains(desktop)).toBe(false);
    // A click opens what the new bell's entry opens, not today's address.
    expect(runtime.linkFor).toBe(entryAddress);
  });
});
