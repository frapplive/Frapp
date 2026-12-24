import type { ReactNode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({
  chapter: undefined as
    { enabled_modules?: Record<string, boolean>; kind?: string } | undefined,
  permissions: undefined as string[] | undefined,
  network: "ONLINE" as "ONLINE" | "DEGRADED" | "OFFLINE",
  transport: null as null | "polling" | "reconnecting" | "offline",
  conversations: 0,
  due: 0,
  eventOn: false,
}));

const prefetch = vi.hoisted(() => vi.fn());
vi.mock("./use-prefetch-pages", () => ({ usePrefetchPages: () => prefetch }));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@repo/hooks", () => ({
  useCurrentChapter: () => ({ data: data.chapter }),
  useMyPermissions: () => ({ data: { permissions: data.permissions } }),
}));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  return {
    shellLook,
    useShellLook: () => shellLook(data.chapter as never, data.permissions),
  };
});
vi.mock("@repo/hooks/tab-counts", () => ({
  useChatTabCounts: () => ({ pings: 0, conversations: data.conversations }),
  useDueTaskCount: () => data.due,
}));
vi.mock("@repo/hooks/now-or-next", () => ({
  useNowOrNext: ({ enabled }: { enabled: boolean }) =>
    enabled && data.eventOn ? { kind: "now", rows: [] } : null,
}));
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useOpenChatTransport: () => data.transport,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ state: data.network }),
}));
// Each has its own spec; here they only hold their place.
vi.mock("./chapter-button", () => ({
  ChapterButton: () => <span>Northfield</span>,
}));
vi.mock("./account-menu", () => ({
  AccountMenu: () => <span>Your menu</span>,
}));
vi.mock("./channel-list", () => ({
  ChannelList: () => <span>The channel list</span>,
}));
vi.mock("./recording-row", () => ({
  RecordingRow: ({ form }: { form: string }) => <span>Recording, {form}</span>,
}));
vi.mock("./home-sections", () => ({ OnDot: () => <i data-on-dot /> }));

import { CHANNEL_LIST_WORDS, CHANNELS_HOME_WORDS } from "@repo/validation";
import { Sidebar } from "./sidebar";

function draw(
  form: "full" | "rail" = "full",
  currentRow: "messages" | "chapters" | "calendar" | "more" | null = null,
) {
  return render(
    <Sidebar
      form={form}
      currentRow={currentRow}
      newOpen={false}
      onNew={vi.fn()}
      onOpenChannel={vi.fn()}
      onNavigate={vi.fn()}
      onSearch={vi.fn()}
      bell={<button type="button">Notifications</button>}
    />,
  );
}

const places = () =>
  within(screen.getByRole("navigation", { name: "Frapp" }))
    .getAllByRole("link")
    .map((link) => link.getAttribute("aria-label") ?? link.textContent);

// On every page but the meeting's own, it is the one way back to a recording.
it.each(["full", "rail"] as const)(
  "holds the recording's row (#8011): %s",
  (form) => {
    draw(form);
    expect(screen.getByText(`Recording, ${form}`)).toBeTruthy();
  },
);

