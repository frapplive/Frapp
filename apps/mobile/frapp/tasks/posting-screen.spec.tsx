import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PostingPage } from "@repo/hooks/posting-page";
import type { OpenTaskOfficerSinks } from "@repo/hooks/open-task-officer";

/**
 * A posting up for grabs on its own screen on the phone (#7840), web's
 * `PostingPage`. What the page says for whom is `usePostingPage`'s,
 * specified where it lives; these pin what the screen draws from it and
 * where each move goes.
 */
const state = vi.hoisted(() => ({
  page: { status: "loading" } as PostingPage,
  pushed: [] as string[],
  replaced: [] as string[],
  back: vi.fn(),
  claim: vi.fn(),
  assign: vi.fn(),
  changeWho: vi.fn(),
  remove: vi.fn(),
  toast: vi.fn(),
  sinks: null as OpenTaskOfficerSinks | null,
  hold: null as string | null,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({
    back: state.back,
    replace: (path: string) => state.replaced.push(path),
    canGoBack: () => true,
    push: (path: string) => state.pushed.push(path),
  }),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks/posting-page", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/posting-page")
  >("@repo/hooks/posting-page");
  return { ...actual, usePostingPage: () => state.page };
});
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useClaimOpenTask: () => ({ mutateAsync: state.claim, isPending: false }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Sam Lee" : null),
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/open-task-officer", () => ({
  useOpenTaskOfficer: (sinks: OpenTaskOfficerSinks) => {
    state.sinks = sinks;
    return {
      assign: state.assign,
      changeWho: state.changeWho,
      remove: state.remove,
      busy: false,
      removing: false,
    };
  },
}));
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [{ user_id: "u1", display_name: "Sam Lee", role_ids: ["r1"] }],
    roles: [{ id: "r1", name: "Philanthropy", display_order: 1 }],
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
    ],
    memberCount: 1,
    nameOf: () => "",
    loading: false,
    failed: false,
  }),
}));
vi.mock("@repo/hooks/use-groups", () => ({
  useGroups: () => ({ data: [], isLoading: false }),
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useClaimOpenTask: () => ({ mutateAsync: state.claim, isPending: false }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Sam Lee" : null),
    avatarTintFor: () => null,
  }),
}));

import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import type { OpenTask } from "@repo/hooks";
import { PostingScreen } from "@/frapp/tasks/posting-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { CONTROL_WORDS, moreLabel } from "@repo/validation";
import { screenText } from "@/test/screen-text";

const posting = {
  id: "open-1",
  title: "Stock the pantry",
  description: "Top shelf first",
  due_date: "2026-12-18",
  due_at: null,
  point_reward: 5,
  proof_kind: "photo",
  subtask_titles: ["Buy the cans"],
  scope: "chapter",
  scope_id: null,
  scope_name: null,
  scope_user_ids: null,
  status: "open",
  meeting_id: null,
  eligible_count: 12,
  viewer_can_claim: true,
} as unknown as OpenTask;

function ready(over: Partial<Extract<PostingPage, { status: "ready" }>> = {}) {
  return {
    status: "ready",
    posting,
    due: "Due Friday, December 18",
    dueUrgent: false,
    meta: `Anyone in the chapter · ${POSTING_PAGE_WORDS.canClaim(12)}`,
    who: "Anyone in the chapter",
    facts: [],
    canManage: false,
    canClaim: true,
    ...over,
  } as PostingPage;
}

