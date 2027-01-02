import type { ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pane } from "../ui/pane";

interface AskPanelProps {
  view: object;
  panel: { close: () => void };
  back: { to: string } | null;
}

const { pass, ask, form, drawn, find } = vi.hoisted(() => ({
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
  /** What the shell draws at an address, as its own page. */
  drawn: { page: (() => null) as (address: string) => ReactNode },
  find: {
    onOpenChannel: null as
      null | ((channelId: string, messageId?: string) => void),
  },
}));

vi.mock("./warm-ahead", () => ({ WarmAhead: () => null }));
vi.mock("./page-views", () => ({
  drawnAt: (address: string) => ({
    warm: async () => {},
    draw: () => drawn.page(address),
  }),
  isOwnPage: () => true,
}));
vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("next/navigation", async () => {
  const { useAddressSearchParams } =
    await import("@/tests/address-search-params");
  return {
    usePathname: () => {
      useAddressSearchParams();
      return window.location.pathname;
    },
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
    useSearchParams: useAddressSearchParams,
  };
});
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
  AskPanel: ({ view, panel, back }: AskPanelProps) => (
    <Pane
      aria-label="Frapp Intelligence"
      data-view={JSON.stringify(view)}
      data-back={back?.to ?? ""}
    >
      <button type="button" onClick={panel.close}>
        Close the thread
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
vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({
    access: { permissions: ["*"], enabledModules: {}, kind: "chapter" },
  }),
}));
vi.mock("./sidebar", () => ({
  Sidebar: ({
    form,
    currentRow,
    onNavigate,
    onSearch,
  }: {
    form: string;
    currentRow: string | null;
    onNavigate: (path: string) => void;
    onSearch: () => void;
  }) => (
    <nav aria-label="Sidebar" data-form={form} data-row={currentRow}>
      <NewMenu form="full" onNavigate={onNavigate} />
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
import { setAddress } from "@/tests/address-search-params";
import { FrappShell } from "./frapp-shell";
import { NewMenu } from "./new-menu";
import { ScreenProvider } from "./screen-panes";
import { moveTo, resize } from "./screen-history";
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
  <ScreenProvider>
    <FrappShell>{null}</FrappShell>
  </ScreenProvider>
);
/** A link pressed in the page that is open. */
const go = (href: string) =>
  act(() => moveTo(href, { key: null, mode: "push" }));
const address = () => window.location.pathname + window.location.search;

beforeEach(() => {
  setAddress("/messages");
  drawn.page = () => <Page />;
});
const page = () =>
  screen.getByRole("region", { name: "The page", hidden: true });
const press = (name: string) =>
  act(() => screen.getByRole("button", { name, hidden: true }).click());
const pickNew = async (name: string) => {
  await userEvent.click(screen.getByRole("button", { name: "New" }));
  await userEvent.click(await screen.findByRole("menuitem", { name }));
};
const askPane = () =>
  screen.queryByRole("region", { name: "Frapp Intelligence", hidden: true });

/** The new web shell's frame (3H, #7693): its notices sit over the page. */
describe("FrappShell", () => {
  /** Drawn from the kept copy, the access check still out (#8691). */
  describe("before the access check answers", () => {
    const drawAt = (path: string, open: boolean) => {
      setAddress(path);
      return <GateOpenProvider value={open}>{shell()}</GateOpenProvider>;
    };
    // Settings is over a page of its own.
    const page = () =>
      screen.queryAllByRole("region", { name: "The page" })[0] ?? null;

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
    render(shell());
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
    });

    it("docks a thread beside the page, told it is there, until it is closed", () => {
      render(shell());
      expect(page().dataset.beside).toBe("false");
      press("Ask");
      expect(JSON.parse(askPane()?.dataset.view ?? "")).toEqual({
        kind: "thread",
        key: "k1",
      });
      expect(askPane()?.dataset.back).toBe("");
      expect(page()).toBeVisible();
      expect(page().dataset.beside).toBe("true");
      expect(askPane()?.closest("main")).toBe(page().closest("main"));
      press("Close the thread");
      expect(askPane()).toBeNull();
      expect(page().dataset.beside).toBe("false");
    });

    it("gives the focus back to what opened it, and leaves it where the member put it", async () => {
      render(shell());
      const at = (name: string) => {
        const button = screen.getByRole("button", { name });
        act(() => button.focus());
        return button;
      };
      const opener = at("Ask");
      press("Ask");
      at("Close the thread");
      press("Close the thread");
      expect(askPane()).toBeNull();
      await waitFor(() => expect(opener).toHaveFocus());

      press("Ask");
      const search = at("Search");
      press("Close the thread");
      expect(search).toHaveFocus();
    });

    it("stays while the page beside it changes", () => {
      render(shell());
      press("Ask");
      go("/members");
      expect(askPane()).toBeInTheDocument();
    });

    it("takes the page's room in a narrow window, the page still mounted, with the way back", () => {
      form.now = "narrow";
      render(shell());
      press("Ask");
      expect(page().closest('[class="fr:hidden"]')).not.toBeNull();
      expect(page().dataset.beside).toBe("false");
      expect(askPane()?.dataset.back).toBe("Messages");
    });

    it("closes over the page when the member moves to another page", () => {
      form.now = "narrow";
      render(shell());
      press("Ask");
      go("/members");
      expect(askPane()).toBeNull();
    });

    it("leaves a thread open beside the page as New opens, and as it is picked from (#9510)", async () => {
      render(shell());
      press("Ask");
      await userEvent.click(screen.getByRole("button", { name: "New" }));
      expect(await screen.findByRole("menu", { name: "New" })).toBeVisible();
      expect(askPane()).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      await pickNew("New event");
      expect(address()).toBe("/events?new=1");
      expect(askPane()).toBeInTheDocument();
    });

    it("closes over the page when New's pick is the form already open under it", async () => {
      form.now = "narrow";
      setAddress("/events?new=1");
      drawn.page = (on) => (on.includes("new=1") ? <Page /> : <p>{on}</p>);
      render(shell());
      press("Ask");
      await pickNew("New event");
      expect(askPane()).toBeNull();
      expect(page().closest('[class="fr:hidden"]')).toBeNull();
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

  it("lights the row of the page under what is open, and folds the sidebar for one that fills the window", () => {
    setAddress("/documents");
    render(shell());
    const sidebar = () => screen.getByRole("navigation", { name: "Sidebar" });
    expect(sidebar().dataset).toMatchObject({ row: "resources", form: "full" });
    go("/members");
    go("/events?event=e1");
    expect(sidebar().dataset.row).toBe("more");
    act(() => resize({ size: "full" }));
    expect(sidebar().dataset).toMatchObject({ row: "more", form: "rail" });
  });

  it("routes FindDialog onOpenChannel with or without messageId via chatDeepLink", () => {
    find.onOpenChannel = null;
    render(shell());
    act(() => {
      screen.getByRole("button", { name: "Search" }).click();
    });
    expect(find.onOpenChannel).not.toBeNull();
    act(() => find.onOpenChannel!("ch1", "m1"));
    expect(address()).toBe("/chat?channel=ch1&message=m1");
    act(() => find.onOpenChannel!("ch2"));
    expect(address()).toBe("/chat?channel=ch2");
  });

  it("skips the sidebar with the first Tab, and moves the focus to the page (#8630)", async () => {
    drawn.page = () => <button type="button">On the page</button>;
    render(shell());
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
