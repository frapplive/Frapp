import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Link } from "@repo/ui/web/page-move";
import { setAddress } from "@/tests/address-search-params";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { PostingPage } from "./posting-page";

/**
 * A task up for grabs opened from Calendar's Tasks (#7840): read by whoever
 * may claim it, and managed (assign, who can claim, edit, take down) by
 * whoever may manage tasks, as today's Activity panel does.
 */

const NOW = new Date(2026, 11, 16, 12, 0);

const state = vi.hoisted(() => ({
  postings: undefined as unknown[] | undefined,
  readError: null as unknown,
  refetch: vi.fn(),
  permissions: [] as string[],
  claim: vi.fn(),
  assign: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("next/navigation", async () => {
  const { useAddressSearchParams } =
    await import("@/tests/address-search-params");
  return {
    usePathname: () => {
      useAddressSearchParams();
      return window.location.pathname;
    },
    useRouter: () => ({
      push: (href: string) => window.history.pushState(null, "", href),
      replace: (href: string) => window.history.replaceState(null, "", href),
    }),
    useSearchParams: useAddressSearchParams,
  };
});
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/use-now", () => ({ useNow: () => NOW.getTime() }));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
  pointWordsOf: () => ({ point: "point", points: "points" }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({ data: [{ id: "r1", name: "Philanthropy" }] }),
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useMeeting: (id: string | null) => ({
    data: id ? { event_name: "Chapter" } : undefined,
  }),
}));
const names: Record<string, string> = { u1: "Sam Lee", u2: "Alex Kim" };
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => names[id] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-groups", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-groups")>()),
  useGroups: () => ({
    data: [{ id: "g1", name: "Fall 2026 class", member_ids: [] }],
    isLoading: false,
  }),
}));
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "u1", display_name: "Sam Lee", role_ids: ["r1"] },
      { user_id: "u2", display_name: "Alex Kim", role_ids: [] },
    ],
    roles: [{ id: "r1", name: "Philanthropy", display_order: 1 }],
    groups: [{ id: "g1", name: "Fall 2026 class", member_ids: ["u2"] }],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: (options: { roles?: boolean } = {}) => ({
    choices: [
      ...(options.roles === false
        ? []
        : [{ kind: "role", id: "r1", name: "Philanthropy" }]),
      { kind: "person", id: "u1", name: "Sam Lee" },
      { kind: "person", id: "u2", name: "Alex Kim" },
    ],
    memberCount: 2,
    nameOf: (_kind: string, id: string) => names[id] ?? id,
    loading: false,
    failed: false,
  }),
}));
const mutation = (fn: ReturnType<typeof vi.fn>) => ({
  mutate: fn,
  isPending: false,
});
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useOpenTasks: () => ({
    data: state.postings,
    isError: state.readError !== null,
    error: state.readError,
    isFetching: false,
    refetch: state.refetch,
  }),
  useClaimOpenTask: () => ({ mutateAsync: state.claim, isPending: false }),
  useAssignOpenTask: () => mutation(state.assign),
  useUpdateOpenTask: () => mutation(state.update),
  useDeleteOpenTask: () => mutation(state.remove),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useClaimOpenTask: () => ({ mutateAsync: state.claim, isPending: false }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => names[id] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

function posting(extra: Record<string, unknown> = {}) {
  return {
    id: "open-1",
    title: "Stock the pantry",
    description: "Top shelf first",
    due_date: "2026-12-18",
    due_at: null,
    point_reward: 5,
    proof_kind: "photo",
    subtask_titles: ["Check the list", "Buy the cans"],
    scope: "chapter",
    scope_id: null,
    scope_name: null,
    scope_user_ids: null,
    status: "open",
    meeting_id: null,
    eligible_count: 12,
    viewer_can_claim: true,
    ...extra,
  };
}

beforeEach(() => {
  setAddress("/events?posting=open-1");
  state.postings = [posting()];
  state.readError = null;
  state.permissions = [];
  for (const mock of [
    state.claim,
    state.assign,
    state.update,
    state.remove,
    state.toast,
    state.refetch,
  ]) {
    mock.mockReset();
  }
});

afterEach(cleanup);

const draw = () => render(<PostingPage postingId="open-1" />);

const TASKS = "/events?view=tasks&whose=chapter";
/** Opened from a row on `on`, which a page that says its address stands for. */
const drawFrom = async (on: string) => {
  inShell({
    at: on,
    draw: ({ address }) =>
      address === "/events?posting=open-1" ? (
        <PostingPage postingId="open-1" />
      ) : (
        <>
          <p>{address}</p>
          <Link href="/events?posting=open-1" at="side">
            The posting
          </Link>
        </>
      ),
  });
  await userEvent.click(screen.getByText("The posting"));
};
const closedTo = (address: string) =>
  waitFor(() => expect(shown()).toMatchObject({ address, over: null }));

describe("reading it", () => {
  it("waits on a skeleton while the list reads", () => {
    state.postings = undefined;
    draw();
    expect(screen.getByLabelText(POSTING_PAGE_WORDS.loading)).toBeTruthy();
  });

  it("says a failed read", () => {
    state.postings = undefined;
    state.readError = new Error("offline");
    draw();
    expect(screen.getByText(POSTING_PAGE_WORDS.cantLoad)).toBeTruthy();
  });

  it("says a posting claimed or taken down is gone, with a way back", async () => {
    state.postings = [];
    await drawFrom(TASKS);
    expect(screen.getByText(POSTING_PAGE_WORDS.gone)).toBeTruthy();
    // No card says the name, so the header does.
    expect(
      screen.getByRole("heading", { name: POSTING_PAGE_WORDS.title }),
    ).not.toHaveClass("fr:sr-only");
    await userEvent.click(
      screen.getByRole("button", { name: POSTING_PAGE_WORDS.backToTasks }),
    );
    await closedTo(TASKS);
  });

  it("opens beside the page it was pressed on, and closes to it (#8669)", async () => {
    await drawFrom("/chat?channel=c1");
    expect(
      spotOf(screen.getByRole("heading", { name: "Stock the pantry" })),
    ).toBe("side");
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await closedTo("/chat?channel=c1");
  });

  it("draws its card: the name, the due and who it is open to", () => {
    draw();
    expect(screen.getAllByText("Stock the pantry").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Anyone in the chapter").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("Top shelf first")).toBeTruthy();
    expect(screen.getByText("Buy the cans")).toBeTruthy();
  });
});

describe("a member", () => {
  it("claims it and lands on the new task, with no manager's moves", async () => {
    state.claim.mockResolvedValue({ id: "t-9" });
    await drawFrom(TASKS);
    expect(
      screen.queryByRole("button", { name: POSTING_PAGE_WORDS.edit }),
    ).toBeNull();
    expect(screen.queryByText(POSTING_PAGE_WORDS.whoCanClaim)).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: POSTING_PAGE_WORDS.claim }),
    );
    expect(state.claim).toHaveBeenCalledWith("open-1");
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: TASK_VIEW_WORDS.claimed }),
    );
    // In the posting's place, beside the same list: Back skips the posting.
    expect(spotOf(screen.getByText("/events?task=t-9"))).toBe("side");
    await goBack();
    await closedTo(TASKS);
  });

  it("says a claim someone else got to first", async () => {
    state.claim.mockRejectedValue({ status: 409 });
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: POSTING_PAGE_WORDS.claim }),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: TASK_VIEW_WORDS.claimLost,
      }),
    );
  });
});

