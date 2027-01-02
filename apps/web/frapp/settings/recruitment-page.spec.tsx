import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inSettings } from "@/tests/in-settings";
import { goBack } from "@/tests/in-shell";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { RECRUITMENT_WORDS } from "@repo/hooks/recruitment-settings";
import { RUSH_SETTINGS_COPY } from "@repo/validation";

const MANAGE = ["members:view", "rush:view", "rush:manage"];

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  on: true,
  offline: false,
  pipelineFailed: false,
  pipelineComing: false,
  pipelineAgain: false,
  formFailed: false,
  /** A failed read is a refresh: what was read before is still there. */
  refresh: false,
  replacing: false,
  refetch: vi.fn(),
  settingsSave: vi.fn(),
  formUpdate: vi.fn(),
  stagesSave: vi.fn(),
  createTag: vi.fn(),
  deleteTag: vi.fn(),
  removeLabel: vi.fn(),
  replaceForm: vi.fn(),
  form: null as unknown,
  voting: {} as Record<string, unknown>,
  search: "",
  seen: vi.fn(),
  scrollWithin: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/settings/chapter/recruitment",
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@repo/ui/web/scroll-within", () => ({
  scrollWithin: state.scrollWithin,
}));
vi.mock("./who-can", () => ({
  WhoCanGroup: () => <p>Permissions</p>,
  PermissionView: () => null,
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useFeatureModule: () => ({
      ready: true,
      on: state.on,
      canManage: true,
      pending: false,
      set: vi.fn(),
    }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    useMarkNotificationScreensSeen: state.seen,
  };
});
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { name: "Theta Delta", logo_url: null } }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));

const DOWN = new TypeError("Failed to fetch");
const query = (data: unknown, failed = false) => ({
  data: failed && !state.refresh ? undefined : data,
  isEnabled: true,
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

const stage = (
  id: string,
  label: string,
  category: string,
  hidden = false,
) => ({
  id,
  key: id,
  chapter_id: "c",
  label,
  category,
  position: 0,
  hidden,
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
  stage("s7", "Old", "closed", true),
];

vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRushPipeline: () =>
    state.pipelineComing
      ? {
          ...query(undefined),
          isPending: true,
          isFetching: true,
          fetchStatus: "fetching",
          // Read again after it failed, its failure is forgotten but counted.
          errorUpdateCount: state.pipelineAgain ? 1 : 0,
        }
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
      vote_role_ids: ["member"],
      vote_quorum_percent: 50,
      vote_pass_percent: 67,
      vote_can_abstain: true,
      vote_names_seen_by: "nobody",
      vote_member_count: 3,
      ...state.voting,
    }),
  useSaveRushSettings: () => mutation(state.settingsSave),
  useRushSettingsSaving: () => null,
  useSaveRushStages: () => mutation(state.stagesSave),
  useCreateRushTag: () => mutation(state.createTag),
  useRenameRushTag: () => mutation(vi.fn()),
  useDeleteRushTag: () => mutation(state.deleteTag),
}));
vi.mock("@repo/hooks/use-interest-form", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInterestFormSettings: () => query(state.form, state.formFailed),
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
  useRemoveInterestFormLabel: () => mutation(state.removeLabel),
  useReplaceInterestForm: () => ({
    ...mutation(state.replaceForm),
    isPending: state.replacing,
  }),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoles: () =>
    query([
      { id: "pledge", name: "New member", permissions: [] },
      { id: "chair", name: "Recruitment chair", permissions: [] },
      { id: "member", name: "Member", permissions: [] },
    ]),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMembers: () =>
    query([
      { user_id: "u1", role_ids: ["member"] },
      { user_id: "u2", role_ids: ["member", "chair"] },
      { user_id: "u3", role_ids: ["member"] },
      { user_id: "u4", role_ids: ["pledge"] },
    ]),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChannels: () => query([{ id: "ch1", name: "recruitment" }]),
}));

import { RecruitmentPage } from "./recruitment-page";

const QUESTIONS = [
  { id: "q1", type: "short_answer", title: "Major", required: false },
];
const FORM = {
  offered: true,
  labels: [
    { id: "l1", label: "tabling-quad", path: "/f/abc?src=tabling-quad" },
  ],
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
};

