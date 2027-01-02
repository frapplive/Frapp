import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MANAGE = ["members:view", "rush:view", "rush:manage"];

const state = vi.hoisted(() => ({
  seen: vi.fn(),
  scrollTo: vi.fn(),
  permissions: [] as string[],
  on: true,
  offline: false,
  pipelineFailed: false,
  pipelineComing: false,
  pipelineAgain: false,
  formFailed: false,
  /** A failed read is a refresh: what was read before is still there. */
  refresh: false,
  /** Not read at all: a role that can't see it. */
  unread: false,
  refetch: vi.fn(),
  rolesRead: true,
  fontScale: 1,
  voteRoles: ["actives"] as string[],
  settingsSave: vi.fn(),
  formUpdate: vi.fn(),
  stagesSave: vi.fn(),
  createTag: vi.fn(),
  deleteTag: vi.fn(),
  replaceForm: vi.fn(),
  nav: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    useWindowDimensions: () => ({
      ...reactNativeStub.useWindowDimensions(),
      fontScale: state.fontScale,
    }),
  };
});
// The row a notice named scrolls the screen to it (#8526).
vi.mock("@/frapp/ui/screen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/frapp/ui/screen")>()),
  useScrollToView: () => state.scrollTo,
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => state.nav,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("expo-keep-awake", () => ({ useKeepAwake: vi.fn() }));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useMarkNotificationScreensSeen: state.seen,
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

const DOWN = new TypeError("Failed to fetch");
const QUESTIONS = [
  { id: "q1", type: "short_answer", title: "Major", required: false },
];
const query = (data: unknown, failed = false) => ({
  data: failed && !state.refresh ? undefined : data,
  isEnabled: !state.unread,
  isPending: false,
  isError: failed,
  isSuccess: !failed,
  isFetching: false,
  error: failed ? DOWN : null,
  errorUpdateCount: failed ? 1 : 0,
  failureCount: 0,
  fetchStatus: "idle",
  refetch: state.refetch,
});
const reading = () => ({
  ...query(undefined),
  isPending: true,
  isSuccess: false,
  isFetching: true,
  fetchStatus: "fetching",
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
    state.pipelineComing
      ? // Read again after it failed, its failure is forgotten but counted.
        { ...reading(), errorUpdateCount: state.pipelineAgain ? 1 : 0 }
      : query(
          {
            stale_days: 7,
            stages: STAGES,
            tags: [
              { id: "t1", chapter_id: "c", label: "legacy", created_at: "" },
            ],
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
  useRushSettingsSaving: () => null,
  useSaveRushStages: () => mutation(state.stagesSave),
  useCreateRushTag: () => mutation(state.createTag),
  useRenameRushTag: () => mutation(vi.fn()),
  useDeleteRushTag: () => mutation(state.deleteTag),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { name: "Theta Delta", logo_url: null } }),
}));
vi.mock("@repo/hooks/use-interest-form", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInterestFormSettings: () =>
    state.pipelineComing
      ? reading()
      : query(
          {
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
              questions: QUESTIONS,
            },
          },
          state.formFailed,
        ),
  // No save is ever still out here: the model's own spec holds those.
  useInterestFormQuestions: (settings?: { form?: { questions: unknown[] } }) =>
    settings?.form?.questions ?? [],
  // A change to the questions is told the list as it is when it is sent.
  useUpdateInterestForm: () =>
    mutation((change) =>
      state.formUpdate(
        typeof change === "function" ? change(QUESTIONS) : change,
      ),
    ),
  useAddInterestFormLabel: () => mutation(vi.fn()),
  useRemoveInterestFormLabel: () => mutation(vi.fn()),
  useReplaceInterestForm: () => mutation(state.replaceForm),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoles: () =>
    state.rolesRead
      ? query([
          { id: "actives", name: "Actives", permissions: [] },
          { id: "pledge", name: "New member", permissions: [] },
        ])
      : reading(),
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

import { drawQr } from "@repo/formatting/qr";
import { RECRUITMENT_WORDS } from "@repo/hooks/recruitment-settings";
import { InterestFormScreen } from "@/frapp/settings/recruitment-form";
import { StagesScreen, TagsScreen } from "@/frapp/settings/recruitment-lists";
import { RecruitmentScreen } from "@/frapp/settings/recruitment-screen";
import { AboutMark } from "@repo/ui/phone/word-mark";
import { tellOpenedAgain } from "@/frapp/ui/opened-again";
import { FrappUi } from "@/frapp/ui/provider";
import { Row } from "@repo/ui/phone/row";
import { SkeletonControl } from "@repo/ui/phone/skeleton";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { pressByLabel } from "@/test/press-by-label";
import { drawnText, screenText } from "@/test/screen-text";

