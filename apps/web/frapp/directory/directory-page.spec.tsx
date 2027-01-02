import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { goBack, goForward, inShell, shown, spotOf } from "@/tests/in-shell";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useReducer, type ReactNode } from "react";
import { DIRECTORY_WORDS as WORDS, FrappClientProvider } from "@repo/hooks";
import {
  directoryFixture,
  directoryRowFixture,
} from "@repo/hooks/directory-fixtures";
import {
  DIRECTORY_SCALE,
  scaleName,
  scaleRows,
} from "@repo/hooks/directory-scale-fixtures";
import { directoryRowFacts } from "@repo/hooks/directory-views";
import { Toaster } from "@repo/ui/web/toast";
import { closeBox, type PersonBox } from "../shell/box";
import { ALL_BOXES } from "../shell/box-views";
import { showPlace } from "../shell/screen-history";
import { DirectoryPage } from "./directory-page";

/**
 * The Directory's page in the new look (#6454, 3D2 to 3D4; R8Dir, R8Office,
 * R15Directory): the header's lists and Invite, the rows and their line, the
 * address a member, a list and a sort live in, the office groups, and a
 * search that finds nobody. What the list holds is `useDirectory`'s, which
 * has its own spec; here it is a stand-in the test shapes. The member card,
 * who asked to join, the Invited list and the invite dialog have specs of
 * their own.
 */

const state = vi.hoisted(() => ({
  myLink: null as { token: string } | null,
  /** Whether the list was asked for whole, with no search left over. */
  whole: false,
  copy: vi.fn(),
  dir: {} as Record<string, unknown>,
  /** What draws again when `dir` or `width` changes (`change`). */
  drawn: new Set<() => void>(),
  setQuery: vi.fn(),
  blocked: new Set<string>(),
  dm: vi.fn(),
  unblock: vi.fn(),
  setRoles: vi.fn(),
  /** How wide the page measures its rows: `null`, unmeasured, as in jsdom. */
  width: null as number | null,
}));

vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: state.width }),
}));
vi.mock("../chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: () => true,
    retry: vi.fn(),
  }),
}));
vi.mock("./member-popout", () => ({
  MemberPopout: ({ box }: { box: PersonBox }) =>
    box.anchor ? (
      <div role="dialog" aria-label={`Card ${box.userId}`}>
        {box.anchor.element.textContent?.trim().slice(0, 40)}
        <button type="button" onClick={closeBox}>
          Close card
        </button>
      </div>
    ) : null,
}));
vi.mock("./invite-box", () => ({
  InviteBox: (props: { box: object | null }) =>
    props.box ? <div role="dialog" aria-label="Invite stand-in" /> : null,
}));
vi.mock("./order-view", () => ({
  OrderView: () => <p>Order view stand-in</p>,
}));
vi.mock("./invited-list", () => ({
  InvitedList: () => <p>Invited stand-in</p>,
}));
vi.mock("./asked-to-join", () => ({
  AskedToJoin: () => <p>Asked stand-in</p>,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // The list shown is the one asked for, as the hook answers someone who
  // may see it.
  useDirectory: (input: { list: string; whole: boolean }) => {
    const [, again] = useReducer((count: number) => count + 1, 0);
    useEffect(() => {
      state.drawn.add(again);
      return () => void state.drawn.delete(again);
    }, []);
    state.whole ||= input.whole;
    return { list: input.list, ...state.dir };
  },
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useMyChapterLinkShare: () => ({ data: state.myLink }),
}));
vi.mock("@repo/ui/web/copy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/copy")>()),
  copyText: (...args: unknown[]) => state.copy(...args),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useGiveRole: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateMemberRoles: () => ({
    mutateAsync: state.setRoles,
    isPending: false,
  }),
}));
// A row's right-click menu (#7898 row 7): who is blocked, Message's
// conversation, Unblock's ask and the Roles list's write.
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBlockedUserIds: () => ({
    ids: state.blocked,
    status: "ready",
    isPaused: false,
    isRetrying: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGetOrCreateDm: () => ({ mutate: state.dm, isPending: false }),
}));
vi.mock("@repo/hooks/ask-first", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUnblockAsk: (target: { name: string } | null) => ({
    title: `Unblock ${target?.name ?? ""}?`,
    line: "",
    commit: "Unblock",
    done: "",
    failed: "",
    failedBody: "",
    run: state.unblock,
  }),
}));

