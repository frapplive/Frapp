import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAKE_FIND_TIME_EVENT_FAILED } from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { SIDE_PANE_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { PaneFrameContext, type PaneFrame } from "../ui/pane-frame";
import { useConversationPanes } from "./use-conversation-panes";

/**
 * Which pane is open beside a conversation, on its own: what it reads (the
 * address, the window, where its page stands) is set here, and what it asks
 * of the address changes it.
 */
const page = vi.hoisted(() => ({
  params: new URLSearchParams(),
  form: "wide" as "wide" | "narrow",
  /** What the shell says of the page, over a wide window's middle. */
  frame: {} as object,
  overAPage: false,
  /** What is open over the page was found by its search. */
  showsResult: false,
  panelOpen: false,
  cleared: 0,
  shellClosed: 0,
  closed: [] as string[][],
  /**
   * Each move: a step in history, one in the last one's place, or one in the
   * place of every step a pane here had taken.
   */
  moved: [] as ("push" | "replace" | "instead")[],
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => page.params }));
vi.mock("../shell/use-address", () => {
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(page.params);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) next.delete(name);
      else next.set(name, value);
    }
    page.params = next;
  };
  const moves =
    (mode: "push" | "replace") => (changes: Record<string, string | null>) => {
      page.moved.push(mode);
      set(changes);
    };
  const address = {
    now: () => `/chat?${page.params}`,
    push: moves("push"),
    replace: moves("replace"),
    instead: (
      changes: Record<string, string | null>,
      names: readonly string[],
    ) => {
      page.moved.push("instead");
      set({
        ...Object.fromEntries(names.map((name) => [name, null])),
        ...changes,
      });
    },
    close: (names: readonly string[]) => {
      page.closed.push([...names]);
      set(Object.fromEntries(names.map((name) => [name, null])));
    },
    consume: (name: string) => set({ [name]: null }),
  };
  return {
    useAddress: () => address,
    useShowsResult: () => page.showsResult,
  };
});
vi.mock("@repo/ui/web/window-form", () => ({
  useWholeWindowForm: () => page.form,
}));
const shellPanel = vi.hoisted(() => ({ close: () => undefined as void }));
vi.mock("../shell/shell-panel", () => ({
  useShellPanel: () => shellPanel,
  useShellPanelView: () => (page.panelOpen ? "ask" : null),
}));
vi.mock("../shell/open-channel", () => ({
  useOverAPage: () => page.overAPage,
}));
const toasted = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/toast", () => ({ errorToast: toasted }));
/** What the card's press is given to do (`use-find-time-schedule.hook.spec`). */
const make = vi.hoisted(() => ({
  asked: null as null | {
    channel: object;
    readerIds: readonly string[] | null;
    open: (schedule: object) => void;
    failed: (error: unknown) => void;
  },
}));
vi.mock("@repo/hooks/use-find-time-schedule", () => ({
  useMakeFindTimeEvent: (asked: NonNullable<typeof make.asked>) => {
    make.asked = asked;
    return () => undefined;
  },
}));

const CHANNEL = { id: "c1", type: "PUBLIC" } as ChatChannel;
const GROUP = { id: "g1", type: "GROUP_DM" } as ChatChannel;
const MESSAGE = { id: "m1" } as ChatMessage;
const READERS = ["u1", "u2"];

const nothing = () => undefined;
const MIDDLE: PaneFrame = {
  spot: "middle",
  aside: false,
  taken: false,
  room: true,
  back: null,
  onClose: null,
  resize: null,
  top: false,
  cameBack: () => false,
  onNamed: nothing,
  onCovered: () => nothing,
  onOwnPane: nothing,
  onClearSide: () => {
    page.cleared += 1;
  },
};
/** A narrow window, which has no room for two. */
const narrowWindow = () => {
  page.form = "narrow";
  page.frame = { room: false };
};
/** Frapp Intelligence, open beside the page in a wide window, or closed. */
const panelBeside = (open: boolean) => {
  page.frame = open ? { room: false } : {};
};

