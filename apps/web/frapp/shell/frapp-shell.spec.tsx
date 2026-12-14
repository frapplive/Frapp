import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { pass } = vi.hoisted(() => ({
  pass: ({ children }: { children?: ReactNode }) => children,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/x/messages",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../ask/ask-host", () => ({ AskHost: pass }));
vi.mock("../ui/window", () => ({ Window: pass }));
vi.mock("./bell", () => ({ Bell: () => null }));
vi.mock("./find-dialog", () => ({ FindDialog: () => null }));
vi.mock("./new-frapp-notice", () => ({ NewFrappNotice: () => null }));
vi.mock("./whats-new-host", () => ({ WhatsNewHost: () => null }));
vi.mock("./shell-live", () => ({ ShellLive: pass }));
vi.mock("./sidebar", () => ({ Sidebar: () => <nav aria-label="Sidebar" /> }));
vi.mock("./use-window-form", () => ({ useWindowForm: () => "wide" }));
vi.mock("./shell-notices", () => ({
  ShellNotices: () => <div role="region" aria-label="Shell notices" />,
}));

import { FrappShell } from "./frapp-shell";

/** The new web shell's frame (3H, #7693): its notices sit over the page. */
describe("FrappShell", () => {
  it("draws the shell's notices over the page, beside the sidebar", () => {
    render(
      <FrappShell>
        <section aria-label="The page" />
      </FrappShell>,
    );
    const notices = screen.getByRole("region", { name: "Shell notices" });
    const page = screen.getByRole("region", { name: "The page" });
    expect(screen.getByRole("navigation", { name: "Sidebar" })).toBeInTheDocument();
    // The notices come first, in the same column as the page.
    expect(notices.parentElement).toBe(page.closest("main")?.parentElement);
    expect(
      notices.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
