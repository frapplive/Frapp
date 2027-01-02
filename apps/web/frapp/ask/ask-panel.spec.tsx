import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ channelId: null as string | null }));

// m1's meeting is an event; m2's has none.
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMeeting: (id: string | null) => ({
    data: id && { id, event_id: id === "m1" ? "e1" : null },
  }),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../shell/open-channel", () => ({
  useOpenChannel: () => ({ channelId: state.channelId }),
}));
// Each pane has its own spec; here, which one is drawn and what its ways out do.
vi.mock("./ask-thread-pane", () => ({
  AskThreadPane: (props: {
    view: { key: string };
    beside: { id: string } | null;
    onAllThreads: () => void;
    onNew: () => void;
    onClose: () => void;
  }) => (
    <section
      aria-label="A thread"
      data-key={props.view.key}
      data-beside={props.beside?.id ?? ""}
    >
      <button type="button" onClick={props.onAllThreads}>
        All threads
      </button>
      <button type="button" onClick={props.onNew}>
        New thread
      </button>
      <button type="button" onClick={props.onClose}>
        Close
      </button>
    </section>
  ),
}));
vi.mock("./ask-threads-pane", () => ({
  AskThreadsPane: (props: {
    currentKey: string;
    back: { onBack: () => void };
    onClose?: () => void;
  }) => (
    <section aria-label="All threads" data-current={props.currentKey}>
      <button type="button" onClick={props.back.onBack}>
        Back
      </button>
      {props.onClose ? (
        <button type="button" onClick={props.onClose}>
          Close
        </button>
      ) : null}
    </section>
  ),
}));

import { inShell } from "@/tests/in-shell";
import { AskPanel, useAskPageOpened } from "./ask-panel";

/** What is open beside the panel, over whatever page (#7997). */
describe("useAskPageOpened", () => {
  function Beside() {
    return <p>{JSON.stringify(useAskPageOpened())}</p>;
  }
  const openedAt = (at: string, channelId: string | null = null) => {
    state.channelId = channelId;
    inShell({
      at,
      draw: () => null,
      panel: "beside",
      sidebar: () => <Beside />,
    });
    return JSON.parse(screen.getByText(/^(null|\{)/).textContent!) as unknown;
  };

  it.each([
    ["/chat", { kind: "channel", id: "c1" }, "c1"],
    ["/events?event=e1", { kind: "event", id: "e1" }, null],
    // The page under what is open is not what is asked about.
    ["/events?event=e1", { kind: "event", id: "e1" }, "c1"],
    ["/events?event=e1&edit=1", { kind: "event", id: "e1" }, null],
    ["/events?task=t1", { kind: "task", id: "t1" }, null],
    // A meeting is its event, whichever of its pages is open.
    ["/meetings/m1", { kind: "event", id: "e1" }, null],
    ["/meetings/m1", { kind: "event", id: "e1" }, "c1"],
    ["/meetings/m1/transcript", { kind: "event", id: "e1" }, null],
    ["/meetings/m1/notes", { kind: "event", id: "e1" }, null],
    ["/events?minutes=m1", { kind: "event", id: "e1" }, null],
    ["/meetings/m2", null, "c1"],
    ["/documents?document=d1", null, "c1"],
    ["/members", null, null],
  ])("at %s", (at, opened, channelId) => {
    expect(openedAt(at, channelId)).toEqual(opened);
  });
});

/** The panel's Frapp Intelligence views (#8548). */
describe("AskPanel", () => {
  const panel = () => ({
    startThread: vi.fn(),
    openThread: vi.fn(),
    openAllThreads: vi.fn(),
    backToThread: vi.fn(),
    threadDeleted: vi.fn(),
    close: vi.fn(),
  });

  /** As the shell holds it, in no pane. */
  const draw = (props: Parameters<typeof AskPanel>[0]) =>
    inShell({
      at: "/messages",
      draw: () => null,
      sidebar: () => <AskPanel {...props} />,
    });

  it("draws the thread that shows, with the record the page has open", () => {
    state.channelId = "c1";
    const ways = panel();
    draw({ view: { kind: "thread", key: "k1" }, panel: ways, back: null });
    const thread = screen.getByRole("region", { name: "A thread" });
    expect(thread.dataset).toMatchObject({ key: "k1", beside: "c1" });
    screen.getByRole("button", { name: "All threads" }).click();
    expect(ways.openAllThreads).toHaveBeenCalled();
    screen.getByRole("button", { name: "New thread" }).click();
    // A bare start: a press passes its event, which is no record.
    expect(ways.startThread).toHaveBeenCalledWith();
    screen.getByRole("button", { name: "Close" }).click();
    expect(ways.close).toHaveBeenCalled();
  });

  it("draws All threads with its way back to the thread, and one way out in a narrow window", () => {
    const ways = panel();
    const view = { kind: "threads", from: "k1" } as const;
    const { unmount } = draw({ view, panel: ways, back: null });
    expect(
      screen.getByRole("region", { name: "All threads" }).dataset.current,
    ).toBe("k1");
    screen.getByRole("button", { name: "Back" }).click();
    expect(ways.backToThread).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Close" })).toBeVisible();
    unmount();
    draw({ view, panel: ways, back: { to: "Messages", onBack: vi.fn() } });
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });
});