function open(channel = CHANNEL) {
  const direct = channel !== CHANNEL;
  const view = renderHook(
    () =>
      useConversationPanes({
        channel,
        readerIds: READERS,
        direct,
        threads: true,
      }),
    {
      wrapper: ({ children }) => (
        <PaneFrameContext value={{ ...MIDDLE, ...page.frame }}>
          {children}
        </PaneFrameContext>
      ),
    },
  );
  const now = () => view.result.current;
  return {
    now,
    kind: () => now().side?.kind ?? null,
    place: () => now().drawn.at(-1)?.place ?? null,
    /** Does one thing, then draws again with what it did to the address. */
    after: (change: (panes: ReturnType<typeof now>) => void) => {
      act(() => change(now()));
      view.rerender();
      return now().side?.kind ?? null;
    },
  };
}

beforeEach(() => {
  document.cookie = "frapp_chat_members_hidden=0; Path=/";
  page.params = new URLSearchParams();
  page.form = "wide";
  page.frame = {};
  page.overAPage = false;
  page.showsResult = false;
  page.cleared = 0;
  page.shellClosed = 0;
  page.panelOpen = false;
  page.closed = [];
  page.moved = [];
  toasted.mockReset();
  shellPanel.close = () => {
    page.shellClosed += 1;
  };
});

describe("Members", () => {
  it("opens with a channel in a wide window, and not with a group or a narrow one", () => {
    expect(open().kind()).toBe("members");
    expect(open(GROUP).kind()).toBeNull();
    narrowWindow();
    expect(open().kind()).toBeNull();
  });

  it("stays closed in a channel opened over another page", () => {
    page.overAPage = true;
    page.frame = { spot: "side", room: false };
    const channel = open();
    expect(channel.kind()).toBeNull();
    expect(channel.after((panes) => panes.showMembers())).toBe("members");
    expect(channel.place()).toBe("over");
    expect(channel.after((panes) => panes.closeSide())).toBeNull();
    page.overAPage = false;
    page.frame = {};
    // The page's own choice is as it was.
    expect(open().kind()).toBe("members");
  });

  it("remembers being closed in a wide window's channel alone", () => {
    const group = open(GROUP);
    expect(group.after((panes) => panes.showMembers())).toBe("members");
    expect(group.after((panes) => panes.closeSide())).toBeNull();
    expect(open().kind()).toBe("members");
    const channel = open();
    expect(channel.after((panes) => panes.closeSide())).toBeNull();
    expect(open().kind()).toBeNull();
  });

  it("asked for beside the shell's panel, is remembered for the window without it", () => {
    document.cookie = "frapp_chat_members_hidden=1; Path=/";
    panelBeside(true);
    const channel = open();
    channel.after((panes) => panes.showMembers());
    expect(page.shellClosed).toBe(1);
    panelBeside(false);
    expect(channel.after(() => undefined)).toBe("members");
    expect(open().kind()).toBe("members");
  });
});

describe("a pane from the header", () => {
  it("opens on one press and closes on the next, over the shell's panel", () => {
    const channel = open();
    expect(channel.after((panes) => panes.toggle("search"))).toBe("search");
    expect(page.shellClosed).toBe(1);
    expect(channel.after((panes) => panes.toggle("pinned"))).toBe("pinned");
    // One step to go Back over, whichever of them is open.
    expect(page.moved).toEqual(["push", "instead"]);
    expect(channel.after((panes) => panes.toggle("pinned"))).toBe("members");
  });

  it("takes the place of all that is open, however many were opened over each other", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("details"));
    channel.after((panes) => panes.openFromDetails("links"));
    channel.after((panes) => panes.toggle("pinned"));
    expect(page.moved).toEqual(["push", "push", "instead"]);
    expect(page.params.toString()).toBe("pane=pinned");
    expect(channel.now().drawn).toMatchObject([
      { pane: { kind: "pinned" }, back: null },
    ]);
    page.params = new URLSearchParams("thread=m1&message=m2&pane=form&item=m3");
    channel.after((panes) => panes.toggle("search"));
    expect(page.params.toString()).toBe("pane=search");
    expect(channel.after((panes) => panes.closeSide())).toBe("members");
  });

  it("takes the place of a thread, whose reply leaves the address with it", () => {
    page.params = new URLSearchParams("thread=m1&message=m2");
    const channel = open();
    expect(channel.kind()).toBe("thread");
    expect(channel.after((panes) => panes.toggle("search"))).toBe("search");
    expect(page.params.toString()).toBe("pane=search");
  });

  it("waits under a thread opened from it, unless a card had opened it", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    expect(channel.after((panes) => panes.openThread(MESSAGE))).toBe("thread");
    expect(channel.after((panes) => panes.closeSide())).toBe("search");
    channel.after((panes) => panes.openThread(MESSAGE));
    // Its arrow says what it goes back to, which every way out of it does.
    expect(channel.now().drawn).toMatchObject([
      { pane: { kind: "search" }, place: "hidden" },
      { pane: { kind: "thread" }, back: { to: SIDE_PANE_WORDS.search } },
    ]);
    channel.after((panes) => panes.openForm(MESSAGE, "fill"));
    channel.after((panes) => panes.openThread(MESSAGE));
    expect(channel.after((panes) => panes.closeSide())).toBe("members");
  });
});

