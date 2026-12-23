import type { ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { pass, ask, form, address, routerPush, find } = vi.hoisted(() => ({
  pass: ({ children }: { children?: ReactNode }) => children,
  ask: {
    host: null as null | {
      access: string;
      panel: boolean;
      setPanel: (open: boolean) => void;
    },
  },
  form: { now: "wide" as "wide" | "narrow" | "rail" },
  address: { path: "/messages" },
  routerPush: vi.fn(),
  find: {
    onOpenChannel: null as
      null | ((channelId: string, messageId?: string) => void),
  },
}));

vi.mock("./warm-ahead", () => ({ WarmAhead: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => address.path,
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/lib/follow-release-ring", () => ({ useFollowReleaseRing: vi.fn() }));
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
vi.mock("./keep-frame", () => ({ KeepFrame: () => null }));
vi.mock("./bell", () => ({ Bell: () => null }));
vi.mock("./find-dialog", () => ({
  FindDialog: ({
    onOpenChannel,
  }: {
    onOpenChannel: (channelId: string, messageId?: string) => void;
  }) => {
    find.onOpenChannel = onOpenChannel;
    return <div role="dialog" aria-label="Search" />;
  },
}));
vi.mock("./whats-new-host", () => ({
  WhatsNewHost: () => <div role="region" aria-label="What's new" />,
}));
vi.mock("./away-host", () => ({ AwayHostProvider: pass }));
vi.mock("./shell-live", () => ({ ShellLive: pass }));
vi.mock("./sidebar", () => ({
  Sidebar: ({
    onNew,
    newOpen,
    onSearch,
  }: {
    onNew: () => void;
    newOpen: boolean;
    onSearch: () => void;
  }) => (
    <nav aria-label="Sidebar">
      <button type="button" aria-pressed={newOpen} onClick={onNew}>
        New
      </button>
      <button type="button" onClick={onSearch}>
        Search
      </button>
    </nav>
  ),
}));
vi.mock("./use-window-form", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-window-form")>()),
  useWindowForm: () => form.now,
}));
vi.mock("./shell-notices", () => ({
  ShellNotices: () => <div role="region" aria-label="Shell notices" />,
}));

import { useContext } from "react";
import { GateOpenProvider } from "@repo/hooks/kept-gate";
import { FrappShell } from "./frapp-shell";
import { PanelBesideContext } from "./use-window-form";

/** A page that says whether the shell has told it the panel is beside it. */
function BesideProbe() {
  return (
    <section
      aria-label="The page"
      data-beside={String(useContext(PanelBesideContext))}
    />
  );
}

/** The new web shell's frame (3H, #7693): its notices sit over the page. */
describe("FrappShell", () => {
  /** Drawn from the kept copy, the access check still out (#8691). */
  describe("before the access check answers", () => {
    const drawAt = (path: string, open: boolean) => {
      address.path = path;
      return (
        <GateOpenProvider value={open}>
          <FrappShell>
            <section aria-label="The page" />
          </FrappShell>
        </GateOpenProvider>
      );
    };
    const page = () => screen.queryByRole("region", { name: "The page" });
    afterEach(() => {
      address.path = "/messages";
    });

    it.each(["/chat", "/messages", "/events"])("draws %s", (path) => {
      render(drawAt(path, false));
      expect(page()).toBeInTheDocument();
    });

    it("holds a page with no kept copy to its loading shape, then draws it", () => {
      const { rerender } = render(drawAt("/directory", false));
      expect(page()).toBeNull();
      expect(
        screen.getByRole("navigation", { name: "Sidebar" }),
      ).toBeInTheDocument();
      rerender(drawAt("/directory", true));
      expect(page()).toBeInTheDocument();
    });

    it("opens nothing by itself until the check passes", async () => {
      const alone = () => [
        screen.queryByRole("region", { name: "What's new" }),
        screen.queryByRole("region", { name: "Shell notices" }),
      ];
      const { rerender } = render(drawAt("/chat", false));
      // What's new is fetched once it is asked for: give a fetch time to land.
      await act(() => vi.dynamicImportSettled());
      expect(alone()).toEqual([null, null]);
      rerender(drawAt("/chat", true));
      await waitFor(() => expect(alone()).not.toContain(null));
    });
  });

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

  it("docks Frapp Intelligence beside the page, and New opens /new", () => {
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
      "false",
    );
    screen.getByRole("button", { name: "New" }).click();
    expect(setPanel).not.toHaveBeenCalled();
    expect(routerPush).toHaveBeenCalledWith("/new");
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

  it("tells the page the panel is beside it, so it keeps one column (#7997)", () => {
    ask.host = { access: "yes", panel: true, setPanel: vi.fn() };
    const { unmount } = render(
      <FrappShell>
        <BesideProbe />
      </FrappShell>,
    );
    expect(
      screen.getByRole("region", { name: "The page" }).dataset.beside,
    ).toBe("true");
    unmount();
    ask.host = { access: "yes", panel: false, setPanel: vi.fn() };
    render(
      <FrappShell>
        <BesideProbe />
      </FrappShell>,
    );
    expect(
      screen.getByRole("region", { name: "The page" }).dataset.beside,
    ).toBe("false");
    ask.host = null;
  });

  it("closes the panel over the page when the member moves to another page (#7997)", () => {
    const setPanel = vi.fn();
    ask.host = { access: "yes", panel: true, setPanel };
    form.now = "narrow";
    const { rerender } = render(
      <FrappShell>
        <section aria-label="The page" />
      </FrappShell>,
    );
    expect(setPanel).not.toHaveBeenCalled();
    address.path = "/members";
    rerender(
      <FrappShell>
        <section aria-label="The page" />
      </FrappShell>,
    );
    expect(setPanel).toHaveBeenCalledWith(false);
    address.path = "/messages";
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

  it("routes FindDialog onOpenChannel with or without messageId via chatDeepLink", () => {
    routerPush.mockClear();
    find.onOpenChannel = null;
    render(
      <FrappShell>
        <section aria-label="The page" />
      </FrappShell>,
    );
    act(() => {
      screen.getByRole("button", { name: "Search" }).click();
    });
    expect(find.onOpenChannel).not.toBeNull();
    find.onOpenChannel!("ch1", "m1");
    expect(routerPush).toHaveBeenCalledWith("/chat?channel=ch1&message=m1");
    routerPush.mockClear();
    find.onOpenChannel!("ch1");
    expect(routerPush).toHaveBeenCalledWith("/chat?channel=ch1");
  });
});
