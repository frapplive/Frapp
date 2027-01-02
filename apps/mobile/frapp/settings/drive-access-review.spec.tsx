import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  offline: false,
  members: new Map<string, string>(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => state.members.get(id) ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FrappClientProvider } from "@repo/hooks";
import type { DriveAccessReview } from "@repo/hooks/drive-access";
import { googleDriveKeys } from "@repo/hooks/use-google-drive";
import { ProgressBar } from "@repo/ui/phone/progress";
import { DriveAccessReviewScreen } from "@/frapp/settings/drive-access-review";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const REVIEW = "/v1/google-drive/access/review";

const folders = (...names: string[]) =>
  names.map((name) => ({ id: name, name, can: "writer" as const }));
const nobody = {
  user_id: null,
  role_id: null,
  role_name: null,
  address: null,
  every_folder: false,
  folders: [],
  view_only: [],
};

const READING: DriveAccessReview = {
  ready: false,
  folders_done: 18,
  folders_total: 54,
  problem: null,
  seen: null,
  losing: [],
  getting: [],
  no_account: [],
};
const READY: DriveAccessReview = {
  ...READING,
  ready: true,
  folders_done: 54,
  seen: "seen-1",
  losing: [
    {
      ...nobody,
      kind: "member",
      user_id: "u-maya",
      every_folder: true,
    },
    {
      ...nobody,
      kind: "account",
      address: "old.officer@example.com",
      folders: folders("Budget", "Bylaws", "Minutes"),
    },
    { ...nobody, kind: "link", folders: folders("Photos") },
  ],
  getting: [
    {
      kind: "role",
      id: "r-treasurer",
      name: "Treasurer",
      color: null,
      user_ids: ["u-jordan"],
      email: "treasurer@example.com",
      every_folder: false,
      folders: [
        { id: "f-budget", name: "Budget", can: "writer" },
        { id: "f-bylaws", name: "Bylaws", can: "reader" },
      ],
    },
  ],
  no_account: [
    {
      user_id: "u-casey",
      role_id: null,
      role_name: "Actives",
      address: null,
    },
  ],
};

