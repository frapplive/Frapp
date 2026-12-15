import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { pass, ask, form } = vi.hoisted(() => ({
  pass: ({ children }: { children?: ReactNode }) => children,
  ask: {
    host: null as null | {
      access: string;
      panel: boolean;
      setPanel: (open: boolean) => void;
    },
  },
  form: { now: "wide" as "wide" | "narrow" | "rail" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/x/messages",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../ask/ask-host", () => ({
  AskHost: pass,
  useAskHost: () => ask.host,
}));
vi.mock("../ask/ask-panel", () => ({
  AskPanel: ({ over }: { over: boolean }) => (
    <section aria-label="Frapp Intelligence" data-over={String(over)} />
  ),
}));
vi.mock("../ui/window", () => ({ Window: pass }));
vi.mock("./bell", () => ({ Bell: () => null }));
vi.mock("./find-dialog", () => ({ FindDialog: () => null }));
vi.mock("./new-frapp-notice", () => ({ NewFrappNotice: () => null }));
vi.mock("./whats-new-host", () => ({ WhatsNewHost: () => null }));
vi.mock("./shell-live", () => ({ ShellLive: pass }));
vi.mock("./sidebar", () => ({
  Sidebar: ({ onNew, newOpen }: { onNew: () => void; newOpen: boolean }) => (
    <nav aria-label="Sidebar">
      <button type="button" aria-pressed={newOpen} onClick={onNew}>
        New
      </button>
    </nav>
  ),
}));
vi.mock("./use-window-form", () => ({ useWindowForm: () => form.now }));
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
    expect(
      screen.getByRole("navigation", { name: "Sidebar" }),
    ).toBeInTheDocument();
    // The notices come first, in the same column as the page.
    expect(notices.parentElement).toBe(page.closest("main")?.parentElement);
    expect(
      notices.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("docks Frapp Intelligence beside the page, and New closes it", () => {
    const setPanel = vi.fn();
    ask.host = { access: "yes", panel: true, setPanel };
    render(
      <FrappShell>
        <section aria-label="The page" />
      </FrappShell>,
    );
    const page = screen.getByRole("region", { name: "The page" });
    const beside = screen.getByRole("region", { name: "Frapp Intelligence" });
    expect(page).toBeVisible();
    expect(beside.dataset.over).toBe("false");
    expect(page.closest("main")).toBe(beside.closest("main"));
    expect(screen.getByRole("button", { name: "New" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    screen.getByRole("button", { name: "New" }).click();
    expect(setPanel).toHaveBeenCalledWith(false);
    ask.host = null;
  });

  it("gives the panel the page's room in a narrow window, keeping the page mounted", () => {
    ask.host = { access: "yes", panel: true, setPanel: vi.fn() };
    form.now = "narrow";
    render(
      <FrappShell>
        <section aria-label="The page" />
      </FrappShell>,
    );
    const page = screen.getByRole("region", { name: "The page", hidden: true });
    expect(page.parentElement).toHaveClass("fr:hidden");
    expect(
      screen.getByRole("region", { name: "Frapp Intelligence" }).dataset.over,
    ).toBe("true");
    ask.host = null;
    form.now = "wide";
  });

  it("opens New's page for a member without Frapp Intelligence", () => {
    const setPanel = vi.fn();
    ask.host = { access: "no", panel: false, setPanel };
    render(
      <FrappShell>
        <section aria-label="The page" />
      </FrappShell>,
    );
    screen.getByRole("button", { name: "New" }).click();
    expect(setPanel).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("region", { name: "Frapp Intelligence" }),
    ).toBeNull();
    ask.host = null;
  });
});