describe("a posting's screen on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.pushed = [];
    state.replaced = [];
    state.page = { status: "loading" };
    state.sinks = null;
    state.hold = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <PostingScreen postingId="open-1" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const press = async (label: string) => {
    const target = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    )[0];
    if (!target) throw new Error(`Nothing to press named "${label}"`);
    // A "..." opens its menu where it was pressed.
    await act(async () =>
      target.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const pressRow = async (start: string) => {
    const node = tree!.root
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find((each) =>
        (each.props.accessibilityLabel as string | undefined)?.startsWith(
          `${start}, `,
        ),
      );
    if (!node) throw new Error(`No row "${start}"`);
    await act(async () => node.props.onPress());
  };
  const closeBubble = async () => {
    const outside = tree!.root
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find((each) => each.props.accessibilityLabel === CONTROL_WORDS.close);
    if (outside) await act(async () => outside.props.onPress());
  };
  const pressable = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    ).length > 0;

  const menuRows = () =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      )
      .map((node) => node.props.accessibilityLabel as string);

  it("says a posting claimed or taken down is gone, with a way back", async () => {
    state.page = { status: "gone" };
    await draw();
    expect(screenText(tree!)).toContain(POSTING_PAGE_WORDS.gone);
    await press(POSTING_PAGE_WORDS.backToTasks);
    expect(state.back).toHaveBeenCalled();
  });

  it("draws the head in web's words", async () => {
    state.page = ready();
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(POSTING_PAGE_WORDS.eyebrow);
    expect(text).toContain("Stock the pantry");
    expect(text).toContain("Due Friday, December 18");
    expect(text).toContain(POSTING_PAGE_WORDS.canClaim(12));
    expect(text).toContain("Top shelf first");
    expect(text).toContain("Buy the cans");
  });

  it("lets a member claim it, and opens the new task in its place", async () => {
    state.page = ready();
    state.claim.mockResolvedValue({ id: "t-9" });
    await draw();
    expect(pressable(POSTING_PAGE_WORDS.edit)).toBe(false);
    expect(screenText(tree!)).not.toContain(POSTING_PAGE_WORDS.assign);
    await press(POSTING_PAGE_WORDS.claim);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: TASK_VIEW_WORDS.claimed }),
    );
    expect(state.replaced).toEqual(["/task?id=t-9"]);
  });

  it("gives a manager Edit, Who can claim and Assign", async () => {
    state.page = ready({ canManage: true, canClaim: false });
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(POSTING_PAGE_WORDS.whoCanClaim);
    expect(text).toContain(POSTING_PAGE_WORDS.assign);
    expect(text).toContain(POSTING_PAGE_WORDS.assignPick);
    await press(POSTING_PAGE_WORDS.edit);
    expect(state.pushed).toEqual(["/task-edit?posting=open-1"]);
  });

  it("puts Edit first in the menu when Claim has the bar, and never in both (#9140)", async () => {
    state.page = ready({ canManage: true });
    await draw();
    expect(pressable(POSTING_PAGE_WORDS.claim)).toBe(true);
    expect(pressable(POSTING_PAGE_WORDS.edit)).toBe(false);
    await press(moreLabel("Stock the pantry"));
    expect(menuRows()).toEqual([
      POSTING_PAGE_WORDS.edit,
      POSTING_PAGE_WORDS.takeDown,
    ]);
    await press(POSTING_PAGE_WORDS.edit);
    expect(state.pushed).toEqual(["/task-edit?posting=open-1"]);
  });

  it("gives Edit the bar when there is no Claim, and keeps it out of the menu (#9140)", async () => {
    state.page = ready({ canManage: true, canClaim: false });
    await draw();
    expect(pressable(POSTING_PAGE_WORDS.claim)).toBe(false);
    expect(pressable(POSTING_PAGE_WORDS.edit)).toBe(true);
    await press(moreLabel("Stock the pantry"));
    expect(menuRows()).toEqual([POSTING_PAGE_WORDS.takeDown]);
  });

  it("opens the member's task once a hand-off lands", async () => {
    state.page = ready({ canManage: true });
    await draw();
    await act(async () => state.sinks!.onAssigned(posting, "u1", "t-7"));
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: POSTING_PAGE_WORDS.assigned("Stock the pantry", "Sam Lee"),
      }),
    );
    expect(state.replaced).toEqual(["/task?id=t-7"]);
  });

  it("takes it down only once asked, then leaves", async () => {
    state.page = ready({ canManage: true });
    await draw();
    const header = tree!.root.find(
      (node) => Array.isArray(node.props.more) && node.props.more.length > 0,
    );
    const takeDown = header.props.more.at(-1);
    expect(takeDown.label).toBe(POSTING_PAGE_WORDS.takeDown);
    expect(takeDown.danger).toBe(true);
    await act(async () => takeDown.onSelect());
    expect(state.remove).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(
      POSTING_PAGE_WORDS.takeDownTitle("Stock the pantry"),
    );
    await press(POSTING_PAGE_WORDS.takeDown);
    expect(state.remove).toHaveBeenCalledWith(posting);
    await act(async () => state.sinks!.onDeleted(posting));
    expect(state.back).toHaveBeenCalled();
  });

  it("changes who can claim it once the bubble is put away", async () => {
    state.page = ready({ canManage: true, canClaim: false });
    await draw();
    await pressRow(POSTING_PAGE_WORDS.whoCanClaim);
    await press("Philanthropy");
    expect(state.changeWho).not.toHaveBeenCalled();
    await closeBubble();
    expect(state.changeWho).toHaveBeenCalledWith(posting, {
      kind: "scope",
      claimScope: { role_id: "r1" },
    });
  });

  it("shows a role added to the chapter, and unticking it takes it off (#8816)", async () => {
    const added = { ...posting, also_role_ids: ["r1"] } as OpenTask;
    state.page = ready({ canManage: true, canClaim: false, posting: added });
    await draw();
    await pressRow(POSTING_PAGE_WORDS.whoCanClaim);
    await press("Philanthropy");
    await closeBubble();
    expect(state.changeWho).toHaveBeenCalledWith(added, {
      kind: "scope",
      claimScope: {},
    });
  });

  it("hands it over on Assign's one pick", async () => {
    state.page = ready({ canManage: true, canClaim: false });
    await draw();
    await pressRow(POSTING_PAGE_WORDS.assign);
    await press("Sam Lee");
    expect(state.assign).toHaveBeenCalledWith(posting, "u1");
  });

  it("says the plan's hold instead of handing it over", async () => {
    state.hold = "Plan paused";
    state.page = ready({ canManage: true, canClaim: false });
    await draw();
    await pressRow(POSTING_PAGE_WORDS.assign);
    await press("Sam Lee");
    expect(state.assign).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Plan paused",
      }),
    );
  });
});
