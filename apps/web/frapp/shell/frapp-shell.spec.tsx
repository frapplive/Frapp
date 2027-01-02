import type { ReactNode } from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";

interface AskPanelProps {
  view: object;
  panel: { close: () => void };
  back: { to: string } | null;
}

const { pass, ask, find } = vi.hoisted(() => ({
  pass: ({ children }: { children?: ReactNode }) => children,
  ask: {
    access: "yes" as "yes" | "no" | "unknown",
    chapterId: "chapter-1",
    threads: {
      startThread: () => "k1",
      openThread: (row: { key: string }) => row.key,
    },
  },
  find: {
    onOpenChannel: null as
      null | ((channelId: string, messageId?: string) => void),
  },
}));

vi.mock("./warm-ahead", () => ({ WarmAhead: () => null }));
vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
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
    onNavigate,
    onOpenPlace,
    onSearch,
  }: {
    onNavigate: (path: string) => void;
    onOpenPlace: (path: string) => void;
    onSearch: () => void;
  }) => (
    <nav aria-label="Sidebar">
      <NewMenu form="full" onNavigate={onNavigate} />
      <button type="button" onClick={onSearch}>
        Search
      </button>
      <button type="button" onClick={() => onOpenPlace("/members")}>
        Directory
      </button>
      <button type="button" aria-current="page">
        The open page&apos;s row
      </button>
    </nav>
  ),
}));
vi.mock("./shell-notices", () => ({
  ShellNotices: () => <div role="region" aria-label="Shell notices" />,
}));

import { useContext, useState, type ReactElement } from "react";
import { GateOpenProvider } from "@repo/hooks/kept-gate";
import { FrappShell } from "./frapp-shell";
import { NewMenu } from "./new-menu";
import { useShellPanel } from "./shell-panel";
import { PanelBesideContext } from "./use-window-form";

/** A page that starts a thread, and says whether it was told the panel is beside it. */
function Page({ address }: { address: string }) {
  const panel = useShellPanel();
  const name = address.split("?")[0]!;
  return (
    <Pane
      aria-label={name}
      data-beside={String(useContext(PanelBesideContext))}
    >
      <PaneHeader title={name} />
      <PaneBody>
        <button type="button" onClick={() => panel?.startThread()}>
          Ask
        </button>
      </PaneBody>
    </Pane>
  );
}

const draw = (at: { address: string }) => <Page {...at} />;
const open = (
  at = "/messages",
  options: Partial<Parameters<typeof inShell>[0]> = {},
) => inShell({ at, draw, shell: <FrappShell>{null}</FrappShell>, ...options });

const page = (name = "/messages") =>
  screen.getByRole("region", { name, hidden: true });
const at = (name: string) =>
  spotOf(screen.queryByRole("region", { name, hidden: true }));
const press = (name: string) =>
  act(() => screen.getAllByRole("button", { name, hidden: true })[0]!.click());
const pickNew = async (name: string) => {
  await userEvent.click(screen.getByRole("button", { name: "New" }));
  await userEvent.click(await screen.findByRole("menuitem", { name }));
};
const askPane = () =>
  screen.queryByRole("region", { name: "Frapp Intelligence", hidden: true });

/** The shell, and a button of the spec's own that draws it again. */
function DrawnAgain() {
  const [, setDrawn] = useState(0);
  return (
    <>
      <FrappShell>{null}</FrappShell>
      <button type="button" onClick={() => setDrawn((times) => times + 1)}>
        Draw again
      </button>
    </>
  );
}

/** The access check, and a button of the spec's own that has it answer. */
function Gate({ children }: { children: ReactElement }) {
  const [checked, setChecked] = useState(false);
  return (
    <GateOpenProvider value={checked}>
      {children}
      <button type="button" onClick={() => setChecked(true)}>
        The check answers
      </button>
    </GateOpenProvider>
  );
}

