import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WEB_PRESS_NAME_ATTRIBUTE } from "@repo/observability";
import { SCRIM_CLASS } from "@repo/ui/web/dialog";
import { SEARCH_WORDS } from "@repo/validation";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const announcements = { id: "ch1", name: "announcements", type: "text" };
const state = vi.hoisted(() => ({
  permissions: ["members:view"] as string[],
  searchedFor: [] as string[],
  lagging: false,
  /** The search waits out the rate limit. */
  held: false,
  channelName: "announcements",
  resources: null as unknown,
  kind: "chapter",
  filesEnabled: [] as boolean[],
  askAccess: "no" as "yes" | "no" | "unknown",
  startThread: vi.fn(),
  searchData: undefined as unknown,
}));

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../ask/ask-host", () => ({
  useAskHost: () => ({ access: state.askAccess }),
}));
vi.mock("./shell-panel", () => ({
  useShellPanel: () => ({ startThread: state.startThread }),
}));

vi.mock("@repo/hooks/use-channel-jump", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-channel-jump")>()),
  useChannelJump: () => ({
    channels: [{ ...announcements, name: state.channelName }],
    findChannels: [
      { ...announcements, name: state.channelName, category: undefined },
    ],
    unread: [],
    recent: [],
    countsKnown: true,
    countsFor: () => undefined,
    looksUnread: () => false,
    isMuted: () => false,
    categoryOf: () => undefined,
  }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({
    data: { name: "Northfield", enabled_modules: {}, kind: state.kind },
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useCurrentUser: () => ({ data: { id: "u1" } }),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-debounced-value", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-debounced-value")>()),
  useDebouncedValue: <T,>(value: T) => (state.lagging ? "" : value) as T,
}));
vi.mock("@repo/hooks/resources-view", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@repo/hooks/resources-view")>();
  const { prepareResourceSearch, searchResources } = await vi.importActual<
    typeof import("@repo/hooks/resources-browse")
  >("@repo/hooks/resources-browse");
  return {
    ...actual,
    useFindDocuments: (query: string, enabled: boolean) => {
      state.filesEnabled.push(enabled);
      const index = (
        state.resources as {
          index: ReturnType<typeof buildResourceIndex> | null;
        }
      ).index;
      return {
        documents:
          enabled && index
            ? searchResources(
                index,
                prepareResourceSearch(index.documents),
                query,
              )
            : undefined,
        loading: false,
        failed: false,
        error: undefined,
        retrying: false,
        retry: () => undefined,
      };
    },
  };
});
vi.mock("@repo/hooks/use-settings-pages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-settings-pages")>()),
  useSettingsPages: () => ({
    pages: [],
    ready: true,
    context: {
      platform: "web",
      permissions: state.permissions,
      aiAvailable: true,
      isModuleEnabled: () => true,
    },
  }),
}));
vi.mock("@repo/hooks/use-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-search")>()),
  useSearch: (query: string) => {
    state.searchedFor.push(query);
    return {
      data: state.searchData,
      isFetching: state.held,
      isError: false,
    };
  },
}));
vi.mock("@repo/hooks/search-pace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/search-pace")>()),
  useSearchHeld: () => state.held,
}));
// By its file: the package's `./*` export names only `.ts` modules.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useActiveChapterId: () => "c1",
  }),
);

import { buildResourceIndex } from "@repo/hooks";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { useFileFrom } from "../resources/file-from";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { FindDialog } from "./find-dialog";

/** A library of one folder and one file, as Resources reads it. */
function library(): unknown {
  const folder = {
    id: "f1",
    name: "Rush",
    who_can_see: null,
    drive_folder_id: null,
    pinned_at: null,
  };
  const file = {
    id: "d1",
    title: "Banquet seating chart",
    folder: "Rush",
    uploaded_by: "u2",
    created_at: "2026-10-25T12:00:00Z",
    content_type: "application/pdf",
    storage_path: "c1/d1.pdf",
    meeting_id: null,
    drive_modified_at: null,
  };
  return {
    index: buildResourceIndex([folder], [file]),
    loading: false,
  };
}

const NO_LIBRARY = { index: null, loading: false };

