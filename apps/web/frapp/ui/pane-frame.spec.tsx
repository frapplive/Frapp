import { cleanup, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchField } from "@repo/ui/web/field";
import {
  KEEPS_CURSOR,
  PaneFrameContext,
  useEscapeOut,
  usePanelEscape,
  useOwnPane,
  type PaneFrame,
} from "./pane-frame";

/**
 * Where a page's own pane goes, and when Escape leaves, by what the shell
 * says of the page's pane. Both in the real panes, with what is opened after
 * them, are `shell/screen-panes.spec.tsx`'s.
 */
const frame = (over: Partial<PaneFrame> = {}): PaneFrame => ({
  spot: "middle",
  aside: false,
  taken: false,
  room: true,
  back: null,
  onClose: null,
  resize: null,
  top: false,
  cameBack: () => false,
  onNamed: vi.fn(),
  onCovered: () => vi.fn(),
  onOwnPane: vi.fn(),
  onClearSide: vi.fn(),
  ...over,
});

afterEach(cleanup);

describe("useOwnPane", () => {
  const place = (at: PaneFrame | null, open: string | null = "thread") =>
    renderHook((name: string | null) => useOwnPane(name), {
      initialProps: open,
      wrapper: ({ children }) => (
        <PaneFrameContext value={at}>{children}</PaneFrameContext>
      ),
    });

  it.each([
    ["in the middle with room", frame(), "beside"],
    ["in the middle of a narrow window", frame({ room: false }), "over"],
    ["at the side", frame({ spot: "side" }), "over"],
    ["with something it opened at its side", frame({ taken: true }), "hidden"],
    ["outside the shell", null, "beside"],
  ])("%s", (_, at, where) => {
    expect(place(at, null).result.current).toBe(where);
  });

  it("takes the side only while it is open beside the page", () => {
    const at = frame();
    const { rerender, unmount } = place(at, null);
    expect(at.onOwnPane).not.toHaveBeenCalled();
    rerender("thread");
    expect(at.onOwnPane).toHaveBeenLastCalledWith(true);
    rerender(null);
    expect(at.onOwnPane).toHaveBeenLastCalledWith(false);
    rerender("thread");
    unmount();
    expect(at.onOwnPane).toHaveBeenLastCalledWith(false);

    const narrow = frame({ room: false });
    place(narrow);
    expect(narrow.onOwnPane).not.toHaveBeenCalled();
  });

  it("closes what stands at the side when it is opened after it, and only then", () => {
    const at = frame({ taken: true });
    // The page came with it open, so it waits under what was opened since.
    const { rerender } = place(at, "one thread");
    expect(at.onClearSide).not.toHaveBeenCalled();
    rerender("another thread");
    expect(at.onClearSide).toHaveBeenCalledTimes(1);
    // The side closes by going Back, which lands later.
    rerender("a third thread");
    rerender(null);
    expect(at.onClearSide).toHaveBeenCalledTimes(1);
  });

  it("closes nothing as the pane under it shows again", () => {
    const at = frame({ taken: true });
    const { rerender } = renderHook(
      ({ open, under }: { open: string; under: string[] }) =>
        useOwnPane(open, under),
      {
        initialProps: { open: "form", under: ["members", "thread"] },
        wrapper: ({ children }) => (
          <PaneFrameContext value={at}>{children}</PaneFrameContext>
        ),
      },
    );
    rerender({ open: "thread", under: ["members"] });
    rerender({ open: "members", under: [] });
    expect(at.onClearSide).not.toHaveBeenCalled();
    rerender({ open: "thread", under: ["members"] });
    expect(at.onClearSide).toHaveBeenCalledTimes(1);
  });

  it("closes nothing when the page comes back to the middle with its own pane open", () => {
    const aside = frame({ spot: "side" });
    const middle = frame({ taken: true });
    let at = aside;
    const { rerender } = renderHook((name: string | null) => useOwnPane(name), {
      initialProps: null as string | null,
      wrapper: ({ children }) => (
        <PaneFrameContext value={at}>{children}</PaneFrameContext>
      ),
    });
    at = middle;
    rerender("members");
    expect(middle.onClearSide).not.toHaveBeenCalled();
    rerender("thread");
    expect(middle.onClearSide).toHaveBeenCalledTimes(1);
  });
});