/** Settings › Resources › Google Drive › Review access in Drive (#6598). */
describe("the phone's review of who can open the folders in Drive", () => {
  const router = vi.mocked(useRouter)();
  const api = { GET: vi.fn(), POST: vi.fn() };
  /** What the review answers each time it is asked. */
  const reviewed = (...answers: object[]) => {
    for (const answer of answers.slice(0, -1)) {
      api.POST.mockResolvedValueOnce(answer);
    }
    api.POST.mockImplementation((path: string) =>
      Promise.resolve(path === REVIEW ? answers.at(-1) : undefined),
    );
  };
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    api.GET.mockReset();
    api.POST.mockReset();
    vi.mocked(router.canGoBack).mockReturnValue(true);
    state.offline = false;
    state.members = new Map([
      ["u-maya", "Maya Ortiz"],
      ["u-jordan", "Jordan Lee"],
      ["u-casey", "Casey Park"],
    ]);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve));
    });
  const draw = async () => {
    // Google Drive's own screen, which it is pushed from, has read its status.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 60_000 } },
    });
    queryClient.setQueryData(googleDriveKeys.chapter("c1"), { access: null });
    await act(async () => {
      tree = create(
        <QueryClientProvider client={queryClient}>
          <FrappClientProvider client={api as never} chapterId="c1">
            <FrappUi>
              <DriveAccessReviewScreen />
            </FrappUi>
          </FrappClientProvider>
        </QueryClientProvider>,
      );
    });
    await settle();
  };
  const said = () => screenText(tree!);
  const named = (label: string) =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.accessibilityLabel === "string" &&
        (node.props.accessibilityLabel === label ||
          node.props.accessibilityLabel.startsWith(`${label}, `)),
    );
  const press = async (label: string) => {
    const [node] = named(label);
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
    await settle();
  };
  const turnedOn = () =>
    api.POST.mock.calls.filter(([path]) => path === "/v1/google-drive/access");

  it("waits before the folders are counted", async () => {
    reviewed({ data: { ...READING, folders_done: 0, folders_total: 0 } });
    await draw();
    expect(said()).toContain("Checking who can open each folder");
    expect(said()).not.toContain("0 folders");
    expect(named("Turn on")[0]!.props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it("says how far the folders are read, and can't be turned on yet", async () => {
    reviewed({ data: READING });
    await draw();
    expect(said()).toContain("Checking who can open each folder");
    expect(said()).toContain("18 of 54 folders");
    expect(tree!.root.findByType(ProgressBar).props.share).toBeCloseTo(1 / 3);
    await press("Turn on");
    expect(turnedOn()).toHaveLength(0);
  });

  it("lists who loses, who gets and who has no account, in that order", async () => {
    reviewed({ data: READY });
    await draw();
    const order = [
      "Losing access",
      "Maya Ortiz",
      "old.officer@example.com",
      "Anyone with the link",
      "Getting access",
      "Treasurer",
      "No Google account",
      "Casey Park",
    ].map((words) => said().indexOf(words));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(said()).toMatch(/Losing access\n3\n/);
    expect(said()).toMatch(/No Google account\n1\n/);
    expect(said()).toContain("2 folders");
    expect(named("Search")).toHaveLength(0);
  });

  it("opens a row's folders, and not one whose line names them all", async () => {
    reviewed({ data: READY });
    await draw();
    expect(named("Anyone with the link")).toHaveLength(0);
    expect(named("Maya Ortiz")).toHaveLength(0);
    await press("old.officer@example.com");
    expect(said()).toMatch(/Budget\nBylaws\nMinutes/);
  });

  it("says whether each folder someone gets can be changed", async () => {
    reviewed({ data: READY });
    await draw();
    await press("Treasurer");
    expect(said()).toMatch(/Budget\nEdit\nBylaws\nView/);
  });

  it("says when nobody loses or gets access, and leaves out an empty last list", async () => {
    reviewed({ data: { ...READY, losing: [], getting: [], no_account: [] } });
    await draw();
    expect(said()).toContain("Nobody loses access.");
    expect(said()).toContain("Everyone already has the right access.");
    expect(said()).not.toContain("No Google account");
  });

  describe("a long list", () => {
    const many = Array.from({ length: 150 }, (_, at) => {
      const user_id = `u-${at}`;
      return {
        ...nobody,
        kind: "member" as const,
        user_id,
        every_folder: true,
      };
    });
    const type = (words: string) => {
      const field = tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.placeholder === "Search" &&
          typeof node.props.onChangeText === "function",
      );
      return act(async () => field.props.onChangeText(words));
    };

    beforeEach(async () => {
      for (const [at, { user_id }] of many.entries()) {
        state.members.set(user_id, at === 88 ? "Priya Nair" : `Member ${at}`);
      }
      reviewed({ data: { ...READY, losing: many } });
      await draw();
    });

    it("is there whole, and searched", async () => {
      expect(said()).toContain("Member 149");
      await type("priya");
      expect(said()).toContain("Priya Nair");
      expect(said()).not.toContain("Member 149");
      // A section the search finds nothing in isn't there.
      expect(said()).not.toContain("Getting access");
      expect(said()).not.toContain("Nobody");
    });

    it("says when nothing is found, and goes back to the list", async () => {
      await type("zzzz");
      expect(said()).not.toContain("Losing access");
      expect(said()).toContain("zzzz");
      await press("Clear search");
      expect(said()).toContain("Member 149");
    });
  });

  it("says what stops it, with Try again and no Turn on", async () => {
    reviewed(
      { data: { ...READING, problem: "shared_drive" } },
      { data: READY },
    );
    await draw();
    expect(said()).toContain("Couldn't check access in Drive");
    expect(said()).toContain("Connect a folder that isn't in a shared drive");
    expect(named("Turn on")).toHaveLength(0);
    await press("Try again");
    expect(said()).toContain("Losing access");
    expect(named("Turn on")).not.toHaveLength(0);
  });

  it("says a refusal as it was sent", async () => {
    reviewed({
      error: {
        code: "google_drive.refused",
        status: 403,
        message: "Only officers can look at this.",
      },
      response: { status: 403 },
    });
    await draw();
    expect(said()).toContain("Only officers can look at this.");
    expect(named("Turn on")).toHaveLength(0);
  });

  it("turns on with the list that was read, and goes back to Google Drive", async () => {
    api.POST.mockImplementation((path: string) =>
      Promise.resolve(
        path === REVIEW ? { data: READY } : { data: { state: "on" } },
      ),
    );
    await draw();
    await press("Turn on");
    expect(turnedOn()).toEqual([
      ["/v1/google-drive/access", { body: { seen: "seen-1" } }],
    ]);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Access in Drive follows Frapp" }),
    );
    expect(router.back).toHaveBeenCalledOnce();
  });

  it("leaves the page that covers it by then alone", async () => {
    let answer: ((given: unknown) => void) | undefined;
    api.POST.mockImplementation((path: string) =>
      path === REVIEW
        ? Promise.resolve({ data: READY })
        : new Promise((resolve) => {
            answer = resolve;
          }),
    );
    await draw();
    await press("Turn on");
    const { __blur, __refocus } = (await import("expo-router")) as unknown as {
      __blur: () => void;
      __refocus: () => void;
    };
    act(() => __blur());
    answer!({ data: { state: "on" } });
    await settle();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Access in Drive follows Frapp" }),
    );
    expect(router.back).not.toHaveBeenCalled();
    act(() => __refocus());
  });

  it("opens Google Drive after a link opened the review", async () => {
    vi.mocked(router.canGoBack).mockReturnValue(false);
    api.POST.mockImplementation((path: string) =>
      Promise.resolve(
        path === REVIEW ? { data: READY } : { data: { state: "on" } },
      ),
    );
    await draw();
    await press("Turn on");
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(
      "/settings-page?page=resources&view=drive",
    );
  });

  it("shows the new list when access changed since it was read", async () => {
    const changed = {
      ...READY,
      seen: "seen-2",
      losing: [
        ...READY.losing,
        {
          ...nobody,
          kind: "group" as const,
          address: "alumni@example.com",
          every_folder: true,
        },
      ],
    };
    let reads = 0;
    api.POST.mockImplementation((path: string) =>
      Promise.resolve(
        path === REVIEW
          ? { data: reads++ === 0 ? READY : changed }
          : {
              error: { code: "google_drive.access_changed", status: 409 },
              response: { status: 409 },
            },
      ),
    );
    await draw();
    expect(said()).not.toContain("alumni@example.com");
    await press("Turn on");
    await settle();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Access has changed. Look at the list again.",
      }),
    );
    expect(said()).toContain("alumni@example.com");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("can't be turned on offline", async () => {
    reviewed({ data: READY });
    state.offline = true;
    await draw();
    await press("Turn on");
    expect(turnedOn()).toHaveLength(0);
  });
});