function draw() {
  const onOpenChannel = vi.fn();
  const onNavigate = vi.fn();
  render(
    <FindDialog
      open
      onOpenChange={vi.fn()}
      onNavigate={onNavigate}
      onOpenChannel={onOpenChannel}
    />,
  );
  return {
    user: userEvent.setup(),
    onOpenChannel,
    onNavigate,
    field: screen.getByPlaceholderText("Search Northfield"),
  };
}

/** Search (R10Find, R10FindTyped, R15Shell's empty search), as drawn. */
describe("the search dialog", () => {
  // A date is said without its year only in that year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    state.permissions = ["members:view"];
    state.askAccess = "no";
    state.startThread.mockReset();
    state.searchedFor = [];
    state.lagging = false;
    state.held = false;
    state.channelName = "announcements";
    state.resources = NO_LIBRARY;
    state.kind = "chapter";
    state.filesEnabled = [];
    state.searchData = undefined;
  });

  it("dims the page behind it as every dialog does", () => {
    draw();
    const scrim = document.querySelector(
      '[data-state="open"]:not([role="dialog"])',
    );
    expect(scrim).toHaveClass(...SCRIM_CLASS.split(" "));
  });

  it("never reads files for a space without Resources, such as a council's", async () => {
    state.kind = "council";
    state.resources = library();
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(state.filesEnabled.every((enabled) => !enabled)).toBe(true);
    expect(screen.queryByRole("button", { name: "Documents" })).toBeNull();
    expect(screen.queryByText(/Banquet seating chart/)).toBeNull();
  });

  it("finds a file in Resources' library, and opens it in the viewer (3C4, 3C7)", async () => {
    state.resources = library();
    const { user, field, onNavigate } = draw();
    await user.type(field, "banquet");
    const option = await screen.findByRole("option", {
      name: /Banquet seating chart/,
    });
    expect(option).toHaveTextContent("PDF · Rush · October 25");
    await user.click(option);
    expect(onNavigate).toHaveBeenCalledWith("/documents?document=d1");
    // Its viewer records that it was opened from here.
    const { result } = renderHook(() => useFileFrom("d1"));
    expect(result.current).toBe("find");
  });

  it("never calls a miss before the typed words have gone out", async () => {
    state.lagging = true;
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(screen.queryByText('Nothing for "banquet"')).toBeNull();
    expect(screen.getByText("Searching")).toBeInTheDocument();
  });

  it("says that it asks again after too many searches, above what it found here", async () => {
    state.held = true;
    const { user, field } = draw();
    await user.type(field, "ann");
    const line = screen.getByRole("status");
    expect(line).toHaveTextContent(SEARCH_WORDS.tooMany);
    const found = screen.getByRole("option", { name: /announcements/ });
    expect(
      line.compareDocumentPosition(found) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("says only channels were looked through under three letters", async () => {
    const { user, field } = draw();
    await user.type(field, "zq");
    expect(await screen.findByText("Looked in channels")).toBeInTheDocument();
  });

  it("names what it searches, and has the field ready to type in", () => {
    const { field } = draw();
    expect(field).toHaveFocus();
  });

  it("finds a channel by its name, and opens it", async () => {
    const { user, field, onOpenChannel } = draw();
    await user.type(field, "annou");
    await user.click(
      await screen.findByRole("option", { name: /announcements/ }),
    );
    expect(onOpenChannel).toHaveBeenCalledWith("ch1");
  });

  it("draws emoji in a result as Noto's, keeping the words (#6735)", async () => {
    state.channelName = "announcements 📣";
    const { user, field } = draw();
    await user.type(field, "annou");
    const option = await screen.findByRole("option", { name: /announcements/ });
    expect(option).toHaveTextContent("announcements 📣");
    expect(option.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f4e3.png",
    );
  });

  it("repeats the word on a miss, and says where it looked", async () => {
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(
      await screen.findByText('Nothing for "banquet"'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Looked in /)).toBeInTheDocument();
  });

  it("finds a setting, named by where it lives in Settings (#6456)", async () => {
    const { user, field, onNavigate } = draw();
    await user.type(field, "quiet hours");
    const option = await screen.findByRole("option", { name: /Quiet hours/ });
    expect(option).toHaveTextContent("Notifications");
    await user.click(option);
    // Its page in Settings, built in 3F2 (#7444).
    expect(onNavigate).toHaveBeenCalledWith("/settings/notifications");
  });

  it("finds no chapter setting a member can't change", async () => {
    const { user, field } = draw();
    await user.type(field, "roles");
    await screen.findByText(/^Looked in /);
    expect(screen.queryByRole("option", { name: /Roles/ })).toBeNull();
  });

  it("finds no setting in a council's space, whatever its grants (#7695)", async () => {
    state.kind = "council";
    state.permissions = ["*"];
    const { user, field } = draw();
    await user.type(field, "quiet hours");
    await screen.findByText(/^Looked in /);
    expect(screen.queryByRole("option", { name: /Quiet hours/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
  });

  it("hands the words to Frapp Intelligence for someone who may ask", async () => {
    state.permissions = ["members:view", "ai:use"];
    state.askAccess = "yes";
    const { user, field, onNavigate } = draw();
    await user.type(field, "banquet");
    const row = await screen.findByRole("option", {
      name: 'Ask Frapp Intelligence about "banquet"',
    });
    // Recorded under a fixed name, never with the words searched for.
    expect(row).toHaveAttribute(WEB_PRESS_NAME_ATTRIBUTE, "Ask about a search");
    await user.click(row);
    // A new thread beside the page, with the words in its field (#7427).
    expect(state.startThread).toHaveBeenCalledWith({ words: "banquet" });
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("offers no Ask row to a member without Frapp Intelligence (#7427)", async () => {
    // The role may use it, but the chapter has Frapp Intelligence off.
    state.permissions = ["members:view", "ai:use"];
    state.askAccess = "no";
    const { user, field } = draw();
    await user.type(field, "banquet");
    await screen.findByText(/^Looked in /);
    expect(
      screen.queryByRole("option", { name: /Ask Frapp Intelligence/ }),
    ).toBeNull();
  });

  it("opens a message result at that message in its channel", async () => {
    state.searchData = {
      payload: {
        messages: [
          {
            id: "m1",
            channel_id: "ch1",
            content: "Banquet RSVP deadline",
            created_at: "2026-10-25T12:00:00Z",
          },
        ],
      },
    };
    const { user, field, onOpenChannel } = draw();
    await user.type(field, "banquet");
    await user.click(
      await screen.findByRole("option", { name: /Banquet RSVP deadline/ }),
    );
    expect(onOpenChannel).toHaveBeenCalledWith("ch1", "m1");
  });

  it("falls back to the channel when a message result has no message id, and skips null channel id", async () => {
    state.searchData = {
      payload: {
        messages: [
          {
            channel_id: "ch1",
            content: "Banquet update without id",
            created_at: "2026-10-25T12:00:00Z",
          },
          {
            id: "m2",
            channel_id: null,
            content: "Banquet orphan message",
            created_at: "2026-10-25T12:00:00Z",
          },
        ],
      },
    };
    const { user, field, onOpenChannel } = draw();
    await user.type(field, "banquet");
    await user.click(
      await screen.findByRole("option", { name: /Banquet update without id/ }),
    );
    expect(onOpenChannel).toHaveBeenCalledWith("ch1");
    onOpenChannel.mockClear();
    await user.click(
      await screen.findByRole("option", { name: /Banquet orphan message/ }),
    );
    expect(onOpenChannel).not.toHaveBeenCalled();
  });

  it("opens an event result directly, falling back to Calendar when id is missing", async () => {
    state.searchData = {
      payload: {
        events: [
          { id: "e1", name: "Spring banquet" },
          { name: "Mystery banquet" },
        ],
      },
    };
    const { user, field, onNavigate } = draw();
    await user.type(field, "banquet");
    await user.click(
      await screen.findByRole("option", { name: /Spring banquet/ }),
    );
    expect(onNavigate).toHaveBeenCalledWith("/events?event=e1");
    onNavigate.mockClear();
    await user.click(
      await screen.findByRole("option", { name: /Mystery banquet/ }),
    );
    expect(onNavigate).toHaveBeenCalledWith("/events");
  });

  it.each([
    ["an event", /Spring banquet/, "/events?event=e1", "side"],
    ["a file", /Banquet seating chart/, "/documents?document=d1", "middle"],
  ])(
    "opens %s over the page, which Back shows whole again",
    async (_what, name, address, at) => {
      state.resources = library();
      state.searchData = {
        payload: { events: [{ id: "e1", name: "Spring banquet" }] },
      };
      inShell({
        at: "/messages",
        draw: (page) => <h1>{page.address}</h1>,
        sidebar: (open) => (
          <FindDialog
            open
            onOpenChange={vi.fn()}
            onNavigate={open}
            onOpenChannel={vi.fn()}
          />
        ),
      });
      await userEvent.type(
        screen.getByPlaceholderText("Search Northfield"),
        "banquet",
      );
      await userEvent.click(await screen.findByRole("option", { name }));
      await waitFor(() => expect(spotOf(screen.getByText(address))).toBe(at));
      expect(spotOf(screen.getByText("/messages"))).toBe(
        at === "side" ? "middle" : "side",
      );
      await goBack();
      expect(shown()).toMatchObject({ address: "/messages", over: null });
    },
  );

  describe("opened by the keyboard", () => {
    function Searches({ open }: { open: (address: string) => void }) {
      const [finding, setFinding] = useState(false);
      const button = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={button} onClick={() => setFinding(true)}>
            Search
          </button>
          <span onKeyDown={() => setFinding(true)}>A key anywhere</span>
          {finding ? (
            <FindDialog
              open
              button={button}
              onOpenChange={setFinding}
              onNavigate={open}
              onOpenChannel={vi.fn()}
            />
          ) : null}
        </>
      );
    }
    const page = () =>
      inShell({
        at: "/messages",
        draw: ({ address }) => (
          <Pane>
            <PaneHeader title={address} />
          </Pane>
        ),
        sidebar: (open) => <Searches open={open} />,
      });
    const button = () => screen.getByRole("button", { name: "Search" });
    const opens = async () => {
      page();
      button().focus();
      await userEvent.keyboard("{Enter}");
      const field = await screen.findByPlaceholderText("Search Northfield");
      await waitFor(() => expect(field).toHaveFocus());
    };

    it("hands the focus to what it opens, which gives it back to its button", async () => {
      state.resources = library();
      state.searchData = {
        payload: { events: [{ id: "e1", name: "Spring banquet" }] },
      };
      await opens();
      await userEvent.keyboard("spring");
      await screen.findByRole("option", { name: /Spring banquet/ });
      await userEvent.keyboard("{Enter}");
      await waitFor(() =>
        expect(
          screen.getByRole("group", { name: "/events?event=e1" }),
        ).toHaveFocus(),
      );
      // Once Search has closed, and given the focus back to no one.
      await act(() => new Promise((done) => setTimeout(done, 20)));
      expect(
        screen.getByRole("group", { name: "/events?event=e1" }),
      ).toHaveFocus();
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(button()).toHaveFocus());
      expect(shown()).toMatchObject({ address: "/messages", over: null });
    });

    it("gives the focus back to its button as it closes", async () => {
      await opens();
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(button()).toHaveFocus());
      // And where a key opened it, with the focus on nothing.
      cleanup();
      page();
      fireEvent.keyDown(screen.getByText("A key anywhere"));
      await screen.findByPlaceholderText("Search Northfield");
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(button()).toHaveFocus());
    });
  });

  it("looks only through channels, settings and files for someone who can't see the roster", async () => {
    state.permissions = [];
    const { user, field } = draw();
    await user.type(field, "banquet");
    expect(state.searchedFor.every((query) => query === "")).toBe(true);
    expect(
      await screen.findByText("Looked in channels, settings and documents"),
    ).toBeInTheDocument();
  });

  it("says when part of the search ran out of time, never that there is nothing (#8591)", async () => {
    state.searchData = { payload: {}, timedOutSources: ["members"] };
    const { user, field } = draw();
    await user.type(field, "zzzz");
    const card = await screen.findByRole("alert");
    expect(card).toHaveTextContent("Search didn't finish");
    expect(
      within(card).getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Nothing for/)).toBeNull();
  });
});