/** The sidebar by place (R10ChapterWeb, R10MenuB): what each person has. */
describe("the sidebar's places", () => {
  beforeEach(() => {
    data.chapter = { enabled_modules: {}, kind: "chapter" };
    data.permissions = [];
    data.network = "ONLINE";
    data.transport = null;
  });

  it("gives a member with no permissions Messages, Calendar and Resources, and no More", () => {
    draw();
    expect(places()).toEqual(["Messages", "Calendar", "Resources"]);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  it("puts the Directory, Recruitment and Photos under More for those who have them", async () => {
    data.permissions = ["members:view", "rush:view"];
    const user = userEvent.setup();
    draw();
    await user.click(screen.getByRole("button", { name: "More" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((row) => row.textContent),
    ).toEqual(["Directory", "Recruitment", "Photos"]);
  });

  it("leaves out a place the chapter turned off", () => {
    data.chapter = { enabled_modules: { events: false }, kind: "chapter" };
    draw();
    expect(places()).toEqual(["Messages", "Resources"]);
  });

  it("gives a council with no grants Messages alone", () => {
    data.chapter = { enabled_modules: {}, kind: "council" };
    draw();
    expect(places()).toEqual(["Messages"]);
  });

  it("gives a council's member its Chapters after Messages, lit there (#7695)", () => {
    data.chapter = { enabled_modules: {}, kind: "council" };
    data.permissions = ["members:view"];
    draw("full", "chapters");
    expect(places()).toEqual(["Messages", "Calendar", "Chapters"]);
    expect(screen.getByRole("link", { name: /Calendar/ })).toHaveAttribute(
      "href",
      "/council-events",
    );
    expect(screen.getByRole("link", { name: /Chapters/ })).toHaveAttribute(
      "href",
      "/chapters",
    );
    expect(screen.getByRole("link", { name: /Chapters/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("never gives a chapter's member a Chapters row", () => {
    data.permissions = ["members:view"];
    draw();
    expect(places()).not.toContain("Chapters");
  });

  it("lights the open page's row, and names each row on the rail", () => {
    draw("rail", "calendar");
    expect(screen.getByRole("link", { name: "Calendar" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Messages" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it.each(["rail", "full"] as const)(
    "puts the open page's row on the held lens in the chapter's colour, in the %s sidebar (#6707)",
    (form) => {
      draw(form, "calendar");
      const open = screen.getByRole("link", { name: "Calendar" });
      const rest = screen.getByRole("link", { name: "Messages" });
      expect(open).toHaveClass("fr:bg-held", "fr:text-accent-text");
      expect(rest).not.toHaveClass("fr:bg-held");
      expect(rest).not.toHaveClass("fr:text-accent-text");
    },
  );

  it("keeps the channel list in the full sidebar", () => {
    draw("full");
    expect(screen.getByText("The channel list")).toBeInTheDocument();
  });
});

/** The one connection indicator, beside the bell (#6447). */
/** New opens Frapp Intelligence's page, in both forms of the sidebar. */
/** The counts on the places (#8300), the phone's tabs' rules. */
describe("the sidebar's counts", () => {
  beforeEach(() => {
    data.chapter = { enabled_modules: {} };
    data.permissions = [];
    data.conversations = 0;
    data.due = 0;
  });

  it("counts new conversations on Messages and due tasks on Calendar, and says so", () => {
    data.conversations = 1;
    data.due = 2;
    draw();
    const nav = within(screen.getByRole("navigation", { name: "Frapp" }));
    const messages = nav.getByRole("link", { name: /^Messages/ });
    const calendar = nav.getByRole("link", { name: /^Calendar/ });
    expect(messages).toHaveTextContent("Messages1, 1 new");
    expect(calendar).toHaveTextContent("Calendar2, 2 due");
    expect(nav.getByRole("link", { name: /^Resources/ })).toHaveTextContent(
      /^Resources$/,
    );
  });

  it("draws no count at zero", () => {
    draw();
    const nav = within(screen.getByRole("navigation", { name: "Frapp" }));
    expect(nav.getByRole("link", { name: /^Calendar/ })).toHaveTextContent(
      /^Calendar$/,
    );
  });

  it("names the count with the row on the rail", () => {
    data.due = 3;
    draw("rail");
    expect(places()).toContain("Calendar, 3 due");
    expect(places()).toContain("Messages");
  });
});

describe("the sidebar's New", () => {
  beforeEach(() => {
    data.chapter = { enabled_modules: {}, kind: "chapter" };
    data.permissions = [];
    data.network = "ONLINE";
    data.transport = null;
  });

  it.each(["full", "rail"] as const)(
    "opens New from the %s sidebar",
    async (form) => {
      const onNew = vi.fn();
      const user = userEvent.setup();
      render(
        <Sidebar
          form={form}
          currentRow={null}
          newOpen={false}
          onNew={onNew}
          onOpenChannel={vi.fn()}
          onNavigate={vi.fn()}
          onSearch={vi.fn()}
          bell={<button type="button">Notifications</button>}
        />,
      );
      await user.click(screen.getByRole("button", { name: "New" }));
      expect(onNew).toHaveBeenCalledTimes(1);
    },
  );
});

/** Only the open page's row wears the chapter's colour: New is beside it. */
it("holds New in grey while it is open", () => {
  render(
    <Sidebar
      form="full"
      currentRow={null}
      newOpen
      onNew={vi.fn()}
      onOpenChannel={vi.fn()}
      onNavigate={vi.fn()}
      onSearch={vi.fn()}
      bell={<button type="button">Notifications</button>}
    />,
  );
  const button = screen.getByRole("button", { name: "New", pressed: true });
  expect(button.className).not.toContain("accent");
});

describe("the connection mark", () => {
  beforeEach(() => {
    data.chapter = { enabled_modules: {}, kind: "chapter" };
    data.permissions = [];
    data.network = "ONLINE";
    data.transport = null;
  });

  it("draws nothing while the connection is fine", () => {
    draw();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /offline|connection/i }),
    ).toBeNull();
  });

  it("says offline in a sentence, and opens it on a press", async () => {
    data.network = "OFFLINE";
    const user = userEvent.setup();
    draw();
    const sentence = "You're offline. Showing cached data.";
    expect(screen.getByRole("alert")).toHaveTextContent(sentence);
    await user.click(screen.getByRole("button", { name: sentence }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(sentence);
    // A click outside closes it (#6673).
    await user.click(document.body);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says the app's state over the open chat's, never both", () => {
    data.network = "DEGRADED";
    data.transport = "reconnecting";
    draw("rail");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Slow connection. Some features may be delayed.",
    );
  });

  it("says on the rail that an event is on, behind the channels' button (#8304)", () => {
    const on = `${CHANNEL_LIST_WORDS.list}, ${CHANNELS_HOME_WORDS.eventOn}`;
    const view = draw("rail");
    expect(screen.queryByRole("button", { name: on })).toBeNull();
    view.unmount();
    data.eventOn = true;
    draw("rail");
    const button = screen.getByRole("button", { name: on });
    expect(button.querySelector("[data-on-dot]")).not.toBeNull();
    data.eventOn = false;
  });
});
