import type { ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Pane } from "../ui/pane";

interface PaneProps {
  back: { to: string } | null;
  onClose: () => void;
}

const { pass, ask, form, address, routerPush, find } = vi.hoisted(() => ({
  pass: ({ children }: { children?: ReactNode }) => children,
  ask: {
    access: "yes" as "yes" | "no" | "unknown",
    chapterId: "chapter-1",
    threads: {
      startThread: () => "k1",
      openThread: (row: { key: string }) => row.key,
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
vi.mock("./page-views", () => ({ PageAtAddress: pass }));
vi.mock("next/navigation", () => ({
  usePathname: () => address.path,
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useActiveChapterId: () => ask.chapterId,
  useAskThreads: () => ask.threads,
}));
vi.mock("@/lib/follow-release-ring", () => ({ useFollowReleaseRing: vi.fn() }));
vi.mock("../ask/ask-host", () => ({
  AskHost: pass,
  useAskHost: () => ({ access: ask.access }),
}));
vi.mock("../ask/ask-panel", () => ({
  AskPanel: ({ view, back }: Pick<PaneProps, "back"> & { view: object }) => (
    <section
      aria-label="Frapp Intelligence"
      data-view={JSON.stringify(view)}
      data-back={back?.to ?? ""}
    />
  ),
}));
vi.mock("./new-pane", () => ({
  NewPane: ({ back, onClose }: PaneProps) => (
    <Pane aria-label="New" data-back={back?.to ?? ""}>
      <button type="button" onClick={onClose}>
        Close New
      </button>
    </Pane>
  ),
}));
vi.mock("../ui/window", () => ({ Window: pass }));
vi.mock("./keep-frame", () => ({ KeepFrame: () => null }));
vi.mock("../new-version/new-version", () => ({
  NewVersionWhileAway: () => null,
  useReloadNotes: vi.fn(),
}));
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
      <button type="button" aria-current="page">
        The open page&apos;s row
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
import { useShellPanel } from "./shell-panel";
import { PanelBesideContext } from "./use-window-form";

/** A page that starts a thread, and says whether it was told the panel is beside it. */
function Page() {
  const panel = useShellPanel();
  return (
    <section
      aria-label="The page"
      data-beside={String(useContext(PanelBesideContext))}
    >
      <button type="button" onClick={() => panel?.startThread()}>
        Ask
      </button>
    </section>
  );
}

const shell = () => (
  <FrappShell>
    <Page />
  </FrappShell>
);
const page = () =>
  screen.getByRole("region", { name: "The page", hidden: true });
const press = (name: string) =>
  act(() => screen.getByRole("button", { name, hidden: true }).click());
const newPane = () => screen.queryByRole("region", { name: "New" });
const askPane = () =>
  screen.queryByRole("region", { name: "Frapp Intelligence" });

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

    it.each([
      "/chat",
      "/messages",
      "/events",
      "/settings",
      "/settings/account",
      "/settings/chapter/roles",
    ])("draws %s", (path) => {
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

  describe("the panel beside the page (#7997, #8548)", () => {
    afterEach(() => {
      ask.access = "yes";
      ask.chapterId = "chapter-1";
      form.now = "wide";
      address.path = "/messages";
    });

    it("docks New beside the page, told it is there, and New closes it", () => {
      render(shell());
      expect(page().dataset.beside).toBe("false");
      press("New");
      expect(newPane()?.dataset.back).toBe("");
      expect(page()).toBeVisible();
      expect(page().dataset.beside).toBe("true");
      expect(newPane()?.closest("main")).toBe(page().closest("main"));
      expect(screen.getByRole("button", { name: "New" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      press("New");
      expect(newPane()).toBeNull();
    });

    it("gives the focus back to what opened it, and leaves it where the member put it", async () => {
      render(shell());
      const at = (name: string) => {
        const button = screen.getByRole("button", { name });
        act(() => button.focus());
        return button;
      };
      const opener = at("New");
      press("New");
      at("Close New");
      press("Close New");
      expect(newPane()).toBeNull();
      await waitFor(() => expect(opener).toHaveFocus());

      press("New");
      const ask = at("Ask");
      press("Close New");
      expect(ask).toHaveFocus();
    });

    it("opens New for a member without Frapp Intelligence too", () => {
      ask.access = "no";
      render(shell());
      press("New");
      expect(newPane()).toBeInTheDocument();
    });

    it("draws one view at a time: New takes a thread's place", () => {
      render(shell());
      press("Ask");
      expect(JSON.parse(askPane()?.dataset.view ?? "")).toEqual({
        kind: "thread",
        key: "k1",
      });
      expect(screen.getByRole("button", { name: "New" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      press("New");
      expect(newPane()).toBeInTheDocument();
      expect(askPane()).toBeNull();
    });

    it("stays while the page beside it changes", () => {
      const { rerender } = render(shell());
      press("Ask");
      address.path = "/members";
      rerender(shell());
      expect(askPane()).toBeInTheDocument();
    });

    it("takes the page's room in a narrow window, the page still mounted, with the way back", () => {
      form.now = "narrow";
      render(shell());
      press("Ask");
      expect(page().parentElement).toHaveClass("fr:hidden");
      expect(page().dataset.beside).toBe("false");
      expect(askPane()?.dataset.back).toBe("Messages");
    });

    it("closes over the page when the member moves to another page", () => {
      form.now = "narrow";
      const { rerender } = render(shell());
      press("Ask");
      address.path = "/members";
      rerender(shell());
      expect(askPane()).toBeNull();
    });

    it("closes over the page when the page's own row is pressed again", () => {
      form.now = "narrow";
      render(shell());
      press("Ask");
      press("The open page's row");
      expect(askPane()).toBeNull();
    });

    it("closes a thread for a member who no longer has it, and in another chapter", () => {
      const { rerender } = render(shell());
      press("Ask");
      // A read that is out says nothing about who has it.
      ask.access = "unknown";
      rerender(shell());
      expect(askPane()).toBeInTheDocument();
      ask.access = "no";
      rerender(shell());
      expect(askPane()).toBeNull();

      ask.access = "yes";
      rerender(shell());
      press("Ask");
      ask.chapterId = "chapter-2";
      rerender(shell());
      expect(askPane()).toBeNull();
    });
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

  it("skips the sidebar with the first Tab, and moves the focus to the page (#8630)", async () => {
    render(
      <FrappShell>
        <button type="button">On the page</button>
      </FrappShell>,
    );
    await userEvent.tab();
    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(document.activeElement).toBe(skip);
    const before = window.location.href;
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(window.location.href).toBe(before);
    await userEvent.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "On the page" }),
    );
    // The page's ground takes no focus from a press once it is left.
    expect(screen.getByRole("main").hasAttribute("tabindex")).toBe(false);
  });
});
