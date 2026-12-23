import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MANAGE = ["members:view", "rush:view", "rush:manage"];

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  on: true,
  offline: false,
  pipelineFailed: false,
  voteRoles: ["actives"] as string[],
  settingsSave: vi.fn(),
  formUpdate: vi.fn(),
  stagesSave: vi.fn(),
  createTag: vi.fn(),
  nav: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("react-native-qrcode-svg", () => ({ default: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => state.nav,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useFeatureModule: () => ({
      ready: true,
      on: state.on,
      canManage: true,
      pending: false,
      set: vi.fn(),
    }),
    useWhoCan: () => ({
      loading: false,
      failed: false,
      retry: vi.fn(),
      hues: new Map(),
      rowsFor: () => [],
      viewOf: () => null,
    }),
  };
});
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));

const query = (data: unknown, failed = false) => ({
  data: failed ? undefined : data,
  isPending: false,
  isError: failed,
  isSuccess: !failed,
  isFetching: false,
  error: failed ? new TypeError("Failed to fetch") : null,
  refetch: vi.fn(),
});
const mutation = (fn: (value: unknown) => unknown) => ({
  mutate: (
    value: unknown,
    handlers?: {
      onSuccess?: (v: unknown) => void;
      onError?: (e: unknown) => void;
    },
  ) =>
    Promise.resolve(fn(value)).then(
      (result) => handlers?.onSuccess?.(result),
      (error) => handlers?.onError?.(error),
    ),
  mutateAsync: fn,
  isPending: false,
});
const stage = (id: string, label: string, category: string) => ({
  id,
  key: id,
  chapter_id: "c",
  label,
  category,
  position: 0,
  hidden: false,
  created_at: "",
  updated_at: "",
});
const STAGES = [
  stage("s1", "New", "new"),
  stage("s2", "Reached out", "contacted"),
  stage("s3", "Met", "met"),
  stage("s3b", "Coffee", "met"),
  stage("s4", "Engaged", "engaged"),
  stage("s5", "Bid ready", "bid_ready"),
  stage("s6", "Closed", "closed"),
];

vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRushPipeline: () =>
    query(
      {
        stale_days: 7,
        stages: STAGES,
        tags: [{ id: "t1", chapter_id: "c", label: "legacy", created_at: "" }],
        candidates: [],
      },
      state.pipelineFailed,
    ),
  useRushSettings: () =>
    query({
      stale_days: 7,
      new_member_role_id: null,
      default_new_member_role_id: "pledge",
      contacts_group_id: null,
      contacts_group_skipped: [],
      contacts_role_id: null,
      contacts_role_skipped: [],
      card_channel_id: null,
      vote_role_ids: state.voteRoles,
      vote_member_count: 3,
      vote_quorum_percent: 50,
      vote_pass_percent: 60,
      vote_can_abstain: true,
      vote_names_seen_by: "runner",
    }),
  useSaveRushSettings: () => mutation(state.settingsSave),
  useSaveRushStages: () => mutation(state.stagesSave),
  useCreateRushTag: () => mutation(state.createTag),
  useRenameRushTag: () => mutation(vi.fn()),
  useDeleteRushTag: () => mutation(vi.fn()),
}));
vi.mock("@repo/hooks/use-interest-form", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInterestFormSettings: () =>
    query({
      offered: true,
      labels: [],
      form: {
        id: "f1",
        slug: "abc",
        path: "/f/abc",
        is_open: true,
        blurb: null,
        ask_referrer: false,
        updated_at: "",
        questions: [
          { id: "q1", type: "short_answer", title: "Major", required: false },
        ],
      },
    }),
  useUpdateInterestForm: () => mutation(state.formUpdate),
  useAddInterestFormLabel: () => mutation(vi.fn()),
  useRemoveInterestFormLabel: () => mutation(vi.fn()),
  useReplaceInterestForm: () => mutation(vi.fn()),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoles: () =>
    query([
      { id: "actives", name: "Actives", permissions: [] },
      { id: "pledge", name: "New member", permissions: [] },
    ]),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMembers: () =>
    query([
      { role_ids: ["actives"] },
      { role_ids: ["actives"] },
      { role_ids: ["actives", "pledge"] },
    ]),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChannels: () => query([{ id: "ch1", name: "recruitment" }]),
}));

