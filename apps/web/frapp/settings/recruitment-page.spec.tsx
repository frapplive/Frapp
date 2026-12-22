import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const MANAGE = ["members:view", "rush:view", "rush:manage"];

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  on: true,
  offline: false,
  pipelineFailed: false,
  settingsSave: vi.fn(),
  formUpdate: vi.fn(),
  stagesSave: vi.fn(),
  createTag: vi.fn(),
  removeLabel: vi.fn(),
  form: null as unknown,
  bidClass: null as string | null,
  bidNight: true,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/settings/chapter/recruitment",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("./who-can", () => ({
  WhoCanGroup: () => <p>Who can</p>,
  PermissionView: () => null,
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
      bid_expiry_days: 3,
      new_member_role_id: null,
      default_new_member_role_id: "pledge",
      contacts_group_id: null,
      contacts_group_skipped: [],
      contacts_role_id: null,
      contacts_role_skipped: [],
      card_channel_id: null,
      new_member_class_id: state.bidClass,
      bid_night_screen: state.bidNight,
    }),
  useSaveRushSettings: () => mutation(state.settingsSave),
  useSaveRushStages: () => mutation(state.stagesSave),
  useCreateRushTag: () => mutation(state.createTag),
  useRenameRushTag: () => mutation(vi.fn()),
  useDeleteRushTag: () => mutation(vi.fn()),
}));
vi.mock("@repo/hooks/use-interest-form", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInterestFormSettings: () => query(state.form),
  useUpdateInterestForm: () => mutation(state.formUpdate),
  useAddInterestFormLabel: () => mutation(vi.fn()),
  useRemoveInterestFormLabel: () => mutation(state.removeLabel),
  useReplaceInterestForm: () => mutation(vi.fn()),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoles: () =>
    query([
      { id: "pledge", name: "New member", permissions: [] },
      { id: "chair", name: "Recruitment chair", permissions: [] },
    ]),
}));
vi.mock("@repo/hooks/use-pledge-classes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePledgeClasses: () =>
    query([
      { id: "k26", name: "Fall 2026" },
      { id: "k27", name: "Spring 2027" },
    ]),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChannels: () => query([{ id: "ch1", name: "recruitment" }]),
}));

import { RecruitmentPage } from "./recruitment-page";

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
    questions: [
      { id: "q1", type: "short_answer", title: "Major", required: false },
    ],
  },
};

describe("Settings › Chapter › Recruitment", () => {
  beforeEach(() => {
    state.permissions = MANAGE;
    state.on = true;
    state.offline = false;
    state.pipelineFailed = false;
    state.form = FORM;
    state.bidClass = null;
    state.bidNight = true;
    for (const fn of [
      state.settingsSave,
      state.formUpdate,
      state.stagesSave,
      state.createTag,
    ]) {
      fn.mockReset();
      fn.mockResolvedValue({});
    }
    state.stagesSave.mockResolvedValue(STAGES);
    toast.mockReset();
  });

  it("draws Rules, Tools and Who can", () => {
    render(<RecruitmentPage />);
    expect(screen.getByRole("heading", { name: "Rules" })).toBeInTheDocument();
    expect(screen.getByLabelText("Needs follow-up after (days)")).toHaveValue(
      "7",
    );
    expect(screen.getByLabelText("Bids expire after (days)")).toHaveValue("3");
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByText("7 stages")).toBeInTheDocument();
    expect(screen.getByText("1 tag")).toBeInTheDocument();
    expect(screen.getByText("Who can")).toBeInTheDocument();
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

  it("opens and closes the interest form", async () => {
    render(<RecruitmentPage view="interest-form" />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Taking interest" }),
    );
    expect(state.formUpdate).toHaveBeenCalledWith({ is_open: false });
    expect(screen.getByText("tabling-quad")).toBeInTheDocument();
  });

  it("removes a code from its ⋯ only after asking (#7900)", async () => {
    render(<RecruitmentPage view="interest-form" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for tabling-quad" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: /Remove code/ }),
    );
    expect(state.removeLabel).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Remove tabling-quad?",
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
      screen.queryByRole("button", { name: "More for tabling-quad" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Download QR: tabling-quad" }),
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

  it("holds a question back until it has words", async () => {
    render(<RecruitmentPage view="interest-form" item="new" />);
    await userEvent.click(screen.getByRole("switch", { name: "Required" }));
    expect(
      screen.getByText("Write the question to save it."),
    ).toBeInTheDocument();
    expect(state.formUpdate).not.toHaveBeenCalled();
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
  });

  it("reads the tags under View only to a role that can't change them", () => {
    state.permissions = ["members:view", "rush:view"];
    render(<RecruitmentPage view="tags" />);
    expect(screen.queryByLabelText("Add a tag")).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "View only. Locked for your role",
      }),
    ).toHaveAttribute("data-view-only");
    expect(screen.queryByText("Locked for your role")).toBeNull();
  });

  // Cutover 4.3 (#6561): the class a yes moves into, and bid night's switch.
  it("picks the new member class for bids", async () => {
    state.bidClass = "k26";
    render(<RecruitmentPage />);
    expect(screen.getByRole("heading", { name: "Bids" })).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /New member class/ }),
    );
    await userEvent.click(screen.getByRole("option", { name: "Spring 2027" }));
    expect(state.settingsSave).toHaveBeenCalledWith({
      new_member_class_id: "k27",
    });
  });

  it("turns the bid night screen off", async () => {
    render(<RecruitmentPage />);
    const toggle = screen.getByRole("switch", { name: "Bid night screen" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await userEvent.click(toggle);
    expect(state.settingsSave).toHaveBeenCalledWith({
      bid_night_screen: false,
    });
  });

  it("shows the bid rules as facts with a lock for a role that can't change them", () => {
    state.permissions = ["members:view", "rush:view"];
    state.bidNight = false;
    state.bidClass = "k26";
    render(<RecruitmentPage />);
    // No switch and no picker: the value in words, and a lock.
    expect(
      screen.queryByRole("switch", { name: "Bid night screen" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /New member class/ }),
    ).toBeNull();
    const values = screen
      .getAllByRole("button", { name: "Locked for your role" })
      .map((lock) => lock.parentElement?.textContent);
    expect(values).toEqual([
      "7 days",
      "3 days",
      "New member (default)",
      "No role",
      "No card",
      "Fall 2026",
      "Off",
    ]);
  });
});