describe("a pane opened over another", () => {
  it("goes back to the details it was opened from", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("details"));
    expect(channel.after((panes) => panes.openFromDetails("links"))).toBe(
      "links",
    );
    // They wait under it, as they were scrolled.
    expect(channel.now().drawn).toMatchObject([
      { pane: { kind: "details" }, place: "hidden" },
      { pane: { kind: "links" }, back: { to: SIDE_PANE_WORDS.details } },
    ]);
    const back = (panes: ReturnType<typeof channel.now>) =>
      panes.drawn.at(-1)!.back!.onBack();
    expect(channel.after(back)).toBe("details");
    channel.after((panes) => panes.openFromDetails("members"));
    expect(channel.after(back)).toBe("details");
    channel.after((panes) => panes.openFromDetails("links"));
    // Its X takes it off them too, and theirs closes them.
    expect(channel.after((panes) => panes.closeSide())).toBe("details");
    channel.after((panes) => panes.closeSide());
    expect(channel.now().drawn).toMatchObject([{ pane: { kind: "members" } }]);
  });

  it("goes back to the thread whose card opened it", () => {
    page.params = new URLSearchParams("thread=m1");
    const channel = open();
    expect(
      channel.after((panes) => panes.openFormInThread(MESSAGE, "fill")),
    ).toBe("form");
    expect(page.params.toString()).toBe("thread=m1&pane=form&item=m1");
    expect(page.moved).toEqual(["push"]);
    expect(channel.now().drawn).toMatchObject([
      { pane: { kind: "thread", rootId: "m1" }, place: "hidden" },
      { pane: { kind: "form" }, back: { to: SIDE_PANE_WORDS.thread } },
    ]);
    expect(channel.after((panes) => panes.drawn.at(-1)!.back!.onBack())).toBe(
      "thread",
    );
    channel.after((panes) => panes.openFormInThread(MESSAGE, "fill"));
    expect(channel.after((panes) => panes.closeSide())).toBe("thread");
    expect(channel.after((panes) => panes.closeSide())).toBe("members");
    expect(page.params.toString()).toBe("");
  });
});

describe("a pane from a card", () => {
  it("opens a form over a thread, and closes back to Members", () => {
    page.params = new URLSearchParams("thread=m1");
    const channel = open();
    expect(channel.after((panes) => panes.openForm(MESSAGE, "fill"))).toBe(
      "form",
    );
    expect(channel.now().side).toMatchObject({ messageId: MESSAGE.id });
    expect(channel.after((panes) => panes.close())).toBe("members");
  });

  it("stays open when the one it took the place of is done late", () => {
    const channel = open();
    channel.after((panes) => panes.openForm(MESSAGE, "fill"));
    const formDone = channel.now().close;
    expect(channel.after((panes) => panes.openPane("search"))).toBe("search");
    expect(channel.after(formDone)).toBe("search");
    expect(page.closed).toEqual([]);
  });

  it("opens everyone's answers over the conversation, naming the form", () => {
    page.params = new URLSearchParams("channel=c1&message=m9");
    const channel = open();
    channel.after((panes) => panes.openForm(MESSAGE, "responses"));
    expect(page.params.toString()).toBe("channel=c1&responses=m1");
    expect(channel.kind()).toBe("members");
  });

  it("opens New event for the people here, over a thread", () => {
    page.params = new URLSearchParams("thread=m1");
    const group = open(GROUP);
    expect(make.asked).toMatchObject({ channel: GROUP, readerIds: READERS });
    const schedule = { template: { key: "m1:tue" } };
    expect(group.after(() => make.asked!.open(schedule))).toBe("schedule");
    expect(group.now().side).toMatchObject({ schedule });
  });

  it("says when New event couldn't open, and leaves the pane as it was", () => {
    page.params = new URLSearchParams("thread=m1");
    const channel = open();
    expect(channel.after(() => make.asked!.failed(new Error("down")))).toBe(
      "thread",
    );
    expect(toasted).toHaveBeenCalledWith({
      line: expect.stringContaining(MAKE_FIND_TIME_EVENT_FAILED),
    });
  });
});