import { RECRUITMENT_WORDS } from "@repo/hooks/recruitment-settings";
import { InterestFormScreen } from "@/frapp/settings/recruitment-form";
import { StagesScreen, TagsScreen } from "@/frapp/settings/recruitment-lists";
import { RecruitmentScreen } from "@/frapp/settings/recruitment-screen";
import { AboutMark } from "@/frapp/ui/about-mark";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

/** Settings › Chapter › Recruitment on the phone (3F9, #7451). */
describe("the phone's Chapter › Recruitment", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = MANAGE;
    state.on = true;
    state.offline = false;
    state.pipelineFailed = false;
    state.voteRoles = ["actives"];
    for (const fn of [state.settingsSave, state.formUpdate, state.createTag]) {
      fn.mockResolvedValue({});
    }
    state.stagesSave.mockResolvedValue(STAGES);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const named = (label: string, handler: string) =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props[handler] === "function",
    );

  it("draws Rules and Tools", async () => {
    await draw(<RecruitmentScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Rules");
    expect(said).toContain("Needs follow-up after");
    expect(said).toContain("Open");
    expect(said).toContain("7 stages");
    expect(said).toContain("1 tag");
  });

  it("shows only the switch while Recruitment is off", async () => {
    state.on = false;
    await draw(<RecruitmentScreen />);
    expect(screenText(tree!)).not.toContain("Stages");
  });

  it("reads the rules to a role that can't change them", async () => {
    state.permissions = ["members:view", "rush:view"];
    await draw(<RecruitmentScreen />);
    // Each is a fact, its value and a lock whose word says why.
    const said = screenText(tree!);
    expect(said).toContain("Needs follow-up after");
    expect(said).toContain("7 days");
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === "Locked for your role",
      ).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("asks for the role a prospect is invited to, and for no class", async () => {
    await draw(<RecruitmentScreen />);
    const said = screenText(tree!);
    expect(said).toContain(RECRUITMENT_WORDS.joining.label);
    expect(said).not.toMatch(/class/i);
    expect(
      tree!.root.findAllByType(AboutMark).map((mark) => mark.props.word),
    ).toContain(RECRUITMENT_WORDS.joining.footnote);
  });

  describe("Voting on bids (#7674)", () => {
    const VOTING = RECRUITMENT_WORDS.voting;
    const { press } = pressByLabel(() => tree!);

    it("comes first, each rule with what it is now", async () => {
      await draw(<RecruitmentScreen />);
      const said = screenText(tree!);
      const at = [
        VOTING.heading,
        VOTING.who,
        "Actives",
        VOTING.quorum,
        VOTING.quorumOf(2, 3),
        VOTING.pass,
        VOTING.abstain,
        VOTING.namesSeenBy,
        VOTING.namesSeenByOptions.runner,
        "Needs follow-up after",
      ].map((words) => said.indexOf(words));
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(named("Quorum (%)", "onChangeText").props.value).toBe("50");
      expect(named(`${VOTING.pass} (%)`, "onChangeText").props.value).toBe(
        "60",
      );
    });

    it("adds a voting role, and keeps the last one", async () => {
      await draw(<RecruitmentScreen />);
      await press(`${VOTING.who}, Actives`);
      await press("Actives, 3 people. One role has to vote");
      expect(state.settingsSave).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain(VOTING.whoLast);
      await press("New member, 1 person");
      expect(state.settingsSave).toHaveBeenCalledWith({
        vote_role_ids: ["actives", "pledge"],
      });
    });

    it("counts the roles once there are two", async () => {
      state.voteRoles = ["actives", "pledge"];
      await draw(<RecruitmentScreen />);
      expect(screenText(tree!)).toContain("2 roles");
    });

    it("saves a quorum, and says one that is out of range", async () => {
      await draw(<RecruitmentScreen />);
      const box = () =>
        tree!.root.find(
          (node) =>
            typeof node.props.onChangeText === "function" &&
            String(node.props.accessibilityLabel).startsWith("Quorum (%)"),
        );
      await act(async () => box().props.onChangeText("0"));
      await act(async () => box().props.onSubmitEditing());
      expect(state.settingsSave).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain("Pick from 1 to 100 percent.");
      await act(async () => box().props.onChangeText("40"));
      await act(async () => box().props.onSubmitEditing());
      expect(state.settingsSave).toHaveBeenCalledWith({
        vote_quorum_percent: 40,
      });
    });

    it("saves abstaining and who can see who voted, and says a failure", async () => {
      await draw(<RecruitmentScreen />);
      await act(async () =>
        named(VOTING.abstain, "onValueChange").props.onValueChange(false),
      );
      expect(state.settingsSave).toHaveBeenLastCalledWith({
        vote_can_abstain: false,
      });
      state.settingsSave.mockRejectedValue(new Error("boom"));
      await press(`${VOTING.namesSeenBy}, ${VOTING.namesSeenByOptions.runner}`);
      await press(VOTING.namesSeenByOptions.everyone);
      expect(state.settingsSave).toHaveBeenLastCalledWith({
        vote_names_seen_by: "everyone",
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringContaining(VOTING.failed.namesSeenBy),
        }),
      );
    });

    it("is read, not changed, by a role that can't", async () => {
      state.permissions = ["members:view", "rush:view"];
      await draw(<RecruitmentScreen />);
      const said = screenText(tree!);
      expect(said).toContain("Actives");
      expect(said).toContain("50%");
      expect(said).toContain("60%");
      expect(said).toContain(VOTING.namesSeenByOptions.runner);
      expect(
        tree!.root.findAll(
          (node) => typeof node.props.onChangeText === "function",
        ),
      ).toEqual([]);
    });

    it("holds every rule offline", async () => {
      state.offline = true;
      await draw(<RecruitmentScreen />);
      expect(named("Quorum (%)", "onChangeText").props.editable).toBe(false);
      expect(named(VOTING.abstain, "onValueChange").props.disabled).toBe(true);
    });
  });

  it("says a failed read", async () => {
    state.pipelineFailed = true;
    await draw(<RecruitmentScreen />);
    expect(screenText(tree!)).toContain("Couldn't load the stages and tags.");
  });

  it("opens the stages as their own screen", async () => {
    await draw(<RecruitmentScreen />);
    const row = tree!.root.find(
      (node) =>
        node.props.title === "Stages" &&
        typeof node.props.onOpen === "function",
    );
    act(() => row.props.onOpen());
    expect(state.nav).toHaveBeenCalledWith(
      "/settings-page?page=recruitment&view=stages",
    );
  });

  it("closes the interest form", async () => {
    await draw(<InterestFormScreen />);
    await act(async () =>
      named("Taking interest", "onValueChange").props.onValueChange(false),
    );
    expect(state.formUpdate).toHaveBeenCalledWith({ is_open: false });
  });

  it("holds the form's writes offline", async () => {
    state.offline = true;
    await draw(<InterestFormScreen />);
    expect(named("Taking interest", "onValueChange").props.disabled).toBe(true);
  });

  it("saves one question's change into the list", async () => {
    await draw(<InterestFormScreen item="q1" />);
    const field = tree!.root.find(
      (node) =>
        node.props.value === "Major" &&
        typeof node.props.onChangeText === "function",
    );
    await act(async () => field.props.onChangeText("Minor"));
    await act(async () =>
      named("Required", "onValueChange").props.onValueChange(true),
    );
    expect(state.formUpdate).toHaveBeenCalledWith({
      questions: [
        expect.objectContaining({ id: "q1", title: "Minor", required: true }),
      ],
    });
  });

  it("hides a stage and saves the whole list", async () => {
    await draw(<StagesScreen />);
    await act(async () =>
      named("Show Coffee on the board", "onValueChange").props.onValueChange(
        false,
      ),
    );
    const sent = state.stagesSave.mock.calls[0]![0] as {
      label: string;
      hidden: boolean;
    }[];
    expect(sent.find((row) => row.label === "Coffee")?.hidden).toBe(true);
  });

  it("adds a tag, and says a failed add", async () => {
    state.createTag.mockRejectedValue(new Error("boom"));
    await draw(<TagsScreen />);
    const add = named("Add a tag", "onSubmitEditing");
    await act(async () => add.props.onChangeText("athlete"));
    await act(async () =>
      named("Add a tag", "onSubmitEditing").props.onSubmitEditing(),
    );
    expect(state.createTag).toHaveBeenCalledWith("athlete");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringContaining("Couldn't add athlete"),
      }),
    );
  });

  it("reads the tags to a role that can't change them", async () => {
    state.permissions = ["members:view", "rush:view"];
    await draw(<TagsScreen />);
    const said = screenText(tree!);
    expect(said).toContain("legacy");
    expect(said).toContain("View only");
    expect(said).not.toContain("Locked for your role");
  });
});
