import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ATTACHED,
  ATTACHED_ANSWERS,
  ATTACH_CANDIDATES,
  useAttachedEvent,
} from "@repo/hooks/event-attachments-fixtures";
import type { FrappLink, FrappLinkResolved } from "@repo/validation";
import { HoverWords } from "@repo/ui/web/hover-word";
import { inShell, spotOf } from "@/tests/in-shell";
import { EventAttachments } from "./event-attachments";

/**
 * What is attached to an event (#7924, #7974) on web: what a member reads,
 * what an editor attaches, uploads, renames and removes, and each row's
 * menu. The rules are `@repo/hooks/event-attachments`' own spec; here, that
 * the page draws them and each press reaches one.
 */

const state = vi.hoisted(() => ({
  resolved: new Map(),
  loading: false,
  candidates: [] as never[],
  documentsOn: true,
  send: vi.fn(),
  download: vi.fn(),
  copyAddress: vi.fn(),
  copyPageLink: vi.fn(),
  toast: vi.fn(),
  links: [] as FrappLink[],
}));

vi.mock("@repo/hooks/use-frapp-links", async (original) => ({
  ...(await original<typeof import("@repo/hooks/use-frapp-links")>()),
  ...(await import("@repo/hooks/event-attachments-fixtures")).frappLinksMock(
    state,
  ),
}));
vi.mock("@repo/hooks/chapter-gates", async (original) => ({
  ...(await original<typeof import("@repo/hooks/chapter-gates")>()),
  useDocumentsOn: () => state.documentsOn,
  useMeetingsOn: () => true,
}));
// `use-frapp-client` is a .tsx module the package's `./*` export doesn't map.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (original) => ({
    ...(await original<
      typeof import("../../../../packages/hooks/src/use-frapp-client")
    >()),
    useFrappClient: () => ({}),
    useActiveChapterId: () => "ch-1",
  }),
);
vi.mock("./send-event-file", () => ({ useSendEventFile: () => state.send }));
vi.mock("../resources/file-jobs", () => ({
  useDownloadFile: () => state.download,
  copyAddress: state.copyAddress,
  copyPageLink: state.copyPageLink,
}));
vi.mock("../resources/resource-details", () => ({
  FileDetails: ({ id, title }: { id: string; title: string }) => (
    <div role="dialog" aria-label={title}>
      {id}
    </div>
  ),
}));
vi.mock("../chat/send-in-chat-picker", () => ({
  SendInChatPicker: ({ card }: { card: () => unknown }) => (
    <div role="dialog" aria-label="Send to">
      {JSON.stringify(card())}
    </div>
  ),
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/ui/web/toast", async () => ({
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

const keepLinks = (links: FrappLink[]) => {
  state.links = links;
};

function Page({ links, canEdit }: { links: FrappLink[]; canEdit: boolean }) {
  const event = useAttachedEvent(links, canEdit, keepLinks);
  return <EventAttachments page={event.page} agenda={event.agenda} />;
}

function draw(links: FrappLink[] = ATTACHED, canEdit = true) {
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <HoverWords>
        <Page links={links} canEdit={canEdit} />
      </HoverWords>
    </QueryClientProvider>,
  );
  return { user, ...view };
}

const client = new QueryClient();
const said = (key: string, title: string): FrappLinkResolved => ({
  key,
  state: "ok",
  title,
  date: null,
  author: null,
});

const section = () => screen.getByRole("region", { name: "Attachments" });
const items = () =>
  screen.getAllByRole("menuitem").map((item) => item.textContent);
const pdf = (name = "room-layout.pdf", size = 3) =>
  new File([new Uint8Array(size)], name, { type: "application/pdf" });
const fileBox = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>('input[type="file"]')!;

// A date is said without its year only in that year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  state.documentsOn = true;
  state.resolved = new Map(ATTACHED_ANSWERS);
  state.loading = false;
  state.candidates = ATTACH_CANDIDATES as never[];
  for (const fn of [
    state.send,
    state.download,
    state.copyAddress,
    state.copyPageLink,
    state.toast,
  ]) {
    fn.mockReset();
  }
});
afterEach(cleanup);

