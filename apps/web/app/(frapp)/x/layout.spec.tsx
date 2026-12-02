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
});
