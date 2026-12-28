import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAKE_FIND_TIME_EVENT_FAILED } from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { PanelBesideContext } from "../shell/use-window-form";
import { useConversationPanes } from "./use-conversation-panes";

/**
 * Which pane is open beside a conversation, on its own: what it reads (the
 * address, the window, the shell's panel) is set here, and what it asks of
 * the address changes it.
 */
const page = vi.hoisted(() => ({
  params: new URLSearchParams(),
  form: "wide" as "wide" | "narrow",
  beside: false,
  shellClosed: 0,
  paneAsked: null as { channelId: string; pane: string } | null,
  closed: [] as string[][],
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => page.params }));
vi.mock("@/lib/address/address", () => {
  const set = (names: readonly string[], value?: string) => {
    const next = new URLSearchParams(page.params);
    for (const name of names) {
      if (value === undefined) next.delete(name);
      else next.set(name, value);
    }
    page.params = next;
  };
  return {
    pushAddress: (changes: Record<string, string>) => {
      for (const [name, value] of Object.entries(changes)) set([name], value);
    },
    closeAddress: (names: readonly string[]) => {
      page.closed.push([...names]);
      set(names);
    },
    consumeAddressParam: (name: string) => set([name]),
  };
});
vi.mock("../shell/use-window-form", async () => {
  const { createContext } = await import("react");
  return {
    useWindowForm: () => page.form,
    PanelBesideContext: createContext(false),
  };
});
const shellPanel = vi.hoisted(() => ({ close: () => undefined as void }));
vi.mock("../shell/shell-panel", () => ({ useShellPanel: () => shellPanel }));
vi.mock("../shell/open-channel", () => ({
  useOpenChannelDesk: () => ({ paneAsked: page.paneAsked, paneOpened }),
}));
const paneOpened = () => {
  page.paneAsked = null;
};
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
        <PanelBesideContext.Provider value={page.beside}>
          {children}
        </PanelBesideContext.Provider>
      ),
    },
  );
  const now = () => view.result.current;
  return {
    now,
    kind: () => now().side?.kind ?? null,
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
  page.beside = false;
  page.shellClosed = 0;
  page.paneAsked = null;
  page.closed = [];
  toasted.mockReset();
  shellPanel.close = () => {
    page.shellClosed += 1;
  };
});

describe("Members", () => {
  it("opens with a channel in a wide window, and not with a group or a narrow one", () => {
    expect(open().kind()).toBe("members");
    expect(open(GROUP).kind()).toBeNull();
    page.form = "narrow";
    expect(open().kind()).toBeNull();
  });

  it("remembers being closed in a wide window's channel alone", () => {
    const group = open(GROUP);
    expect(group.after((panes) => panes.showMembers())).toBe("members");
    expect(group.after((panes) => panes.closeMembers())).toBeNull();
    expect(open().kind()).toBe("members");
    const channel = open();
    expect(channel.after((panes) => panes.closeMembers())).toBeNull();
    expect(open().kind()).toBeNull();
  });

  it("asked for beside the shell's panel, is remembered for the window without it", () => {
    document.cookie = "frapp_chat_members_hidden=1; Path=/";
    page.form = "narrow";
    page.beside = true;
    const channel = open();
    channel.after((panes) => panes.showMembers());
    expect(page.shellClosed).toBe(1);
    page.form = "wide";
    page.beside = false;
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
    expect(channel.after((panes) => panes.toggle("pinned"))).toBe("members");
  });

  it("takes the place of a thread, whose reply leaves the address with it", () => {
    page.params = new URLSearchParams("thread=m1&message=m2");
    const channel = open();
    expect(channel.kind()).toBe("thread");
    expect(channel.after((panes) => panes.toggle("search"))).toBe("search");
    expect(page.closed).toEqual([["thread", "message"]]);
  });

  it("waits under a thread opened from it, unless a card had opened it", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    expect(channel.after((panes) => panes.openThread(MESSAGE))).toBe("thread");
    expect(channel.after((panes) => panes.closeThread())).toBe("search");
    channel.after((panes) => panes.openForm(MESSAGE, "answer" as never));
    channel.after((panes) => panes.openThread(MESSAGE));
    expect(channel.after((panes) => panes.closeThread())).toBe("members");
  });
});