describe("a manager", () => {
  beforeEach(() => {
    state.permissions = ["tasks:manage"];
  });

  it("opens Edit beside the list", async () => {
    await drawFrom(TASKS);
    await userEvent.click(
      screen.getByRole("button", { name: POSTING_PAGE_WORDS.edit }),
    );
    expect(spotOf(screen.getByText(`${TASKS}&posting=open-1&edit=1`))).toBe(
      "side",
    );
  });

  it("assigns it to one member and opens their task", async () => {
    state.assign.mockImplementation((_body, options) =>
      options.onSuccess({ id: "t-7" }),
    );
    await drawFrom(TASKS);
    await userEvent.click(
      screen.getByRole("button", {
        name: POSTING_PAGE_WORDS.assignLabel("Stock the pantry"),
      }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /Sam Lee/ }));
    expect(state.assign).toHaveBeenCalledWith(
      { id: "open-1", assigneeId: "u1" },
      expect.anything(),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: POSTING_PAGE_WORDS.assigned("Stock the pantry", "Sam Lee"),
      }),
    );
    expect(spotOf(screen.getByText("/events?task=t-7"))).toBe("side");
  });

  it("changes who can claim it once the finder closes", async () => {
    state.update.mockImplementation((_body, options) => options.onSuccess());
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: `${POSTING_PAGE_WORDS.whoCanClaim}: Anyone in the chapter`,
      }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Philanthropy/ }),
    );
    expect(state.update).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(state.update).toHaveBeenCalledWith(
      { id: "open-1", body: { claim_scope: { role_id: "r1" } } },
      expect.anything(),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: POSTING_PAGE_WORDS.whoChanged,
      }),
    );
  });

  it("takes it down once asked, and leaves", async () => {
    state.remove.mockImplementation((_id, options) => options.onSuccess());
    await drawFrom(TASKS);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Stock the pantry" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: POSTING_PAGE_WORDS.takeDown }),
    );
    const dialog = screen.getByRole("dialog");
    expect(state.remove).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: POSTING_PAGE_WORDS.takeDown }),
    );
    expect(state.remove).toHaveBeenCalledWith("open-1", expect.anything());
    await closedTo(TASKS);
  });

  it("hands it over once, however many names are ticked before the answer", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: POSTING_PAGE_WORDS.assignLabel("Stock the pantry"),
      }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /Sam Lee/ }));
    expect(
      screen.getByRole("checkbox", { name: /Sam Lee/, checked: true }),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("checkbox", { name: /Alex Kim/ }));
    expect(state.assign).toHaveBeenCalledTimes(1);
  });

  it("drops the pick when Who can claim is closed with Escape", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: `${POSTING_PAGE_WORDS.whoCanClaim}: Anyone in the chapter`,
      }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Philanthropy/ }),
    );
    await userEvent.keyboard("{Escape}");
    expect(state.update).not.toHaveBeenCalled();
  });

  it("shows a role added to the chapter, and unticking it takes it off (#8816)", async () => {
    state.update.mockImplementation((_body, options) => options.onSuccess());
    state.postings = [posting({ also_role_ids: ["r1"] })];
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: `${POSTING_PAGE_WORDS.whoCanClaim}: Anyone in the chapter, Philanthropy`,
      }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Philanthropy/, checked: true }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(state.update).toHaveBeenCalledWith(
      { id: "open-1", body: { claim_scope: {} } },
      expect.anything(),
    );
  });

  it("offers the chapter's groups, as today's picker does", async () => {
    state.update.mockImplementation((_body, options) => options.onSuccess());
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: `${POSTING_PAGE_WORDS.whoCanClaim}: Anyone in the chapter`,
      }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: /Fall 2026 class/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(state.update).toHaveBeenCalledWith(
      { id: "open-1", body: { claim_scope: { group_id: "g1" } } },
      expect.anything(),
    );
  });

  it("says when someone claimed it before a hand-off landed", async () => {
    state.assign.mockImplementation((_body, options) =>
      options.onError({ status: 409 }),
    );
    draw();
    await userEvent.click(
      screen.getByRole("button", {
        name: POSTING_PAGE_WORDS.assignLabel("Stock the pantry"),
      }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /Alex Kim/ }));
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Someone already claimed this",
      }),
    );
  });
});
