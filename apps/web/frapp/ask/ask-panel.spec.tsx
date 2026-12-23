import { render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  path: "/messages",
  search: "",
  channelId: null as string | null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.path,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.search),
}));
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

import { PLACE_PATHS } from "../shell/pages";
import { AskPanel, useAskPageOpened } from "./ask-panel";

const opened = () => renderHook(() => useAskPageOpened()).result.current;

/** Which record the page beside the web panel has open (#7997). */
describe("useAskPageOpened", () => {
  it("reads the open channel in chat", () => {
    state.path = "/messages";
    state.search = "";
    state.channelId = "c1";
    expect(opened()).toEqual({ kind: "channel", id: "c1" });
  });

  it("reads Calendar's open event, then its open task", () => {
    state.channelId = null;
    state.path = PLACE_PATHS.calendar;
    state.search = "event=e1";
    expect(opened()).toEqual({ kind: "event", id: "e1" });
    state.search = "task=t1";
    expect(opened()).toEqual({ kind: "task", id: "t1" });
  });

  it("has nothing open elsewhere", () => {
    state.path = "/directory";
    state.search = "event=e1";
    state.channelId = null;
    expect(opened()).toBeNull();
  });
});

/** The panel's Frapp Intelligence views (#8548). */
describe("AskPanel", () => {
  const panel = () => ({
    toggleNew: vi.fn(),
    startThread: vi.fn(),
    openThread: vi.fn(),
    openAllThreads: vi.fn(),
    backToThread: vi.fn(),
    threadDeleted: vi.fn(),
    close: vi.fn(),
  });

  it("draws the thread that shows, with the record the page has open", () => {
    state.path = "/messages";
    state.search = "";
    state.channelId = "c1";
    const ways = panel();
    render(
      <AskPanel
        view={{ kind: "thread", key: "k1" }}
        panel={ways}
        back={null}
      />,
    );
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
    const { rerender } = render(
      <AskPanel view={view} panel={ways} back={null} />,
    );
    expect(
      screen.getByRole("region", { name: "All threads" }).dataset.current,
    ).toBe("k1");
    screen.getByRole("button", { name: "Back" }).click();
    expect(ways.backToThread).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Close" })).toBeVisible();
    rerender(
      <AskPanel
        view={view}
        panel={ways}
        back={{ to: "Messages", onBack: vi.fn() }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });
});