/** The new web shell's frame (3H, #7693): its notices sit over the page. */
describe("FrappShell", () => {
  /** Drawn from the kept copy, the access check still out (#8691). */
  describe("before the access check answers", () => {
    const openUnchecked = (path: string) =>
      open(path, {
        shell: (
          <Gate>
            <FrappShell>{null}</FrappShell>
          </Gate>
        ),
      });

    it.each([
      "/chat",
      "/messages",
      "/events",
      "/settings",
      "/settings/account",
      "/settings/chapter/roles",
    ])("draws %s", (path) => {
      openUnchecked(path);
      expect(page(path)).toBeInTheDocument();
    });

    it("holds a page with no kept copy to its loading shape, then draws it", () => {
      openUnchecked("/members");
      expect(screen.queryByRole("region", { name: "/members" })).toBeNull();
      expect(
        screen.getByRole("navigation", { name: "Sidebar" }),
      ).toBeInTheDocument();
      press("The check answers");
      expect(page("/members")).toBeInTheDocument();
    });

    it("opens nothing by itself until the check passes", async () => {
      const alone = () => [
        screen.queryByRole("region", { name: "What's new" }),
        screen.queryByRole("region", { name: "Shell notices" }),
      ];
      openUnchecked("/chat");
      // What's new is fetched once it is asked for: give a fetch time to land.
      await act(() => vi.dynamicImportSettled());
      expect(alone()).toEqual([null, null]);
      press("The check answers");
      await waitFor(() => expect(alone()).not.toContain(null));
    });
  });

  it("draws the shell's notices over the page, beside the sidebar", () => {
    open();
    const notices = screen.getByRole("region", { name: "Shell notices" });
    expect(
      screen.getByRole("navigation", { name: "Sidebar" }),
    ).toBeInTheDocument();
    // The notices come first, in the same column as the page.
    expect(notices.parentElement).toBe(page().closest("main")?.parentElement);
    expect(
      notices.compareDocumentPosition(page()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  describe("what New opens", () => {
    it("writes an event in the middle, with the page at its side", async () => {
      open("/documents");
      await pickNew("New event");
      expect(shown().address).toBe("/events?new=1");
      await waitFor(() => expect(at("/events")).toBe("middle"));
      expect(at("/documents")).toBe("side");
      await userEvent.click(
        within(page("/events")).getByRole("button", {
          name: "Back to /documents",
        }),
      );
      await waitFor(() => expect(shown().address).toBe("/documents"));
    });

    it.each([
      ["New task", "/events?new=task", "/events"],
      ["Upload", "/documents?panel=upload", "/documents"],
    ])("opens %s at the side of the page", async (name, address, path) => {
      open("/members");
      await pickNew(name);
      expect(shown().address).toBe(address);
      await waitFor(() => expect(at(path)).toBe("side"));
      expect(at("/members")).toBe("middle");
      await userEvent.click(
        within(page(path)).getByRole("button", { name: `Close ${path}` }),
      );
      await waitFor(() => expect(shown().address).toBe("/members"));
    });
  });

  describe("the panel beside the page (#7997, #8548)", () => {
    afterEach(() => {
      ask.access = "yes";
      ask.chapterId = "chapter-1";
    });

    it("docks a thread beside the page, told it is there, until it is closed", () => {
      open();
      expect(page().dataset.beside).toBe("false");
      press("Ask");
      expect(JSON.parse(askPane()?.dataset.view ?? "")).toEqual({
        kind: "thread",
        key: "k1",
      });
      expect(askPane()?.dataset.back).toBe("");
      expect(at("/messages")).toBe("middle");
      expect(page().dataset.beside).toBe("true");
      expect(askPane()?.closest("main")).toBe(page().closest("main"));
      press("Close the thread");
      expect(askPane()).toBeNull();
      expect(page().dataset.beside).toBe("false");
    });

    it("gives the focus back to what opened it, and leaves it where the member put it", async () => {
      open();
      const focused = (name: string) => {
        const button = screen.getByRole("button", { name });
        act(() => button.focus());
        return button;
      };
      const opener = focused("Ask");
      press("Ask");
      focused("Close the thread");
      press("Close the thread");
      expect(askPane()).toBeNull();
      await waitFor(() => expect(opener).toHaveFocus());

      press("Ask");
      const search = focused("Search");
      press("Close the thread");
      expect(search).toHaveFocus();
    });

    it("stays while the page beside it changes", () => {
      open();
      press("Ask");
      press("Directory");
      expect(at("/members")).toBe("middle");
      expect(askPane()).toBeInTheDocument();
    });

    it("takes the page's room in a narrow window, the page still mounted, with the way back", () => {
      open("/messages", { form: "narrow" });
      press("Ask");
      expect(page().closest("main > div")).toHaveClass("fr:hidden");
      expect(page().dataset.beside).toBe("false");
      expect(askPane()?.dataset.back).toBe("/messages");
    });

    it("closes over the page when the member moves to another page", () => {
      open("/messages", { form: "narrow" });
      press("Ask");
      press("Directory");
      expect(askPane()).toBeNull();
    });

    it("keeps the thread as New's pick takes the middle alone, with the arrow (#9510)", async () => {
      open();
      press("Ask");
      await userEvent.click(screen.getByRole("button", { name: "New" }));
      expect(await screen.findByRole("menu", { name: "New" })).toBeVisible();
      expect(askPane()).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      await pickNew("New event");
      expect(askPane()).toBeInTheDocument();
      await waitFor(() => expect(at("/events")).toBe("middle"));
      expect(at("/messages")).toBeNull();
      expect(
        within(page("/events")).getByRole("button", {
          name: "Back to /messages",
        }),
      ).toBeInTheDocument();
    });

    it("closes over the page when New's pick is the form already open under it", async () => {
      open("/events?new=1", { form: "narrow" });
      press("Ask");
      await pickNew("New event");
      expect(askPane()).toBeNull();
      expect(shown().address).toBe("/events?new=1");
    });

    it("closes over the page when the page's own row is pressed again", () => {
      open("/messages", { form: "narrow" });
      press("Ask");
      press("The open page's row");
      expect(askPane()).toBeNull();
    });

    it("closes a thread for a member who no longer has it, and in another chapter", () => {
      open("/messages", { shell: <DrawnAgain /> });
      press("Ask");
      // A read that is out says nothing about who has it.
      ask.access = "unknown";
      press("Draw again");
      expect(askPane()).toBeInTheDocument();
      ask.access = "no";
      press("Draw again");
      expect(askPane()).toBeNull();

      ask.access = "yes";
      press("Draw again");
      press("Ask");
      ask.chapterId = "chapter-2";
      press("Draw again");
      expect(askPane()).toBeNull();
    });
  });

  describe("what Find opens", () => {
    const pickFound = (channelId: string, messageId?: string) => {
      press("Search");
      act(() => find.onOpenChannel!(channelId, messageId));
    };

    it("reads a message in the middle, in its conversation, with the page at its side", () => {
      open("/documents");
      pickFound("ch1", "m1");
      expect(shown()).toMatchObject({
        address: "/chat?channel=ch1&message=m1",
        size: "middle",
        over: { address: "/documents" },
      });
      expect([at("/chat"), at("/documents")]).toEqual(["middle", "side"]);
    });

    it("goes to a conversation picked by its name", () => {
      open("/documents");
      pickFound("ch1");
      expect(shown()).toEqual({
        address: "/chat?channel=ch1",
        size: "middle",
        over: null,
      });
    });
  });

  it("skips the sidebar with the first Tab, and moves the focus to the page (#8630)", async () => {
    open();
    await userEvent.tab();
    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(document.activeElement).toBe(skip);
    const before = window.location.href;
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(window.location.href).toBe(before);
    await userEvent.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Ask" }),
    );
    // The page's ground takes no focus from a press once it is left.
    expect(screen.getByRole("main").hasAttribute("tabindex")).toBe(false);
  });
});