describe("useEscapeOut", () => {
  const leave = vi.fn();
  function Page({ leaves = true }: { leaves?: boolean }) {
    useEscapeOut(leaves ? leave : null);
    return null;
  }
  const draw = (beside: ReactNode, leaves = true) =>
    render(
      <>
        <Page leaves={leaves} />
        {beside}
      </>,
    );
  const escape = () => userEvent.keyboard("{Escape}");
  beforeEach(() => leave.mockReset());

  it("leaves from anywhere on the page", async () => {
    draw(<button>A row</button>);
    await escape();
    screen.getByRole("button").focus();
    await escape();
    expect(leave).toHaveBeenCalledTimes(2);
  });

  it("does nothing for a pane Escape leaves alone", async () => {
    draw(null, false);
    await escape();
    expect(leave).not.toHaveBeenCalled();
  });

  it("leaves from a field with nothing typed in it", async () => {
    draw(<textarea aria-label="A field" />);
    await userEvent.click(screen.getByLabelText("A field"));
    await escape();
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("leaves one thing from an empty search: the search, where that closes", async () => {
    const closes = vi.fn();
    const search = (onLeave?: () => void) => (
      <SearchField value="" onChange={() => {}} onLeave={onLeave} />
    );
    const { rerender } = draw(search(closes));
    await userEvent.click(screen.getByRole("searchbox"));
    await escape();
    expect(closes).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
    rerender(
      <>
        <Page />
        {search()}
      </>,
    );
    await userEvent.click(screen.getByRole("searchbox"));
    await escape();
    expect(leave).toHaveBeenCalledTimes(1);
  });

  const field = () => screen.getByLabelText("A field");

  it("leaves from a saved value nobody touched", async () => {
    draw(<input aria-label="A field" defaultValue="Westfield" />);
    await userEvent.click(field());
    await escape();
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a field", <input key="it" aria-label="A field" defaultValue="West" />],
    ["a box", <textarea key="it" aria-label="A field" defaultValue="West" />],
  ])(
    "takes the cursor out of %s that was typed in, and leaves the next time",
    async (_, drawn) => {
      draw(drawn);
      await userEvent.type(field(), "field");
      await escape();
      expect(leave).not.toHaveBeenCalled();
      expect(field()).not.toHaveFocus();
      expect(field()).toHaveValue("Westfield");
      await escape();
      expect(leave).toHaveBeenCalledTimes(1);
    },
  );

  it("leaves from a field whose words are as they were, and one come back to", async () => {
    draw(<input aria-label="A field" defaultValue="West" />);
    await userEvent.type(field(), "x{Backspace}");
    await escape();
    expect(leave).toHaveBeenCalledTimes(1);
    await userEvent.type(field(), "field");
    await userEvent.tab();
    await userEvent.click(field());
    await escape();
    expect(leave).toHaveBeenCalledTimes(2);
  });

  it("leaves the cursor in a conversation's message box with words in it", async () => {
    draw(<textarea aria-label="A field" {...KEEPS_CURSOR} />);
    await userEvent.type(field(), "Hi");
    await escape();
    await escape();
    expect(field()).toHaveFocus();
    expect(leave).not.toHaveBeenCalled();
  });

  it("does nothing while a word is being composed", () => {
    draw(<input aria-label="A field" />);
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        isComposing: true,
      }),
    );
    expect(leave).not.toHaveBeenCalled();
  });

  it.each([
    ["a menu", <div key="it" role="menu" />],
    ["a dialog", <div key="it" role="dialog" />],
    ["a question", <div key="it" role="alertdialog" />],
    ["a toast", <div key="it" role="status" data-state="open" />],
  ])("leaves the key to %s open over the page", async (_, over) => {
    draw(over);
    await escape();
    expect(leave).not.toHaveBeenCalled();
  });

  it("leaves the key to whatever used it first", async () => {
    draw(<button onKeyDown={(event) => event.preventDefault()}>A row</button>);
    screen.getByRole("button").focus();
    await escape();
    expect(leave).not.toHaveBeenCalled();
  });

  it("acts on a page that only loads", async () => {
    // A status that is no toast: a skeleton says it is loading.
    draw(<div role="status">Loading</div>);
    await escape();
    expect(leave).toHaveBeenCalledTimes(1);
  });
});

describe("usePanelEscape", () => {
  const leavePage = vi.fn();
  const leavePanel = vi.fn();
  function Page() {
    useEscapeOut(leavePage);
    return <button>A row</button>;
  }
  function Panel() {
    return (
      <section
        aria-label="The panel"
        tabIndex={-1}
        onKeyDown={usePanelEscape(leavePanel)}
      >
        <textarea aria-label="A question" />
      </section>
    );
  }
  const question = () => screen.getByLabelText("A question");
  const escape = () => userEvent.keyboard("{Escape}");
  beforeEach(() => {
    leavePage.mockReset();
    leavePanel.mockReset();
    render(
      <>
        <Page />
        <Panel />
      </>,
    );
  });

  it("leaves the panel from inside it, and the page from anywhere else", async () => {
    await userEvent.click(question());
    await escape();
    expect(leavePanel).toHaveBeenCalledTimes(1);
    expect(leavePage).not.toHaveBeenCalled();
    screen.getByRole("button").focus();
    await escape();
    expect(leavePanel).toHaveBeenCalledTimes(1);
    expect(leavePage).toHaveBeenCalledTimes(1);
  });

  it("takes the cursor from a field typed in, and leaves the next time, never the page", async () => {
    await userEvent.type(question(), "Who owes");
    await escape();
    expect(screen.getByLabelText("The panel")).toHaveFocus();
    expect(question()).toHaveValue("Who owes");
    expect(leavePanel).not.toHaveBeenCalled();
    await escape();
    expect(leavePanel).toHaveBeenCalledTimes(1);
    expect(leavePage).not.toHaveBeenCalled();
  });
});