describe("the shell's panel opening beside", () => {
  it("steps the open pane out of sight until it closes", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    panelBeside(true);
    expect(channel.after(() => undefined)).toBeNull();
    panelBeside(false);
    expect(channel.after(() => undefined)).toBe("search");
  });

  it("leaves it there while something else covers the conversation", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    panelBeside(true);
    channel.after(() => undefined);
    page.frame = { room: false, spot: "hidden" };
    expect(channel.after(() => undefined)).toBeNull();
    page.frame = { room: false };
    expect(channel.after(() => undefined)).toBeNull();
  });

  it("shows a pane opened after it", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    panelBeside(true);
    channel.after(() => undefined);
    page.params = new URLSearchParams("thread=m9");
    expect(channel.after(() => undefined)).toBe("thread");
  });
});

describe("something opened from the conversation", () => {
  const atItsSide = (at: object) => {
    page.frame = at;
  };

  it("gives the conversation the middle for a message in it, with the search at its side", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    page.showsResult = true;
    atItsSide({ spot: "side", aside: true, room: false });
    channel.after(() => undefined);
    channel.after((panes) => panes.goToUnder("m7"));
    expect(page.cleared).toBe(1);
    expect(page.params.toString()).toBe("pane=search&message=m7");
    page.showsResult = false;
    atItsSide({});
    expect(channel.after(() => undefined)).toBe("search");
  });

  it("hides the pane beside it, which is back when that closes", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    atItsSide({ taken: true });
    expect(channel.after(() => undefined)).toBeNull();
    expect(channel.place()).toBe("hidden");
    atItsSide({});
    expect(channel.after(() => undefined)).toBe("search");
  });

  it("stays as the form it was opened over is posted, until Members is pressed for", () => {
    const channel = open();
    channel.after((panes) => panes.openPane("find_time"));
    atItsSide({ taken: true });
    channel.after(() => undefined);
    // Members, left open, is under it again, and nobody asked for that.
    channel.after((panes) => panes.close());
    expect(page.params.toString()).toBe("");
    expect(channel.place()).toBe("hidden");
    expect(page.cleared).toBe(0);
    channel.after((panes) => panes.showMembers());
    expect(page.cleared).toBe(1);
  });

  it("isn't covered by the thread a form was opened from, once that is posted", () => {
    const channel = open();
    channel.after((panes) => panes.openThread(MESSAGE));
    channel.after((panes) => panes.openFormInThread(MESSAGE, "fill"));
    atItsSide({ spot: "side", aside: true, room: false });
    expect(channel.after(() => undefined)).toBeNull();
    expect(channel.after((panes) => panes.close())).toBeNull();
    atItsSide({});
    expect(channel.after(() => undefined)).toBe("thread");
  });

  it("gives its place to a pane pressed for after it", () => {
    const channel = open();
    atItsSide({ taken: true });
    channel.after(() => undefined);
    channel.after((panes) => panes.toggle("search"));
    expect(page.cleared).toBe(1);
  });

  it("leaves only the conversation beside what took the middle, but for a search it came from", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    atItsSide({ spot: "side", aside: true, room: false });
    expect(channel.after(() => undefined)).toBeNull();
    atItsSide({});
    channel.after(() => undefined);
    page.showsResult = true;
    atItsSide({ spot: "side", aside: true, room: false });
    expect(channel.after(() => undefined)).toBe("search");
    expect(channel.now().quiet).toBe(true);
    // A pane they open there has its ways out.
    expect(channel.after((panes) => panes.toggle("pinned"))).toBe("pinned");
    expect(channel.now().quiet).toBe(false);
  });
});