describe("Settings › Chapter › Recruitment", () => {
  beforeEach(() => {
    dropAllKeptDrafts();
    state.permissions = MANAGE;
    state.on = true;
    state.offline = false;
    state.pipelineFailed = false;
    state.pipelineComing = false;
    state.pipelineAgain = false;
    state.formFailed = false;
    state.refresh = false;
    state.replacing = false;
    state.form = FORM;
    state.voting = {};
    for (const fn of [
      state.settingsSave,
      state.formUpdate,
      state.stagesSave,
      state.createTag,
      state.deleteTag,
      state.replaceForm,
      state.refetch,
    ]) {
      fn.mockReset();
      fn.mockResolvedValue({});
    }
    state.stagesSave.mockResolvedValue(STAGES);
    toast.mockReset();
    state.search = "";
    state.scrollWithin.mockReset();
  });

  it("opens at the card channel a notice named, and reads that notice (#8526)", () => {
    const { container } = inSettings(
      "/settings/chapter/recruitment?setting=card-channel",
      (level) => <RecruitmentPage {...level} />,
    );
    expect(state.scrollWithin.mock.calls).toEqual([
      [
        container.querySelector('[data-setting="card-channel"]'),
        { block: "center" },
      ],
    ]);
    expect(state.scrollWithin.mock.calls[0]![0]).not.toBeNull();
    // The row leaves the address, so Back from a tool doesn't scroll again.
    expect(window.location.search).toBe("");
    expect(state.seen).toHaveBeenCalledWith(["rush_settings"], {
      enabled: true,
    });
  });

  it("stays at its top when the address names no row", () => {
    render(<RecruitmentPage />);
    expect(state.scrollWithin).not.toHaveBeenCalled();
  });

  it("draws nothing under the rules until they are in (#9265)", () => {
    state.pipelineComing = true;
    render(<RecruitmentPage />);
    expect(screen.getByRole("heading", { name: "Rules" })).toBeInTheDocument();
    // Beside them, with room for two columns, and hidden in one.
    const beside = screen.getByText("Permissions").parentElement!;
    expect(beside).toHaveClass("fr:@max-two-up:hidden");
    expect(beside).toContainElement(
      screen.getByRole("heading", { name: "Tools" }),
    );
  });

  it("draws Rules, Tools and Permissions", () => {
    render(<RecruitmentPage />);
    expect(screen.getByRole("heading", { name: "Rules" })).toBeInTheDocument();
    expect(screen.getByLabelText("Needs follow-up after (days)")).toHaveValue(
      "7",
    );
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByText("7 stages")).toBeInTheDocument();
    expect(screen.getByText("1 tag")).toBeInTheDocument();
    expect(screen.getByText("Permissions")).toBeInTheDocument();
  });

  it("shows only the switch while Recruitment is off", () => {
    state.on = false;
    render(<RecruitmentPage />);
    expect(screen.queryByText("Stages")).toBeNull();
  });

  it("shows nothing it can't read without rush:view", () => {
    state.permissions = ["members:view"];
    render(<RecruitmentPage view="stages" />);
    expect(screen.queryByRole("heading", { name: "Rules" })).toBeNull();
    expect(screen.queryByText("Tags")).toBeNull();
  });

  it("shows the days as facts with a lock to a role that can't change them", () => {
    state.permissions = ["members:view", "rush:view"];
    render(<RecruitmentPage />);
    expect(screen.queryByLabelText("Needs follow-up after (days)")).toBeNull();
    expect(screen.getByText("Needs follow-up after")).toBeInTheDocument();
    // Its number and unit, and a lock whose word is why: no sentence.
    const locks = screen.getAllByRole("button", {
      name: "Locked for your role",
    });
    expect(locks.map((lock) => lock.parentElement?.textContent)).toContain(
      "7 days",
    );
    expect(screen.queryByText(/Your role can't/)).toBeNull();
  });

  it("saves the days on leaving, and says a number out of range", async () => {
    render(<RecruitmentPage />);
    const field = screen.getByLabelText("Needs follow-up after (days)");
    await userEvent.clear(field);
    await userEvent.type(field, "99");
    await userEvent.tab();
    expect(screen.getByText("Pick from 1 to 60 days.")).toBeInTheDocument();
    expect(state.settingsSave).not.toHaveBeenCalled();
    await userEvent.clear(field);
    await userEvent.type(field, "9");
    await userEvent.tab();
    expect(state.settingsSave).toHaveBeenCalledWith({ stale_days: 9 });
  });

  it("says a failed read with a retry", () => {
    state.pipelineFailed = true;
    render(<RecruitmentPage />);
    expect(
      screen.getByText("Couldn't load the stages and tags."),
    ).toBeInTheDocument();
  });

  it("keeps the card, its Try again busy, while the stages are read again", async () => {
    const { loading, loadFailed } = RECRUITMENT_WORDS.stages;
    state.pipelineComing = true;
    const page = render(<RecruitmentPage view="stages" />);
    expect(screen.getByLabelText(loading)).toBeInTheDocument();

    state.pipelineComing = false;
    state.pipelineFailed = true;
    page.rerender(<RecruitmentPage view="stages" />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalledOnce();

    state.pipelineFailed = false;
    state.pipelineComing = true;
    state.pipelineAgain = true;
    page.rerender(<RecruitmentPage view="stages" />);
    expect(screen.getByText(loadFailed)).toBeInTheDocument();
    expect(screen.queryByLabelText(loading)).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });

  const READS = [
    ["stages", undefined, RECRUITMENT_WORDS.stages, () => "Coffee"],
    ["tags", undefined, RECRUITMENT_WORDS.tags, () => "legacy"],
    ["interest-form", undefined, RECRUITMENT_WORDS.form, () => "Tabling quad"],
    [
      "interest-form",
      "q1",
      RECRUITMENT_WORDS.form,
      () => RECRUITMENT_WORDS.deleteQuestion,
    ],
  ] as const;

  it.each(READS)(
    "says %s (%s) didn't load, with Try again",
    async (view, item, words, drawn) => {
      state.pipelineFailed = state.formFailed = true;
      render(<RecruitmentPage view={view} item={item} />);
      expect(screen.getByText(words.loadFailed)).toBeInTheDocument();
      expect(screen.queryByText(drawn())).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(state.refetch).toHaveBeenCalledOnce();
    },
  );

  it.each(READS)(
    "keeps %s (%s) under the card when a refresh fails",
    (view, item, words, drawn) => {
      state.pipelineFailed = state.formFailed = state.refresh = true;
      render(<RecruitmentPage view={view} item={item} />);
      expect(screen.getByText(words.refreshFailed)).toBeInTheDocument();
      expect(screen.getByText(drawn())).toBeInTheDocument();
    },
  );

  it("keeps Replace's question until the form is replaced, and when it couldn't be", async () => {
    const { replaceTitle, form } = RECRUITMENT_WORDS;
    const page = render(<RecruitmentPage view="interest-form" />);
    await userEvent.click(screen.getByRole("button", { name: form.replace }));
    const asked = { name: replaceTitle };
    const press = (name: string) =>
      userEvent.click(
        within(screen.getByRole("dialog", asked)).getByRole("button", { name }),
      );
    state.replaceForm.mockRejectedValueOnce(new Error("boom"));
    await press(form.replace);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: form.replaceFailed }),
    );
    expect(screen.getByRole("dialog", asked)).toBeInTheDocument();

    state.replacing = true;
    page.rerender(<RecruitmentPage view="interest-form" />);
    await press("Cancel");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog", asked)).toBeInTheDocument();

    state.replacing = false;
    page.rerender(<RecruitmentPage view="interest-form" />);
    await press(form.replace);
    expect(screen.queryByRole("dialog", asked)).toBeNull();
  });

  it("keeps a question's Delete question open when it couldn't be deleted", async () => {
    const words = RECRUITMENT_WORDS;
    render(<RecruitmentPage view="interest-form" item="q1" />);
    const press = () =>
      userEvent.click(
        screen.getAllByRole("button", { name: words.deleteQuestion }).at(-1)!,
      );
    await press();
    state.formUpdate.mockRejectedValueOnce(new Error("boom"));
    await press();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: words.deleteQuestionFailed }),
    );
    expect(
      screen.getByRole("dialog", { name: words.deleteQuestionTitle }),
    ).toBeInTheDocument();
  });

  it("asks before a name being typed is thrown away", async () => {
    render(<RecruitmentPage view="stages" />);
    await userEvent.click(screen.getByRole("button", { name: "New stage" }));
    await userEvent.type(screen.getByRole("textbox"), "Dinner");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard your changes?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("dialog", { name: "New stage" })).toBeNull();
  });

  it("keeps a tag's question open until it is deleted, and when it couldn't be", async () => {
    let refuse!: (error: Error) => void;
    state.deleteTag.mockReturnValueOnce(
      new Promise((_, reject) => (refuse = reject)),
    );
    const { deleteTitle, deleteAction } = RECRUITMENT_WORDS.tags;
    render(<RecruitmentPage view="tags" />);
    await userEvent.click(
      screen.getByRole("button", { name: RECRUITMENT_WORDS.moreFor("legacy") }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: deleteAction }));
    const asked = { name: deleteTitle("legacy") };
    const press = (name: string) =>
      userEvent.click(
        within(screen.getByRole("dialog", asked)).getByRole("button", { name }),
      );
    await press(deleteAction);
    await press("Cancel");
    await userEvent.keyboard("{Escape}");
    expect(state.deleteTag).toHaveBeenCalledExactlyOnceWith("t1");
    expect(screen.getByRole("dialog", asked)).toBeInTheDocument();
    await act(async () => refuse(new Error("boom")));
    expect(toast).toHaveBeenCalled();
    await press(deleteAction);
    expect(screen.queryByRole("dialog", asked)).toBeNull();
  });

  it("opens and closes the interest form", async () => {
    render(<RecruitmentPage view="interest-form" />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Taking interest" }),
    );
    expect(state.formUpdate).toHaveBeenCalledWith({ is_open: false });
    expect(screen.getByText("Tabling quad")).toBeInTheDocument();
  });

  it("removes a code from its ⋯ only after asking (#7900)", async () => {
    render(<RecruitmentPage view="interest-form" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Tabling quad" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Remove code/ }),
    );
    expect(state.removeLabel).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Remove Tabling quad?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove code" }),
    );
    expect(state.removeLabel).toHaveBeenCalledWith("l1");
  });

  it("gives a code's QR its own button where it can't be removed", () => {
    state.permissions = ["members:view", "rush:view"];
    render(<RecruitmentPage view="interest-form" />);
    expect(
      screen.queryByRole("button", { name: "More for Tabling quad" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Download QR: Tabling quad" }),
    ).toBeInTheDocument();
  });

  it("renames a stage from its own button, not a one-item menu (#7900)", async () => {
    render(<RecruitmentPage view="stages" />);
    const rename = screen.getAllByRole("button", { name: /^Rename / })[0]!;
    await userEvent.click(rename);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("holds the form's writes offline", () => {
    state.offline = true;
    render(<RecruitmentPage view="interest-form" />);
    expect(
      screen.getByRole("switch", { name: "Taking interest" }),
    ).toBeDisabled();
  });

  it("says a form not offered", () => {
    state.form = { offered: false, form: null, labels: [] };
    render(<RecruitmentPage view="interest-form" />);
    expect(screen.getByText(/aren't offered for NPHC/)).toBeInTheDocument();
  });

  it("edits one question as a step and saves the list", async () => {
    render(<RecruitmentPage view="interest-form" item="q1" />);
    const field = screen.getByLabelText("Question");
    await userEvent.clear(field);
    await userEvent.type(field, "Minor");
    await userEvent.tab();
    expect(state.formUpdate).toHaveBeenCalledWith({
      questions: [expect.objectContaining({ id: "q1", title: "Minor" })],
    });
  });

  it("opens a question as a page under the form, with one way back (#7897)", async () => {
    inSettings("/settings/chapter/recruitment?view=interest-form", (level) => (
      <RecruitmentPage {...level} />
    ));
    const row = () => screen.findByRole("button", { name: /^Major/ });
    await userEvent.click(await row());
    expect(screen.getByLabelText("Question")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recruitment" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Sign-up form" }));
    expect(await row()).toBeInTheDocument();
    expect(window.location.search).toBe("?view=interest-form");
    // The browser's Back goes up one page too.
    await userEvent.click(await row());
    await goBack();
    expect(await row()).toBeInTheDocument();
  });

  it("holds a question back until it has words", async () => {
    render(<RecruitmentPage view="interest-form" item="new" />);
    await userEvent.click(screen.getByRole("switch", { name: "Required" }));
    expect(
      screen.getByText("Write the question to save it."),
    ).toBeInTheDocument();
    expect(state.formUpdate).not.toHaveBeenCalled();
  });

  describe("a question that couldn't be saved", () => {
    const press = async (name: RegExp | string) =>
      userEvent.click(await screen.findByRole("button", { name }));
    const openForm = () =>
      inSettings(
        "/settings/chapter/recruitment?view=interest-form",
        (level) => <RecruitmentPage {...level} />,
      );

    it("is there when a new one is opened again, until it is discarded", async () => {
      state.formUpdate.mockRejectedValue(new Error("boom"));
      openForm();
      await press("Add a question");
      await userEvent.type(screen.getByLabelText("Question"), "Hometown");
      await press("Sign-up form");
      expect(state.formUpdate).toHaveBeenCalled();
      await press("Add a question");
      expect(screen.getByLabelText("Question")).toHaveValue("Hometown");
      expect(screen.getByText("Draft restored")).toBeInTheDocument();
      await press("Discard");
      expect(screen.getByLabelText("Question")).toHaveValue("");
      await press("Sign-up form");
      await press("Add a question");
      expect(screen.getByLabelText("Question")).toHaveValue("");
      expect(screen.queryByText("Draft restored")).toBeNull();
    });

    it("keeps a change to one on the form, until it saves", async () => {
      state.formUpdate.mockRejectedValueOnce(new Error("boom"));
      openForm();
      await press(/^Major/);
      await userEvent.type(screen.getByLabelText("Question"), " and year");
      await press("Sign-up form");
      await press(/^Major/);
      expect(screen.getByLabelText("Question")).toHaveValue("Major and year");
      await userEvent.click(screen.getByLabelText("Question"));
      await userEvent.tab();
      expect(state.formUpdate).toHaveBeenCalledTimes(2);
      await waitFor(() =>
        expect(screen.queryByText("Draft restored")).toBeNull(),
      );
    });

    it.each([
      [
        "a click",
        async () => {
          await press("Discard");
          expect(screen.getByLabelText("Question")).toHaveFocus();
        },
      ],
      [
        "the keyboard",
        () => userEvent.keyboard("{Shift>}{Tab}{/Shift}{Enter}"),
      ],
    ])(
      "is discarded with %s, from the field too, and not saved",
      async (_, discard) => {
        state.formUpdate.mockRejectedValueOnce(new Error("boom"));
        openForm();
        await press(/^Major/);
        await userEvent.type(screen.getByLabelText("Question"), " and year");
        await press("Sign-up form");
        await press(/^Major/);
        await userEvent.type(screen.getByLabelText("Question"), " of study");
        await discard();
        expect(screen.getByLabelText("Question")).toHaveValue("Major");
        expect(screen.queryByText("Draft restored")).toBeNull();
        // Nor as the field is left after it.
        await press("Sign-up form");
        expect(state.formUpdate).toHaveBeenCalledOnce();
      },
    );

    it("isn't offered again once it saved", async () => {
      openForm();
      await press("Add a question");
      await userEvent.type(screen.getByLabelText("Question"), "Hometown");
      await press("Sign-up form");
      await press("Add a question");
      expect(screen.getByLabelText("Question")).toHaveValue("");
    });
  });

  it("says a question that's gone", () => {
    render(<RecruitmentPage view="interest-form" item="gone" />);
    expect(
      screen.getByText("This question isn't on the form anymore."),
    ).toBeInTheDocument();
  });

  it("hides a stage and saves the whole list", async () => {
    render(<RecruitmentPage view="stages" />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Show Coffee on the board" }),
    );
    const sent = state.stagesSave.mock.calls[0]![0] as {
      label: string;
      hidden: boolean;
    }[];
    expect(sent.find((row) => row.label === "Coffee")?.hidden).toBe(true);
  });

  it("lists every stage in the board's order, with a grip only where one can move", () => {
    render(<RecruitmentPage view="stages" />);
    const list = screen.getByRole("list", { name: "Stages" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual([
      "New",
      "Reached outContacted",
      "Met",
      "CoffeeMet",
      "Engaged",
      "Bid ready",
      "Closed",
      "OldClosed · Hidden",
    ]);
    // Met and Coffee are one kind, Closed and Old another.
    expect(list.querySelectorAll("[data-sortable-grip]")).toHaveLength(4);
  });

  it("moves a stage by its grip's arrows, among the ones of its kind only", async () => {
    render(<RecruitmentPage view="stages" />);
    const grip = screen.getByRole("button", { name: /^Reorder Coffee/ });
    act(() => grip.focus());
    // Engaged is another kind: the caret stays on Coffee's grip.
    await userEvent.keyboard("{ArrowDown}");
    expect(grip).toHaveFocus();
    expect(state.stagesSave).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowUp}");
    const sent = state.stagesSave.mock.calls[0]![0] as { label: string }[];
    const labels = sent.map((row) => row.label);
    expect(labels.indexOf("Coffee")).toBe(labels.indexOf("Met") - 1);
  });

  it("adds a stage after the one picked, once it has a name", async () => {
    render(<RecruitmentPage view="stages" />);
    await userEvent.click(screen.getByRole("button", { name: "New stage" }));
    const dialog = await screen.findByRole("dialog", { name: "New stage" });
    expect(
      within(dialog).getByRole("button", { name: "Goes after, Coffee" }),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.stagesSave).not.toHaveBeenCalled();
    await userEvent.type(within(dialog).getByRole("textbox"), "Dinner");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Goes after, Coffee" }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Engaged" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    const sent = state.stagesSave.mock.calls[0]![0] as { label: string }[];
    const labels = sent.map((row) => row.label);
    expect(labels.indexOf("Dinner")).toBe(labels.indexOf("Engaged") + 1);
    expect(screen.queryByRole("dialog", { name: "New stage" })).toBeNull();
  });

  it("adds a tag, and says a failed add", async () => {
    state.createTag.mockRejectedValue(new Error("boom"));
    render(<RecruitmentPage view="tags" />);
    expect(screen.getByText("legacy")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Add a tag"), "athlete{Enter}");
    expect(state.createTag).toHaveBeenCalledWith("athlete");
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringContaining("Couldn't add athlete"),
      }),
    );
    expect(screen.getByLabelText("Add a tag")).toHaveValue("athlete");
  });

  it("reads the tags under View only to a role that can't change them", () => {
    state.permissions = ["members:view", "rush:view"];
    render(<RecruitmentPage view="tags" />);
    expect(screen.queryByLabelText("Add a tag")).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "View only. Locked for your role",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Locked for your role")).toBeNull();
  });

  it("reads every rule as a fact with a lock to a role that can't change them", () => {
    state.permissions = ["members:view", "rush:view"];
    render(<RecruitmentPage />);
    // No picker: the value in words, and a lock.
    expect(
      screen.queryByRole("button", { name: /New member role/ }),
    ).toBeNull();
    const values = screen
      .getAllByRole("button", { name: "Locked for your role" })
      .map((lock) => lock.parentElement?.textContent);
    expect(values).toEqual([
      "7 days",
      "Member",
      "50%",
      "67%",
      "On",
      "Nobody",
      "New member (default)",
      "No role",
      "No card",
    ]);
  });

  describe("Voting on bids (#7674)", () => {
    const pill = () => screen.getByRole("button", { name: /^Who votes/ });

    it("sits under its own heading, one control for each rule", () => {
      render(<RecruitmentPage />);
      // The days come first, under Rules itself; the cards after say what they are.
      const headings = screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent);
      const first = headings.indexOf("Rules");
      expect(first).toBeGreaterThan(-1);
      expect(headings.slice(first, first + 3)).toEqual([
        "Rules",
        "Voting on bids",
        "Joining",
      ]);
      expect(pill()).toHaveAccessibleName("Who votes, Member");
      expect(screen.getByLabelText("Quorum (%)")).toHaveValue("50");
      // How many of the three voters that comes to.
      expect(
        screen.getByText(
          "At least 2 of 3 voters have to answer for a name to get a result.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Yes votes to pass (%)")).toHaveValue("67");
      // Each rule says what it does, in a line under it (#9448).
      for (const line of [
        RUSH_SETTINGS_COPY.voting.whoHint,
        RUSH_SETTINGS_COPY.voting.passHint(67),
        RUSH_SETTINGS_COPY.voting.abstainHint,
        RUSH_SETTINGS_COPY.voting.namesSeenByHint,
        RUSH_SETTINGS_COPY.staleDays.hint,
        RUSH_SETTINGS_COPY.joining.hint,
        RUSH_SETTINGS_COPY.signUps.contactsHint,
        RUSH_SETTINGS_COPY.signUps.cardHint,
        RUSH_SETTINGS_COPY.formHint,
        RUSH_SETTINGS_COPY.stages.hint,
        RUSH_SETTINGS_COPY.tags.hint,
      ]) {
        expect(screen.getByText(line)).toBeInTheDocument();
      }
      expect(
        screen.getByRole("switch", { name: "Members can abstain" }),
      ).toBeChecked();
      expect(
        screen.getByRole("button", { name: "Who can see who voted, Nobody" }),
      ).toBeInTheDocument();
    });

    it("adds a role to who votes, with how many people hold each", async () => {
      render(<RecruitmentPage />);
      await userEvent.click(pill());
      expect(
        screen.getByRole("option", { name: /^Member, 3 people/ }),
      ).toHaveAttribute("aria-checked", "true");
      await userEvent.click(
        screen.getByRole("option", { name: "Recruitment chair, 1 person" }),
      );
      expect(state.settingsSave).toHaveBeenCalledWith({
        vote_role_ids: ["chair", "member"],
      });
    });

    it("keeps the last role that votes, and says why", async () => {
      render(<RecruitmentPage />);
      await userEvent.click(pill());
      await userEvent.click(
        screen.getByRole("option", { name: /^Member, 3 people/ }),
      );
      expect(screen.getByText("One role has to vote")).toBeInTheDocument();
      expect(state.settingsSave).not.toHaveBeenCalled();
    });

    it("counts the roles once more than one votes", () => {
      state.voting = { vote_role_ids: ["member", "chair"] };
      render(<RecruitmentPage />);
      expect(pill()).toHaveAccessibleName("Who votes, 2 roles");
    });

    it("saves each percent on leaving, and says one out of range", async () => {
      render(<RecruitmentPage />);
      const quorum = screen.getByLabelText("Quorum (%)");
      await userEvent.clear(quorum);
      await userEvent.type(quorum, "60");
      await userEvent.tab();
      expect(state.settingsSave).toHaveBeenLastCalledWith({
        vote_quorum_percent: 60,
      });

      const pass = screen.getByLabelText("Yes votes to pass (%)");
      await userEvent.clear(pass);
      await userEvent.type(pass, "40");
      await userEvent.tab();
      expect(
        screen.getByText("Pick from 50 to 100 percent."),
      ).toBeInTheDocument();
      expect(state.settingsSave).toHaveBeenCalledTimes(1);
    });

    it("saves the switch, and who can see who voted", async () => {
      render(<RecruitmentPage />);
      await userEvent.click(
        screen.getByRole("switch", { name: "Members can abstain" }),
      );
      expect(state.settingsSave).toHaveBeenLastCalledWith({
        vote_can_abstain: false,
      });
      await userEvent.click(
        screen.getByRole("button", { name: /^Who can see who voted/ }),
      );
      await userEvent.click(
        screen.getByRole("option", { name: "Every member" }),
      );
      expect(state.settingsSave).toHaveBeenLastCalledWith({
        vote_names_seen_by: "everyone",
      });
    });

    it("says a rule that didn't save", async () => {
      state.settingsSave.mockRejectedValue(new Error("boom"));
      render(<RecruitmentPage />);
      await userEvent.click(
        screen.getByRole("switch", { name: "Members can abstain" }),
      );
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringContaining(
            "Couldn't change whether members can abstain",
          ),
        }),
      );
    });

    it("holds all five offline", () => {
      state.offline = true;
      render(<RecruitmentPage />);
      expect(pill()).toBeDisabled();
      expect(screen.getByLabelText("Quorum (%)")).toBeDisabled();
      expect(screen.getByLabelText("Yes votes to pass (%)")).toBeDisabled();
      expect(
        screen.getByRole("switch", { name: "Members can abstain" }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: /^Who can see who voted/ }),
      ).toBeDisabled();
    });
  });
});