const row = directoryRowFixture;

function directory(overrides: Record<string, unknown> = {}) {
  return directoryFixture({ fn: vi.fn, setQuery: state.setQuery }, overrides);
}

const Providers = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={{} as never}>{children}</FrappClientProvider>
    <Toaster />
  </QueryClientProvider>
);

/** The Directory in the shell, with a stand-in for what opens over it. */
function open(at = "/members", form: "wide" | "narrow" = "wide") {
  return inShell({
    at,
    form,
    wrapper: Providers,
    draw: ({ address }) =>
      address.startsWith("/members") && !address.includes("points=") ? (
        <DirectoryPage />
      ) : (
        <p>At {address}</p>
      ),
  });
}

/** What the page reads changes while it is open. */
const change = (next: Partial<Pick<typeof state, "dir" | "width">>) =>
  act(() => {
    Object.assign(state, next);
    state.drawn.forEach((again) => again());
  });

beforeAll(async () => {
  await Promise.all(ALL_BOXES.map((warm) => warm()));
});
beforeEach(() => {
  state.dir = directory();
  state.whole = false;
  state.myLink = null;
  state.blocked = new Set();
  state.width = null;
  vi.clearAllMocks();
});

describe("DirectoryPage", () => {
  it.each([
    ["", false],
    ["member=u1", false],
    ["tab=alumni", true],
    ["sort=order%3Aasc", true],
    ["asks=actives", true],
  ])(
    "a link's list or order (%s) is shown whole: %s (#8644)",
    (params, whole) => {
      open(`/members?${params}`);
      expect(state.whole).toBe(whole);
    },
  );

  it("says nobody is here for an empty list, naming no role (#8818)", () => {
    state.dir = directory({ rows: [], shown: 0, total: 0 });
    open();
    expect(screen.getByText(EMPTY_PLACES.directory.line)).toBeInTheDocument();
  });

  it("has who asked to join a council over its members, which are named under them", () => {
    state.dir = directory({ asked: 1 });
    open();
    const asked = screen.getByText("Asked stand-in");
    const members = screen.getByRole("heading", { name: /^Members/ });
    expect(asked.compareDocumentPosition(members)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // Nobody asks now: the members are the only list, and need no name.
    change({ dir: directory({ asked: 0 }) });
    expect(screen.queryByRole("heading", { name: /^Members/ })).toBeNull();
  });

  it.each([
    ["for someone who can't answer", { asked: null }],
    ["while the members load", { asked: 0, status: "loading" }],
  ])("has nobody asking to join %s", (_who, dir) => {
    state.dir = directory(dir);
    open();
    expect(screen.queryByText("Asked stand-in")).toBeNull();
  });

  it("goes to who asked to join from its notice, over a search or another list (#9332)", () => {
    open("/members?tab=alumni");
    expect(state.setQuery).not.toHaveBeenCalled();
    act(() => showPlace("/members?tab=invited&asks=actives"));
    expect(screen.getByRole("tab", { name: /Members/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(state.setQuery).toHaveBeenCalledWith("");
    expect(state.dir.clearFilters).toHaveBeenCalled();
    // Taken off, so the next notice is heard too.
    expect(shown().address).toBe("/members");
  });

  it("draws the lists with their counts, and no Invite or Invited for a member", () => {
    open();
    expect(
      screen.getByRole("heading", { name: "Directory" }),
    ).toBeInTheDocument();
    const lists = screen.getByRole("tablist", { name: "Lists" });
    expect(
      within(lists).getByRole("tab", { name: /Members/ }),
    ).toHaveTextContent("47");
    expect(
      within(lists).getByRole("tab", { name: /Alumni/ }),
    ).toHaveTextContent("212");
    expect(within(lists).queryByRole("tab", { name: /Invited/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
  });

  it("lets a member who can't invite copy their own link, as one icon button (#6560, #7898 row 13)", async () => {
    state.myLink = { token: "tok-mine" };
    open();
    // One item is its own button, never a "..." of one.
    expect(
      screen.queryByRole("button", { name: "More for Directory" }),
    ).toBeNull();
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(screen.getByRole("button", { name: WORDS.copyLink }));
    expect(write).toHaveBeenCalledWith(
      `${window.location.origin}/join?token=tok-mine`,
    );
    // It stays on screen, so it answers itself (#8554).
    expect(
      await screen.findByRole("button", { name: "Copied" }),
    ).toBeInTheDocument();
  });

  const EXEC = {
    list: "alumni",
    can: { invite: false, giveRole: false, copyEmails: true },
    emails: {
      text: "ana@example.com, ben@example.com",
      count: 2,
      hidden: 1,
      missing: 0,
      coming: false,
    },
  };

  it("copies the emails of everyone shown on Alumni, and says who was left out (#8922)", async () => {
    state.dir = directory(EXEC);
    open();
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(screen.getByRole("button", { name: "Copy emails" }));
    expect(write).toHaveBeenCalledWith("ana@example.com, ben@example.com");
    expect(
      await screen.findByText("2 emails copied, 1 hidden by Apple"),
    ).toBeInTheDocument();
  });

  it("greys Copy emails with nobody to copy, and draws none for a member", () => {
    state.dir = directory({
      ...EXEC,
      emails: { ...EXEC.emails, text: "", count: 0 },
    });
    open();
    expect(screen.getByRole("button", { name: "Copy emails" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    cleanup();
    state.dir = directory({ ...EXEC, can: { invite: false, giveRole: false } });
    open();
    expect(screen.queryByRole("button", { name: "Copy emails" })).toBeNull();
  });

  it("gives alumni their own columns on a wide list, and says whose email Apple hides", () => {
    state.width = 940;
    const alumnus = (id: string, name: string, member: object) =>
      row(id, name, {
        columns: { office: null, className: null, year: 2020 },
        member: {
          id: `m-${id}`,
          user_id: id,
          is_alumni: true,
          ...member,
        } as never,
      });
    state.dir = directory({
      ...EXEC,
      rows: [
        alumnus("u1", "Ana Alder", {
          current_city: "Boston",
          current_company: "Harbor Bank",
          email: "ana@example.com",
        }),
        alumnus("u2", "Ben Birch", { email: "k7@privaterelay.appleid.com" }),
        alumnus("u3", "Cam Cedar", { email: "x@users.invalid" }),
      ],
    });
    open();
    expect(screen.getByTestId("directory-columns")).toHaveTextContent(
      "NameGraduatedCityCompanyEmail",
    );
    for (const words of ["Boston", "Harbor Bank", "ana@example.com"]) {
      expect(screen.getByText(words)).toBeInTheDocument();
    }
    expect(screen.getByText("Hidden by Apple")).toBeInTheDocument();
    expect(screen.queryByText(/privaterelay|users\.invalid/)).toBeNull();
  });

  it('holds Invite as the button on Actives, and in "..." on Alumni (#7898 row 13)', async () => {
    state.dir = directory({
      can: { invite: true, giveRole: true, seesPhoneReach: false },
      givableRolesFor: () => [],
    });
    open();
    expect(screen.getByRole("button", { name: "Invite" })).toBeInTheDocument();
    // Give a role to several is then the one rare item: its icon button.
    expect(
      screen.getByRole("button", { name: "Give a role to several" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More for Directory" }),
    ).toBeNull();
    cleanup();
    open("/members?tab=alumni");
    expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Directory" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Give a role to several", "Invite"]);
  });

  it("opens Message, Roles and Block from a row's right-click (#7898 row 7)", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      // Roles shows only to a viewer with a role they may give at all.
      givableRoles: [{ id: "r-soc", name: "Social Chair" }],
      givableRolesFor: () => [{ id: "r-soc", name: "Social Chair" }],
      roles: [{ id: "r-soc", name: "Social Chair" }],
    });
    state.dm.mockImplementation(
      (_body: unknown, { onSuccess }: { onSuccess: (d: unknown) => void }) =>
        onSuccess({ id: "dm-1" }),
    );
    open();
    const row = () =>
      within(screen.getByRole("list", { name: "Directory" })).getAllByRole(
        "listitem",
      )[0]!;
    const menu = async () => {
      fireEvent.contextMenu(row());
      return (await screen.findAllByRole("menuitem")).map(
        (item) => item.textContent,
      );
    };
    expect(await menu()).toEqual(["Message", "Roles", "Block Aaron Blake"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Message" }));
    expect(state.dm).toHaveBeenCalledWith(
      { member_id: "u1" },
      expect.anything(),
    );
    // At the side, with the list where it was.
    expect(spotOf(screen.getByText(/^At .*dm-1/))).toBe("side");
    expect(spotOf(row())).toBe("middle");
    await menu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Roles" }));
    const dialog = screen.getByRole("dialog", { name: "Roles" });
    expect(within(dialog).getByText("Aaron Blake")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("checkbox", { name: "Social Chair" }),
    ).not.toBeChecked();
  });

  it("offers Unblock for someone you blocked, and no Message", async () => {
    state.blocked = new Set(["u1"]);
    open();
    fireEvent.contextMenu(
      within(screen.getByRole("list", { name: "Directory" })).getAllByRole(
        "listitem",
      )[0]!,
    );
    expect(
      (await screen.findAllByRole("menuitem")).map((item) => item.textContent),
    ).toEqual(["Unblock Aaron Blake"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Unblock Aaron Blake" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Unblock Aaron Blake?" }),
    ).toBeInTheDocument();
  });

  it("clears give-a-role's choice when the mode is left", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      givableRolesFor: () => [],
    });
    open();
    // Its only header item: an icon button of its own.
    const enter = async () => {
      await userEvent.click(
        screen.getByRole("button", { name: "Give a role to several" }),
      );
    };
    await enter();
    await userEvent.click(screen.getByRole("button", { name: /Aaron Blake/ }));
    expect(
      screen.getByRole("heading", { name: "1 selected" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await enter();
    expect(
      screen.getByRole("heading", { name: "0 selected" }),
    ).toBeInTheDocument();
  });

  it("opens Invite over the page, whose address stays", async () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    open("/members?sort=office");
    await userEvent.click(screen.getByRole("button", { name: "Invite" }));
    expect(
      await screen.findByRole("dialog", { name: "Invite stand-in" }),
    ).toBeInTheDocument();
    expect(shown().address).toBe("/members?sort=office");
  });

  it("gives someone who can invite the Invited list", () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    open();
    expect(screen.getByRole("tab", { name: /Invited/ })).toBeInTheDocument();
  });

  it("draws a row as a name and one line, a pending member's waiting symbol, and a skeleton line until the roles are read", () => {
    open();
    const list = screen.getByRole("list", { name: "Directory" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Aaron Blake");
    expect(rows[0]).toHaveTextContent("Spring 2025");
    expect(
      within(rows[1]!).getByLabelText(/Not finished setting up/),
    ).toBeInTheDocument();
    // The line waits as a bar, not words that would change.
    expect(rows[2]!.querySelector(".ui-skeleton-line")).not.toBeNull();
  });

  // A list opened already loaded draws its rows before it has measured itself.
  // Drawn again under the headings, they left a member's card opened from Find
  // on a row that was gone, in the window's corner over the sidebar.
  it("keeps its rows as the columns' headings arrive (#8669)", () => {
    open("/members?member=u1");
    const rows = screen.getAllByRole("listitem");
    expect(screen.queryByTestId("directory-columns")).toBeNull();
    change({ width: 986 });
    expect(screen.getByTestId("directory-columns")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toEqual(rows);
    for (const row of rows) expect(row).toBeInTheDocument();
  });

  // Paul picked columns on a wide list (2026-12-17): the headings sit on
  // the rows' grid, the office is plain words, and a narrow list keeps two
  // lines with the office at the end.
  it("lays a wide list out in columns under their headings", () => {
    state.width = 900;
    state.dir = directory({
      rows: [
        row("u1", "Eli Foster", {
          member: { id: "m-u1", user_id: "u1", is_alumni: false } as never,
          columns: { office: "Treasurer", className: "Fall 2023", year: 2027 },
        }),
      ],
    });
    open();
    expect(screen.getByTestId("directory-columns")).toHaveTextContent(
      ["Name", "Office", "Pledge class", "Graduates"].join(""),
    );
    const first = within(
      screen.getByRole("list", { name: "Directory" }),
    ).getAllByRole("listitem")[0]!;
    expect(first).toHaveTextContent("TreasurerFall 20232027");
    expect(within(first).queryByText(/·/)).toBeNull();
  });

  it("leads the list with its officers, whose card a press opens", async () => {
    state.width = 900;
    const eli = row("u1", "Eli Foster", {
      member: { id: "m-u1", user_id: "u1", is_alumni: false } as never,
      columns: { office: "Treasurer", className: "Fall 2023", year: 2027 },
      missingBase: true,
    });
    const sam = row("u2", "Sam Abernathy", {
      member: { id: "m-u2", user_id: "u2", is_alumni: false } as never,
      columns: { office: null, className: "Fall 2024", year: 2028 },
    });
    state.dir = directory({
      rows: [eli, sam],
      led: { title: "Brothers", officers: [eli], members: [sam] },
    });
    open();
    const officers = screen.getByRole("list", { name: "Officers" });
    expect(within(officers).getAllByRole("listitem")).toHaveLength(1);
    // Someone under them may hold an office of a lower tier.
    expect(screen.getByTestId("directory-columns")).toHaveTextContent(
      ["Name", "Office", "Pledge class", "Graduates"].join(""),
    );
    // The chapter's own word for them.
    expect(screen.getByRole("heading", { name: "Brothers" })).toBeVisible();
    const members = screen.getByRole("list", { name: "Directory" });
    expect(within(members).queryByText("Eli Foster")).toBeNull();
    await userEvent.click(
      within(officers).getByRole("button", {
        name: `Eli Foster, Treasurer, ${WORDS.needsBaseRole}`,
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Card u1" }),
    ).toBeInTheDocument();
  });

  it("calls the second column Role on All", () => {
    state.width = 900;
    state.dir = directory({ list: "all", split: true });
    open("/members?tab=all");
    expect(screen.getByTestId("directory-columns")).toHaveTextContent("Role");
  });

  it("keeps two lines on a narrow list, what they do under the name", () => {
    state.width = 500;
    state.dir = directory({
      rows: [
        row("u1", "Eli Foster", {
          member: { id: "m-u1", user_id: "u1", is_alumni: false } as never,
          columns: { office: "Treasurer", className: "Fall 2023", year: 2027 },
        }),
      ],
    });
    open();
    expect(screen.queryByTestId("directory-columns")).toBeNull();
    const first = within(
      screen.getByRole("list", { name: "Directory" }),
    ).getAllByRole("listitem")[0]!;
    expect(first).toHaveTextContent("Treasurer · 2027");
  });

  it("marks a member missing a base role with the yellow mark, not words", () => {
    state.dir = directory({
      rows: [row("u1", "Aaron Blake", { missingBase: true, pending: true })],
    });
    open();
    expect(
      screen.getByRole("button", { name: WORDS.needsBaseRole }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No base role")).toBeNull();
  });

  it("offers Message on a row, which starts the conversation", async () => {
    state.width = 900;
    open();
    await userEvent.click(
      screen.getByRole("button", { name: WORDS.messageMember("Aaron Blake") }),
    );
    expect(state.dm).toHaveBeenCalledWith(
      { member_id: "u1" },
      expect.anything(),
    );
  });

  it("opens a member's card from their row, one at a time, and the row again closes it", async () => {
    open("/members?sort=points");
    const aaron = screen.getByRole("button", { name: "Aaron Blake" });
    await userEvent.click(aaron);
    expect(
      await screen.findByRole("dialog", { name: "Card u1" }),
    ).toHaveTextContent("Aaron Blake");
    await userEvent.click(screen.getByRole("button", { name: "Ben Castillo" }));
    expect(screen.queryByRole("dialog", { name: "Card u1" })).toBeNull();
    const ben = await screen.findByRole("dialog", { name: "Card u3" });
    expect(ben).toHaveTextContent("Ben Castillo");
    // No step of Back, and nothing a reload would open again.
    expect(shown()).toMatchObject({
      address: "/members?sort=points",
      over: null,
    });
    await userEvent.click(screen.getByRole("button", { name: "Ben Castillo" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lands a link on the list with that member's card under their row, once", async () => {
    open("/members?tab=actives&member=u1");
    expect(
      await screen.findByRole("dialog", { name: "Card u1" }),
    ).toHaveTextContent("Aaron Blake");
    expect(shown().address).toBe("/members?tab=actives");
    await userEvent.click(screen.getByRole("button", { name: "Close card" }));
    expect(shown().address).toBe("/members?tab=actives");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens your own row as your Profile, at the list's side", async () => {
    state.dir = directory({ viewerId: "u1" });
    open("/members?sort=points");
    await userEvent.click(screen.getByRole("button", { name: "Aaron Blake" }));
    expect(spotOf(screen.getByText("At /profile"))).toBe("side");
    const list = screen.getByRole("list", { name: "Directory" });
    expect(spotOf(list)).toBe("middle");
    expect(within(list).getAllByRole("listitem")[0]).toHaveAttribute(
      "aria-current",
      "true",
    );
    await goBack();
    expect(screen.queryByText("At /profile")).toBeNull();
    expect(shown()).toMatchObject({
      address: "/members?sort=points",
      over: null,
    });
  });

  it("opens another member's card beside your Profile, which stays with the list", async () => {
    state.dir = directory({ viewerId: "u1" });
    open("/members?sort=points");
    await userEvent.click(screen.getByRole("button", { name: "Aaron Blake" }));
    await userEvent.click(screen.getByRole("button", { name: "Ben Castillo" }));
    expect(
      await screen.findByRole("dialog", { name: "Card u3" }),
    ).toHaveTextContent("Ben Castillo");
    expect(spotOf(screen.getByText("At /profile"))).toBe("side");
    expect(shown()).toMatchObject({
      address: "/profile",
      over: { address: "/members?sort=points" },
    });
  });

  it("has no X: a place is left by the sidebar", () => {
    open();
    expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
  });

  it("keeps the list whole under a member's card in a narrow window", async () => {
    open("/members", "narrow");
    await userEvent.click(screen.getByRole("button", { name: "Aaron Blake" }));
    expect(
      await screen.findByRole("dialog", { name: "Card u1" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Directory" })).toBeInTheDocument();
  });

  it("keeps the list and the sort in the address", async () => {
    open();
    await userEvent.click(screen.getByRole("tab", { name: /Alumni/ }));
    expect(shown().address).toBe("/members?tab=alumni");
    await userEvent.click(
      screen.getByRole("button", { name: /Sorted by name/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Office" }),
    );
    expect(shown()).toMatchObject({
      address: "/members?tab=alumni&sort=office",
      over: null,
    });
  });

  it("keeps search on its own line at a phone's width, with sort and Filter under it (#8088)", () => {
    state.dir = directory({
      filters: [
        {
          key: "role",
          label: "Role",
          value: "any",
          anyValue: "any",
          options: [{ value: "any", label: "Any role" }],
          onChange: vi.fn(),
        },
      ],
    });
    state.width = 358;
    open();
    const under = screen.getByTestId("directory-sort-filter");
    expect(
      within(under).getByRole("button", { name: /Sorted by name/ }),
    ).toBeTruthy();
    expect(within(under).getByRole("button", { name: /Filter/ })).toBeTruthy();
    const search = screen.getByRole("searchbox");
    expect(under.contains(search)).toBe(false);
    cleanup();
    // Wide, the three share one row.
    state.width = 900;
    open();
    expect(screen.queryByTestId("directory-sort-filter")).toBeNull();
    expect(screen.getByRole("button", { name: /Sorted by name/ })).toBeTruthy();
  });

  it("sorted by office, opens a lone holder and lists several under their office", async () => {
    state.dir = directory({
      sort: "office",
      offices: [
        {
          key: "t1",
          title: "Cabinet",
          cut: false,
          rows: [
            {
              role: { id: "pres", name: "President" },
              holders: [row("u9", "Elias Brandt")],
            },
            {
              role: { id: "rc", name: "Recruitment Committee" },
              holders: [row("u1", "Aaron Blake"), row("u2", "Andre Whitfield")],
            },
            { role: { id: "sch", name: "Scholarship Chair" }, holders: [] },
          ],
        },
      ],
    });
    open("/members?sort=office");
    expect(screen.getByText("2 people")).toBeInTheDocument();
    expect(screen.getByText("Vacant")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "President" }));
    expect(
      await screen.findByRole("dialog", { name: "Card u9" }),
    ).toBeInTheDocument();
    const committee = () =>
      screen.getByRole("button", { name: "Recruitment Committee" });
    expect(committee()).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(committee());
    expect(committee()).toHaveAttribute("aria-expanded", "true");
    // The offices around it stay in sight.
    expect(screen.getByText("Scholarship Chair")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Aaron Blake" }));
    expect(
      await screen.findByRole("dialog", { name: "Card u1" }),
    ).toHaveTextContent("Aaron Blake");
    await userEvent.click(screen.getByRole("button", { name: "Close card" }));

    await goBack();
    expect(screen.queryByRole("button", { name: "Aaron Blake" })).toBeNull();
    expect(shown().address).toBe("/members?sort=office");
    await goForward();
    await screen.findByRole("button", { name: "Aaron Blake" });
    await userEvent.click(committee());
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Aaron Blake" })).toBeNull(),
    );
    expect(shown().address).toBe("/members?sort=office");
  });

  it("cuts an office section after four, with Show all", async () => {
    const rows = ["a", "b", "c", "d", "e"].map((id) => ({
      role: { id, name: `Chair ${id}` },
      holders: [],
    }));
    state.dir = directory({
      sort: "office",
      offices: [{ key: "t2", title: "Committee chairs", cut: true, rows }],
    });
    open();
    expect(screen.queryByText("Chair e")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 5" }));
    expect(screen.getByText("Chair e")).toBeInTheDocument();
  });

  it("names who a search did not find, and offers an invite", () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
      search: {
        ...directory().search,
        query: "zach",
        on: true,
        words: ["zach"],
      },
    });
    open();
    expect(screen.getByText("Nobody named zach")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Invite someone" }),
    ).toBeInTheDocument();
  });

  it("lists a search's members and alumni apart", () => {
    state.dir = directory({
      search: {
        ...directory().search,
        query: "co",
        on: true,
        words: ["co"],
        actives: [row("u1", "Cole Hartman")],
        alumni: [row("u4", "Colin Baird")],
      },
    });
    open();
    expect(screen.getAllByText("Members")).toHaveLength(2);
    expect(screen.getAllByText("Alumni")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Cole Hartman" }),
    ).toBeInTheDocument();
  });

  it("ranks a standing once per shared place and marks the viewer's row", () => {
    state.dir = directory({
      sort: "points:desc",
      standing: { isLoading: false, isError: false, retry: vi.fn() },
      rows: [
        row("u1", "Cole Hartman", { rank: 1, tied: 2, figure: "212 points" }),
        row("u2", "Finn Gallagher", {
          rank: 1,
          tied: 2,
          figure: "212 points",
          own: true,
        }),
        row("u3", "Adrian Soto", { rank: 3, tied: 1, figure: "164 points" }),
      ],
    });
    open();
    const rows = within(
      screen.getByRole("list", { name: "Directory" }),
    ).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent(/^1/);
    expect(rows[0]).toHaveTextContent("2 tied · 212 points");
    expect(rows[1]).not.toHaveTextContent(/^1/);
    expect(rows[1]).toHaveAttribute("aria-current", "true");
    expect(rows[2]).toHaveTextContent(/^3/);
  });

  it("hangs a linked card from that member's row, not your own ranked one", async () => {
    state.dir = directory({
      sort: "points:desc",
      standing: { isLoading: false, isError: false, retry: vi.fn() },
      rows: [
        row("u2", "Finn Gallagher", {
          rank: 1,
          tied: 1,
          figure: "212 points",
          own: true,
        }),
        row("u3", "Adrian Soto", { rank: 2, tied: 1, figure: "164 points" }),
      ],
    });
    open("/members?member=u3");
    const card = await screen.findByRole("dialog", { name: "Card u3" });
    expect(card).toHaveTextContent("Adrian Soto");
    expect(card).not.toHaveTextContent("Finn Gallagher");
  });

  // #6529: the Actives in the chapter's order are the order view, with its
  // grips and class tools (`order-view.spec.tsx`); the Alumni by class year
  // stay plain sections.
  it("draws the order view for the Actives sorted in fraternal order", () => {
    state.dir = directory({ sort: "order:asc" });
    open();
    expect(screen.getByText("Order view stand-in")).toBeInTheDocument();
  });

  it("keeps the Alumni's class years as plain sections", () => {
    state.dir = directory({
      sort: "year",
      classSections: [
        { key: "2024", title: "Class of 2024", rows: [row("u9", "Eli Moss")] },
      ],
    });
    open("/members?tab=alumni");
    expect(screen.queryByText("Order view stand-in")).toBeNull();
    expect(screen.getByText("Class of 2024")).toBeInTheDocument();
  });

  // 3D7's scale check (#7439): the real read over this size has its own
  // spec (`use-directory.hook.spec.tsx`); here, every row is drawn, and a
  // long name and line each keep to one truncated line.
  it.each([
    ["actives", DIRECTORY_SCALE.actives],
    ["alumni", DIRECTORY_SCALE.alumni],
  ] as const)(
    "draws all of a %s list of %i, each name and line on one truncated line",
    (list, count) => {
      const rows = scaleRows(list);
      state.dir = directory({
        list,
        rows,
        shown: rows.length,
        total: rows.length,
        roles: Array.from({ length: DIRECTORY_SCALE.roles }, (_, i) => ({
          id: `r${i}`,
          name: `Role ${i}`,
        })),
      });
      open();
      const drawn = within(
        screen.getByRole("list", { name: "Directory" }),
      ).getAllByRole("listitem");
      expect(drawn).toHaveLength(count);
      const last = drawn.at(-1)!;
      const name = within(last).getByText(rows.at(-1)!.name);
      expect(name.closest(".fr\\:truncate")).not.toBeNull();
      expect(name.textContent).toBe(
        scaleName(
          (list === "actives" ? 0 : DIRECTORY_SCALE.actives) + count - 1,
        ),
      );
      // A narrow list's second line (jsdom measures no width): the class and
      // year, or an alumnus's class year and city.
      const line = within(last).getByText(directoryRowFacts(rows.at(-1)!)!);
      expect(line.closest(".fr\\:truncate")).not.toBeNull();
    },
  );
});