describe("a pane the address names", () => {
  it("opens here, and stays there to be gone Back to", () => {
    page.params = new URLSearchParams("pane=details&item=links");
    const channel = open();
    expect(channel.after(() => undefined)).toBe("links");
    expect(page.params.toString()).toBe("pane=details&item=links");
  });

  it("is taken off where the conversation hasn't got it", () => {
    for (const pane of ["pane=details", "pane=nothing", "pane=form"]) {
      page.params = new URLSearchParams(`channel=g1&${pane}`);
      const group = open(GROUP);
      expect(group.after(() => undefined)).toBeNull();
      expect(page.params.toString()).toBe("channel=g1");
    }
    expect(page.moved).toEqual(["replace", "replace", "replace"]);
  });

  it("is Members as the member leaves them, where they are left open", () => {
    document.cookie = "frapp_chat_members_hidden=1; Path=/";
    page.params = new URLSearchParams("channel=c1&pane=members");
    const channel = open();
    expect(channel.after(() => undefined)).toBe("members");
    expect(page.params.toString()).toBe("channel=c1");
    expect(channel.now().top).toBe(false);
  });
});

describe("the pane Escape leaves", () => {
  it("is the one opened last, and not Members left open", () => {
    const channel = open();
    expect(channel.kind()).toBe("members");
    expect(channel.now().top).toBe(false);
    channel.after((panes) => panes.toggle("details"));
    channel.after((panes) => panes.openFromDetails("members"));
    expect(channel.now().top).toBe(true);
    expect(channel.now().drawn.map(({ top }) => top)).toEqual([false, true]);
    channel.after((panes) => panes.openThread(MESSAGE));
    expect(channel.now().top).toBe(true);
  });

  it("is not one beside a conversation at the side, or under the shell's panel", () => {
    const channel = open();
    page.showsResult = true;
    channel.after((panes) => panes.toggle("search"));
    page.frame = { spot: "side", aside: true, room: false };
    channel.after(() => undefined);
    expect(channel.now().top).toBe(false);
    narrowWindow();
    page.panelOpen = true;
    page.params = new URLSearchParams("pane=search");
    expect(open().now().top).toBe(false);
  });
});

describe("a message the address names", () => {
  it("is this conversation's, or the open thread's to go to and take off", () => {
    page.params = new URLSearchParams("message=m2");
    expect(open().now()).toMatchObject({ named: "m2", threadSeek: null });
    page.params = new URLSearchParams("thread=m1&message=m2");
    const channel = open();
    expect(channel.now()).toMatchObject({ named: null, threadSeek: "m2" });
    channel.after((panes) => panes.threadSought("m2"));
    expect(channel.now().threadSeek).toBeNull();
    expect(channel.kind()).toBe("thread");
  });
});

describe("a narrow window", () => {
  it("puts any pane over the conversation, which closing it gives back", () => {
    expect(open().place()).toBe("beside");
    narrowWindow();
    page.params = new URLSearchParams("thread=m1");
    const channel = open();
    expect(channel.place()).toBe("over");
    expect(channel.now().covers).toBe(true);
    expect(channel.after((panes) => panes.closeSide())).toBeNull();
    channel.after((panes) => panes.showMembers());
    expect(channel.after((panes) => panes.closeSide())).toBeNull();
    channel.after((panes) => panes.toggle("search"));
    expect(channel.after((panes) => panes.closeSide())).toBeNull();
  });

  it("uncovers the conversation from a thread and Members both", () => {
    narrowWindow();
    const channel = open();
    channel.after((panes) => panes.openThread(MESSAGE));
    expect(channel.after((panes) => panes.uncover())).toBeNull();
    channel.after((panes) => panes.showMembers());
    expect(channel.after((panes) => panes.uncover())).toBeNull();
  });

  it("goes to a message from a pane over it in a step, so Back is the pane again", () => {
    const wide = open();
    wide.after((panes) => panes.toggle("search"));
    expect(wide.after((panes) => panes.uncover())).toBe("search");
    narrowWindow();
    const narrow = open();
    narrow.after((panes) => panes.toggle("search"));
    expect(narrow.after((panes) => panes.goToUnder("m7"))).toBeNull();
    expect(page.params.toString()).toBe("message=m7");
    expect(page.moved.at(-1)).toBe("push");
  });
});