describe("what a member sees", () => {
  it("lists each, opening it, and locks a file that isn't theirs", () => {
    draw(ATTACHED, false);
    const list = within(section());
    expect(list.getByText("4")).toBeTruthy();
    expect(list.getByRole("link", { name: "Spring budget" })).toHaveAttribute(
      "href",
      "/documents?document=d1",
    );
    // On its tile and in words.
    expect(list.getAllByText("PDF")).toHaveLength(2);
    expect(list.getByText("Minutes · December 13")).toBeTruthy();
    expect(list.getByRole("button", { name: "Venue options" })).toBeTruthy();
    expect(list.getByText("You don't have access")).toBeTruthy();
    expect(list.getByRole("button", { name: "Private document" })).toBeTruthy();
    // Nothing to do with it, so no menu, and nothing to attach with.
    expect(
      list.queryByRole("button", { name: "More for Document" }),
    ).toBeNull();
    expect(list.queryByRole("button", { name: "Attach" })).toBeNull();
  });

  it("leaves a record unpressable until its name is read (#7924)", () => {
    state.resolved = new Map();
    state.loading = true;
    draw([ATTACHED[0]!], false);
    expect(within(section()).getByText("Document")).toBeTruthy();
    expect(within(section()).queryByRole("link")).toBeNull();
  });

  it("draws nothing when nothing is attached", () => {
    draw([], false);
    expect(screen.queryByRole("region", { name: "Attachments" })).toBeNull();
  });
});

describe("where each opens", () => {
  const ROWS: FrappLink[] = [
    { id: "l1", kind: "document", document_id: "d1" },
    { id: "l2", kind: "minutes", meeting_id: "m1" },
    { id: "l5", kind: "event", event_id: "e2" },
    { id: "l6", kind: "message", channel_id: "c1", message_id: "x1" },
  ];

  it.each([
    // What is read takes the middle, with the event moved to its side.
    ["Spring budget", "/documents?document=d1", "middle", "side"],
    ["Chapter meeting", "/meetings/m1", "middle", "side"],
    // Another event takes this one's pane.
    ["Spring formal", "/events?event=e2", "side", null],
    // What is checked stands beside it.
    ["Maya in #general", /^\/chat\?.*x1/, "side", "middle"],
  ])("%s", async (name, address, opens, event) => {
    state.resolved = new Map([
      ...ATTACHED_ANSWERS,
      ["event:e2", said("event:e2", "Spring formal")],
      ["message:x1", said("message:x1", "Maya in #general")],
    ]);
    inShell({
      at: "/events?event=e1",
      draw: (shown) =>
        shown.address === "/events?event=e1" ? (
          <Page links={ROWS} canEdit={false} />
        ) : (
          <p>{shown.address}</p>
        ),
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <HoverWords>{children}</HoverWords>
        </QueryClientProvider>
      ),
    });
    const attached = section();
    await userEvent.click(
      within(attached).getByRole("link", { name: new RegExp(name) }),
    );
    expect(spotOf(screen.getByText(address))).toBe(opens);
    expect(attached.isConnected ? spotOf(attached) : null).toBe(event);
  });
});