/** Settings › Chapter › Recruitment on the phone (3F9, #7451). */
describe("the phone's Chapter › Recruitment", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = MANAGE;
    state.on = true;
    state.offline = false;
    state.pipelineFailed = false;
    state.pipelineComing = false;
    state.pipelineAgain = false;
    state.formFailed = false;
    state.refresh = false;
    state.unread = false;
    state.rolesRead = true;
    state.fontScale = 1;
    state.voteRoles = ["actives"];
    for (const fn of [
      state.settingsSave,
      state.formUpdate,
      state.createTag,
      state.deleteTag,
      state.replaceForm,
    ]) {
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

  it("draws nothing under the rules until they are in (#9265)", async () => {
    state.pipelineComing = true;
    await draw(<RecruitmentScreen />);
    expect(screenText(tree!)).toContain("Rules");
    expect(screenText(tree!)).not.toContain("Tools");
  });

  it("draws Rules and Tools", async () => {
    await draw(<RecruitmentScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Rules");
    expect(said).toContain("Needs follow-up after");
    expect(said).toContain("Open");
    expect(said).toContain("7 stages");
    expect(said).toContain("1 tag");
  });

  it("opens at the card channel a notice named, once, and reads that notice (#8526)", async () => {
    const layOut = () =>
      act(() =>
        tree!.root
          .findAll(
            (node) =>
              (node.type as unknown) === "View" &&
              node.props.collapsable === false &&
              typeof node.props.onLayout === "function" &&
              node.findAll(
                (row) =>
                  (row.type as unknown) === "View" &&
                  row.props.testID === "setting-card-channel",
              ).length > 0,
          )
          .forEach((node) => node.props.onLayout()),
      );
    await draw(<RecruitmentScreen setting="card-channel" />);
    layOut();
    layOut();
    expect(state.scrollTo).toHaveBeenCalledTimes(1);
    expect(state.seen).toHaveBeenCalledWith(["rush_settings"], {
      enabled: true,
    });
    // Another notice, with it in front, takes them there again.
    act(() => tellOpenedAgain());
    expect(state.scrollTo).toHaveBeenCalledTimes(2);

    // Opened from the list of pages, it stays at its top.
    act(() => tree!.unmount());
    await draw(<RecruitmentScreen />);
    layOut();
    act(() => tellOpenedAgain());
    expect(state.scrollTo).toHaveBeenCalledTimes(2);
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
    expect(said).toContain(RECRUITMENT_WORDS.joining.hint);
    expect(said).not.toMatch(/class/i);
    expect(
      tree!.root.findAllByType(AboutMark).map((mark) => mark.props.word),
    ).toContain(RECRUITMENT_WORDS.voting.footnote);
  });

  it("says what each setting does, in one line under it (#9448)", async () => {
    await draw(<RecruitmentScreen />);
    const said = screenText(tree!);
    for (const line of [
      RECRUITMENT_WORDS.staleDays.hint,
      RECRUITMENT_WORDS.voting.whoHint,
      RECRUITMENT_WORDS.voting.passHint(60),
      RECRUITMENT_WORDS.voting.abstainHint,
      RECRUITMENT_WORDS.voting.namesSeenByHint,
      RECRUITMENT_WORDS.joining.hint,
      RECRUITMENT_WORDS.signUps.contactsHint,
      RECRUITMENT_WORDS.signUps.cardHint,
      RECRUITMENT_WORDS.formHint,
      RECRUITMENT_WORDS.stages.hint,
      RECRUITMENT_WORDS.tags.hint,
    ]) {
      expect(said).toContain(line);
    }
  });

  describe("Voting on bids (#7674)", () => {
    const VOTING = RECRUITMENT_WORDS.voting;
    const { press } = pressByLabel(() => tree!);

    it("sits under its own heading, each rule with what it is now", async () => {
      await draw(<RecruitmentScreen />);
      const said = screenText(tree!);
      const at = [
        "Needs follow-up after",
        VOTING.heading,
        VOTING.who,
        "Actives",
        VOTING.quorum,
        VOTING.quorumOf(2, 3),
        VOTING.pass,
        VOTING.abstain,
        VOTING.namesSeenBy,
        VOTING.namesSeenByOptions.runner,
      ].map((words) => said.indexOf(words));
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(named("Quorum (%)", "onChangeText").props.value).toBe("50");
      expect(named(`${VOTING.pass} (%)`, "onChangeText").props.value).toBe(
        "60",
      );
    });

    /** A row by its title, whole. */
    const row = (title: string) =>
      tree!.root.find(
        (node) => node.type === Row && node.props.title === title,
      );
    const waits = (title: string) =>
      row(title).findAllByType(SkeletonControl).length > 0;

    it("draws every rule before the roles are read, with only what names a role still coming", async () => {
      state.rolesRead = false;
      await draw(<RecruitmentScreen />);
      expect(waits(VOTING.who)).toBe(true);
      expect(waits(RECRUITMENT_WORDS.joining.label)).toBe(true);
      expect(waits(VOTING.abstain)).toBe(false);
      expect(waits(VOTING.namesSeenBy)).toBe(false);
      expect(named("Quorum (%)", "onChangeText").props.value).toBe("50");
      act(() => tree!.unmount());

      state.rolesRead = true;
      await draw(<RecruitmentScreen />);
      expect(waits(VOTING.who)).toBe(false);
      expect(waits(RECRUITMENT_WORDS.joining.label)).toBe(false);
    });

    it.each([
      ["open", MANAGE],
      ["locked", ["members:view", "rush:view"]],
    ])(
      "cuts no title, %s, and gives it the whole row's width at large text",
      async (_how, permissions) => {
        state.permissions = permissions;
        const titleLines = (title: string) =>
          row(title)
            .findAllByType("Text" as never)
            .find((node) => drawnText(node) === title)!.props.numberOfLines;
        await draw(<RecruitmentScreen />);
        for (const title of [
          VOTING.who,
          VOTING.quorum,
          VOTING.pass,
          VOTING.abstain,
          VOTING.namesSeenBy,
          RECRUITMENT_WORDS.joining.label,
        ]) {
          expect(titleLines(title), title).toBeUndefined();
        }
        expect(row(VOTING.namesSeenBy).props.trailing).toBeTruthy();
        act(() => tree!.unmount());

        state.fontScale = 1.3;
        await draw(<RecruitmentScreen />);
        expect(row(VOTING.namesSeenBy).props.trailing).toBeUndefined();
        expect(drawnText(row(VOTING.namesSeenBy))).toContain(
          VOTING.namesSeenByOptions.runner,
        );
      },
    );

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

  describe("Stages, Tags and the sign-up form, until they are read", () => {
    const SCREENS = [
      ["Stages", () => <StagesScreen />, RECRUITMENT_WORDS.stages, "Coffee"],
      ["Tags", () => <TagsScreen />, RECRUITMENT_WORDS.tags, "legacy"],
      [
        "Sign-up form",
        () => <InterestFormScreen />,
        RECRUITMENT_WORDS.form,
        "Major",
      ],
      [
        "Question",
        () => <InterestFormScreen item="q1" />,
        RECRUITMENT_WORDS.form,
        RECRUITMENT_WORDS.deleteQuestion,
      ],
    ] as const;
    const loads = (label: string) =>
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === label,
      ).length > 0;

    it.each(SCREENS)(
      "%s draws the shape of its rows",
      async (_, screen, words) => {
        state.pipelineComing = true;
        await draw(screen());
        expect(loads(words.loading)).toBe(true);
        expect(screenText(tree!)).not.toContain("New stage");
      },
    );

    it.each(SCREENS)(
      "%s draws nothing for a role that can't see it, read before or not",
      async (_, screen, words, drawn) => {
        state.permissions = ["members:view"];
        state.unread = true;
        await draw(screen());
        expect(loads(words.loading)).toBe(false);
        expect(screenText(tree!)).not.toContain(drawn);
      },
    );

    it.each(SCREENS)(
      "%s says it didn't load, with Try again",
      async (_, screen, words, drawn) => {
        state.pipelineFailed = state.formFailed = true;
        await draw(screen());
        expect(screenText(tree!)).toContain(words.loadFailed);
        expect(screenText(tree!)).not.toContain(drawn);
        await pressByLabel(() => tree!).press("Try again");
        expect(state.refetch).toHaveBeenCalledOnce();
      },
    );

    it.each(SCREENS)(
      "%s stays under the card when a refresh fails",
      async (_, screen, words, drawn) => {
        state.pipelineFailed = state.formFailed = state.refresh = true;
        await draw(screen());
        expect(screenText(tree!)).toContain(words.refreshFailed);
        expect(screenText(tree!)).toContain(drawn);
      },
    );

    it("keeps the card, its Try again busy, while it is read again", async () => {
      state.pipelineFailed = true;
      await draw(<StagesScreen />);
      expect(screenText(tree!)).toContain(RECRUITMENT_WORDS.stages.loadFailed);
      const { press } = pressByLabel(() => tree!);
      await press("Try again");
      expect(state.refetch).toHaveBeenCalledOnce();

      state.pipelineFailed = false;
      state.pipelineComing = true;
      state.pipelineAgain = true;
      await act(async () =>
        tree!.update(
          <FrappUi>
            <StagesScreen />
          </FrappUi>,
        ),
      );
      expect(screenText(tree!)).toContain(RECRUITMENT_WORDS.stages.loadFailed);
      expect(loads(RECRUITMENT_WORDS.stages.loading)).toBe(false);
      expect(
        named("Try again", "onPress").props.accessibilityState,
      ).toMatchObject({ busy: true });
    });
  });

  it("keeps a tag's question open until it is deleted, and when it couldn't be", async () => {
    let refuse!: (error: Error) => void;
    state.deleteTag.mockReturnValueOnce(
      new Promise((_, reject) => (refuse = reject)),
    );
    const { press } = pressByLabel(() => tree!);
    await draw(<TagsScreen />);
    const row = tree!.root.find(
      (node) => node.type === Row && node.props.title === "legacy",
    );
    await act(async () => row.props.menu.at(-1).onSelect());
    const asked = RECRUITMENT_WORDS.tags.deleteTitle("legacy");
    await press(RECRUITMENT_WORDS.tags.deleteAction);
    await press(RECRUITMENT_WORDS.tags.deleteAction);
    await press("Cancel");
    expect(state.deleteTag).toHaveBeenCalledExactlyOnceWith("t1");
    expect(screenText(tree!)).toContain(asked);
    await act(async () => refuse(new Error("boom")));
    expect(toast).toHaveBeenCalled();
    expect(screenText(tree!)).toContain(asked);
    await press(RECRUITMENT_WORDS.tags.deleteAction);
    expect(screenText(tree!)).not.toContain(asked);
  });

  it("keeps Replace's question when the form couldn't be replaced", async () => {
    const { replaceTitle, form } = RECRUITMENT_WORDS;
    const { find, press } = pressByLabel(() => tree!);
    // The question's own Replace, over the one that opened it.
    const replace = () =>
      act(async () => find(form.replace).at(-1)!.props.onPress());
    await draw(<InterestFormScreen />);
    await press(form.replace);
    state.replaceForm.mockRejectedValueOnce(new Error("boom"));
    await replace();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: form.replaceFailed }),
    );
    expect(screenText(tree!)).toContain(replaceTitle);
    await replace();
    expect(state.replaceForm).toHaveBeenCalledTimes(2);
    expect(screenText(tree!)).not.toContain(replaceTitle);
  });

  it("keeps a question's Delete question open when it couldn't be deleted", async () => {
    const words = RECRUITMENT_WORDS;
    const { find, press } = pressByLabel(() => tree!);
    await draw(<InterestFormScreen item="q1" />);
    await press(words.deleteQuestion);
    state.formUpdate.mockRejectedValueOnce(new Error("boom"));
    await act(async () => find(words.deleteQuestion).at(-1)!.props.onPress());
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: words.deleteQuestionFailed }),
    );
    expect(screenText(tree!)).toContain(words.deleteQuestionTitle);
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

  it("shows the form's code with the whole phone to itself", async () => {
    await draw(<InterestFormScreen />);
    const code = () =>
      tree!.root.findAll(
        (node) =>
          node.props.d ===
          drawQr(`${webAppOrigin()}/f/abc`, { mark: true }).path,
      ).length > 0;
    expect(code()).toBe(false);
    const { form, moreFor, showQr } = RECRUITMENT_WORDS;
    const { press } = pressByLabel(() => tree!);
    await press(moreFor(form.defaultQr));
    await press(showQr);
    expect(code()).toBe(true);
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

  it("lists every stage in the board's order, each on a row of its own", async () => {
    await draw(<StagesScreen />);
    const said = screenText(tree!);
    const order = STAGES.map(({ label }) => said.indexOf(`\n${label}`));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("adds a stage after the one picked, once it has a name", async () => {
    const { press } = pressByLabel(() => tree!);
    await draw(<StagesScreen />);
    await press("New stage");
    await press("Save");
    expect(state.stagesSave).not.toHaveBeenCalled();
    const field = tree!.root.find(
      (node) =>
        node.props.autoFocus === true &&
        typeof node.props.onSubmitEditing === "function" &&
        typeof node.type === "string",
    );
    await act(async () => field.props.onChangeText("Dinner"));
    await press("Goes after, Coffee");
    await press("Engaged");
    await press("Save");
    const sent = state.stagesSave.mock.calls[0]![0] as { label: string }[];
    const labels = sent.map((row) => row.label);
    expect(labels.indexOf("Dinner")).toBe(labels.indexOf("Engaged") + 1);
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
    expect(named("Add a tag", "onSubmitEditing").props.value).toBe("athlete");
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