describe("a pane from a card", () => {
  it("opens a form over a thread, and closes back to Members", () => {
    page.params = new URLSearchParams("thread=m1");
    const channel = open();
    expect(
      channel.after((panes) => panes.openForm(MESSAGE, "answer" as never)),
    ).toBe("form");
    expect(channel.now().side).toMatchObject({ message: MESSAGE });
    expect(channel.after((panes) => panes.close())).toBe("members");
  });

  it("opens New event for the people here, over a thread", () => {
    page.params = new URLSearchParams("thread=m1");
    const group = open(GROUP);
    expect(make.asked).toMatchObject({ channel: GROUP, readerIds: READERS });
    const schedule = { template: {} };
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
    page.beside = true;
    page.form = "narrow";
    expect(channel.after(() => undefined)).toBeNull();
    page.beside = false;
    page.form = "wide";
    expect(channel.after(() => undefined)).toBe("search");
  });

  it("shows a pane opened after it", () => {
    const channel = open();
    channel.after((panes) => panes.toggle("search"));
    page.beside = true;
    page.form = "narrow";
    channel.after(() => undefined);
    page.params = new URLSearchParams("thread=m9");
    expect(channel.after(() => undefined)).toBe("thread");
  });
});

describe("a pane the sidebar asks for", () => {
  it("opens once here, over a thread, and is answered", () => {
    page.params = new URLSearchParams("thread=m1");
    page.paneAsked = { channelId: "c1", pane: "pinned" };
    const channel = open();
    expect(channel.after(() => undefined)).toBe("pinned");
    expect(page.paneAsked).toBeNull();
    expect(page.shellClosed).toBe(1);
    expect(channel.after((panes) => panes.close())).toBe("members");
  });

  it("is left for the conversation it names, and no direct one has details", () => {
    page.paneAsked = { channelId: "c2", pane: "pinned" };
    expect(open().kind()).toBe("members");
    page.paneAsked = { channelId: "g1", pane: "details" };
    expect(open(GROUP).kind()).toBeNull();
    // Never taken: nothing was opened for it.
    expect(page.paneAsked).not.toBeNull();
    expect(page.shellClosed).toBe(0);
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

  it("gives the middle back in a narrow window alone", () => {
    for (const form of ["narrow", "wide"] as const) {
      page.form = form;
      page.params = new URLSearchParams();
      const channel = open(GROUP);
      channel.after((panes) => panes.toggle("search"));
      page.params = new URLSearchParams("message=m2");
      expect(channel.after(() => undefined)).toBe(
        form === "narrow" ? null : "search",
      );
    }
  });
});

describe("a narrow window", () => {
  it("goes back from any pane, and a wide one has no way back", () => {
    expect(open().now().backTo("# general")).toBeUndefined();
    page.form = "narrow";
    page.params = new URLSearchParams("thread=m1");
    const channel = open();
    const goBack = (panes: ReturnType<typeof channel.now>) =>
      panes.backTo("# general")?.onBack();
    expect(channel.now().backTo("# general")?.to).toBe("# general");
    expect(channel.after(goBack)).toBeNull();
    channel.after((panes) => panes.showMembers());
    expect(channel.after(goBack)).toBeNull();
    channel.after((panes) => panes.toggle("search"));
    expect(channel.after(goBack)).toBeNull();
  });

  it("uncovers the conversation from a thread and Members both", () => {
    page.form = "narrow";
    const channel = open();
    channel.after((panes) => panes.showMembers());
    channel.after((panes) => panes.openThread(MESSAGE));
    expect(channel.kind()).toBe("thread");
    expect(channel.after((panes) => panes.uncover())).toBeNull();
  });

  it("only there does going to a message close the pane it was in", () => {
    const wide = open();
    wide.after((panes) => panes.toggle("search"));
    expect(wide.after((panes) => panes.giveMiddleBack())).toBe("search");
    expect(wide.after((panes) => panes.uncover())).toBe("search");
    page.form = "narrow";
    const narrow = open();
    narrow.after((panes) => panes.toggle("search"));
    expect(narrow.after((panes) => panes.giveMiddleBack())).toBeNull();
  });
});

describe("an old link to a channel's settings (pane=details)", () => {
  it("opens the details once and takes the mark off the address", () => {
    page.params = new URLSearchParams("pane=details");
    const channel = open();
    expect(channel.after(() => undefined)).toBe("details");
    expect(page.params.get("pane")).toBeNull();
    expect(channel.after((panes) => panes.close())).toBe("members");
    page.params = new URLSearchParams("pane=details");
    expect(open(GROUP).kind()).toBeNull();
    expect(page.params.get("pane")).toBe("details");
  });
});