describe("a row's menu", () => {
  const open = async (name: string) => {
    const drawn = draw();
    await drawn.user.click(
      screen.getByRole("button", { name: `More for ${name}` }),
    );
    return drawn;
  };

  it("holds what a file's does, Remove last, and does each", async () => {
    const { user } = await open("Spring budget");
    expect(items()).toEqual([
      "Download",
      "Send in chat",
      "Copy link",
      "Details",
      "Remove",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Download" }));
    expect(state.download).toHaveBeenCalledWith("d1");
    const more = () =>
      screen.getByRole("button", { name: "More for Spring budget" });
    await user.click(more());
    await user.click(screen.getByRole("menuitem", { name: "Copy link" }));
    expect(state.copyPageLink).toHaveBeenCalledWith("/documents?document=d1");
    await user.click(more());
    await user.click(screen.getByRole("menuitem", { name: "Details" }));
    expect(
      screen.getByRole("dialog", { name: "Spring budget" }),
    ).toHaveTextContent("d1");
  });

  it("sends a file in chat as its card", async () => {
    const { user } = await open("Spring budget");
    await user.click(screen.getByRole("menuitem", { name: "Send in chat" }));
    const card = screen.getByRole("dialog", { name: "Send to" }).textContent;
    expect(card).toContain("Spring budget");
    expect(card).toContain("Finance");
  });

  it("removes one, with Undo putting it back where it was", async () => {
    const { user } = await open("Chapter meeting");
    expect(items()).toEqual(["Copy link", "Remove"]);
    await user.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect(state.links.map((link) => link.id)).toEqual(["l1", "l3", "l4"]);
    const { line, action } = state.toast.mock.calls[0]![0];
    expect([line, action.label]).toEqual(["Removed Chapter meeting", "Undo"]);
    act(() => action.onAction());
    expect(state.links).toEqual(ATTACHED);
  });

  it("copies a web link's own address, and renames it", async () => {
    const { user } = await open("Venue options");
    await user.click(screen.getByRole("menuitem", { name: "Copy link" }));
    expect(state.copyAddress).toHaveBeenCalledWith("https://docs.google.com/x");
    await user.click(
      screen.getByRole("button", { name: "More for Venue options" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Formal venues{Enter}");
    expect(state.links[2]).toMatchObject({ title: "Formal venues" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Attach", () => {
  const open = async (links: FrappLink[] = ATTACHED) => {
    const drawn = draw(links);
    await drawn.user.click(screen.getByRole("button", { name: "Attach" }));
    return {
      ...drawn,
      search: screen.getByRole("searchbox", { name: "Search or paste a link" }),
    };
  };
  const options = () =>
    screen.getAllByRole("option").map((option) => option.textContent);

  it("offers a file from this computer and what is recent", async () => {
    await open([]);
    expect(options()).toEqual([
      "Upload a file",
      "Fall budgetFinance · added September 4",
      "Spring formalFebruary 20, 2027",
    ]);
    expect(screen.getByText("Recent")).toBeTruthy();
  });

  it("takes no file in a chapter without Documents", async () => {
    state.documentsOn = false;
    await open([]);
    expect(options()).not.toContain("Upload a file");
    expect(options()).toContain("Spring formalFebruary 20, 2027");
  });

  it("takes the lit line with the keyboard, the focus staying in the search", async () => {
    const { user, search } = await open([]);
    expect(search).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(search).toHaveFocus();
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent(
      "Fall budget",
    );
    await user.keyboard("{Enter}");
    expect(state.links).toMatchObject([
      { kind: "document", document_id: "d9" },
    ]);
    expect(screen.queryByRole("searchbox")).toBeNull();
    // Named at once, from where it was picked.
    expect(within(section()).getByText("Fall budget")).toBeTruthy();
  });

  it("finds by name, without the upload", async () => {
    const { user, search } = await open();
    await user.type(search, "formal");
    expect(options()).toEqual(["Spring formalFebruary 20, 2027"]);
    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.queryAllByRole("option")).toEqual([]);
    expect(screen.getByText("Nothing here matches.")).toBeTruthy();
  });

  it("takes a pasted address under a name", async () => {
    const { user } = await open([]);
    await user.paste("https://coachbus.com/quote");
    expect(screen.getByText("coachbus.com")).toBeTruthy();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Bus quote");
    // The popover holds the one Attach button while it is open.
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Attach",
      }),
    );
    expect(state.links).toMatchObject([
      { kind: "link", url: "https://coachbus.com/quote", title: "Bus quote" },
    ]);
  });

  it("doesn't take the event's own address", async () => {
    const { user } = await open([]);
    await user.paste(`${window.location.origin}/events?event=e1`);
    expect(screen.getByText("Nothing here matches.")).toBeTruthy();
    expect(screen.queryAllByRole("option")).toEqual([]);
  });

  it("is greyed at the most an event holds", () => {
    draw(
      Array.from({ length: 10 }, (_, at) => ({
        id: `w${at}`,
        kind: "link" as const,
        url: `https://a.example/${at}`,
        title: `Link ${at}`,
      })),
    );
    expect(screen.getByRole("button", { name: "Attach" })).toBeDisabled();
  });
});

describe("a file from this computer", () => {
  it("shows on its way up, then as attached", async () => {
    let land: (sent: { documentId: string }) => void = () => {};
    state.send.mockReturnValue(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    const { user, container } = draw([]);
    await user.upload(fileBox(container), pdf());
    const list = within(section());
    expect(list.getByText("Room layout")).toBeTruthy();
    expect(list.getByRole("status")).toHaveTextContent("Uploading");
    expect(list.getByText("1")).toBeTruthy();
    await act(async () => land({ documentId: "d7" }));
    expect(state.links).toMatchObject([
      { kind: "document", document_id: "d7" },
    ]);
    expect(list.queryByRole("status")).toBeNull();
    expect(list.getByRole("link", { name: "Room layout" })).toBeTruthy();
  });

  it("offers Try again on one that didn't upload", async () => {
    state.send.mockImplementationOnce(async (file: unknown) => ({
      again: file,
      reason: null,
    }));
    const { user, container } = draw([]);
    await user.upload(fileBox(container), pdf());
    await waitFor(() =>
      expect(within(section()).getByRole("status")).toHaveTextContent(
        "Didn't upload",
      ),
    );
    state.send.mockResolvedValueOnce({ documentId: "d7" });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(state.links).toHaveLength(1));
  });

  it("refuses one over the limit before anything is sent", async () => {
    const { user, container } = draw([]);
    const big = pdf("retreat.pdf");
    Object.defineProperty(big, "size", { value: 26 * 1024 * 1024 });
    await user.upload(fileBox(container), big);
    expect(state.toast.mock.calls[0]![0].line).toBe(
      "retreat.pdf is over 25 MB",
    );
    expect(state.send).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
