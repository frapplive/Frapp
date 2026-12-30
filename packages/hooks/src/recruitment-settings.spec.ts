import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  RECRUITMENT_NONE,
  RECRUITMENT_WORDS,
  bidVoteSettings,
  interestFormStatus,
  pickedId,
  questionProblem,
  questionSummary,
  questionsWith,
  questionsWithout,
  recruitmentAccess,
  recruitmentPicks,
  shownStageCount,
  sortedTags,
  staleDaysProblem,
  useBidVoteSettings,
  votePassProblem,
  voteQuorumProblem,
  voterRolesAfter,
} from "./recruitment-settings";
import { RUSH_SETTINGS_COPY } from "@repo/validation";
import { createHookWrapper } from "./test-utils";
import type { InterestFormQuestion } from "./use-interest-form";
import type { RushSettings, RushStage, RushTag } from "./use-rush-pipeline";

const settings = (patch: Partial<RushSettings> = {}): RushSettings => ({
  stale_days: 7,
  bid_expiry_days: 7,
  new_member_role_id: null,
  default_new_member_role_id: "pledge",
  contacts_group_id: null,
  contacts_group_skipped: [],
  contacts_role_id: null,
  contacts_role_skipped: [],
  card_channel_id: null,
  vote_role_ids: ["actives"],
  vote_member_count: 47,
  vote_quorum_percent: 50,
  vote_pass_percent: 67,
  vote_can_abstain: true,
  vote_names_seen_by: "nobody",
  ...patch,
});

const roles = [
  { id: "president", name: "President", permissions: ["*"] },
  { id: "pledge", name: "New member", permissions: [] },
  { id: "chair", name: "Recruitment chair", permissions: ["rush:manage"] },
];

const question = (
  patch: Partial<InterestFormQuestion> = {},
): InterestFormQuestion => ({
  id: "q1",
  type: "short_answer",
  title: "Major",
  required: false,
  ...patch,
});

describe("recruitmentAccess", () => {
  it("reads with members:view and rush:view, changes with rush:manage", () => {
    expect(recruitmentAccess(["members:view", "rush:view"])).toEqual({
      view: true,
      manage: false,
    });
    expect(
      recruitmentAccess(["members:view", "rush:view", "rush:manage"]),
    ).toEqual({ view: true, manage: true });
    expect(recruitmentAccess(["rush:manage"])).toEqual({
      view: false,
      manage: false,
    });
    expect(recruitmentAccess(["*"])).toEqual({ view: true, manage: true });
    expect(recruitmentAccess(undefined).view).toBe(false);
  });
});

describe("staleDaysProblem", () => {
  it("says a number out of range", () => {
    expect(staleDaysProblem("7")).toBeNull();
    expect(staleDaysProblem(" 60 ")).toBeNull();
    for (const typed of ["0", "61", "", "2.5"]) {
      expect(staleDaysProblem(typed), typed).toBe("Pick from 1 to 60 days.");
    }
  });
});

describe("the two percents of a vote on bids", () => {
  it("holds quorum to 1 to 100 and yes votes to pass to 50 to 100", () => {
    for (const typed of ["1", " 50 ", "100"]) {
      expect(voteQuorumProblem(typed), typed).toBeNull();
    }
    for (const typed of ["0", "101", "", "66.7", "half"]) {
      expect(voteQuorumProblem(typed), typed).toBe(
        "Pick from 1 to 100 percent.",
      );
    }
    expect(votePassProblem("50")).toBeNull();
    expect(votePassProblem("67")).toBeNull();
    for (const typed of ["49", "101", ""]) {
      expect(votePassProblem(typed), typed).toBe(
        "Pick from 50 to 100 percent.",
      );
    }
  });
});

const VOTE_ROLES = [
  { id: "everyone", name: "Everyone", system_key: "EVERYONE" },
  { id: "actives", name: "Actives", system_key: "MEMBER" },
  { id: "exec", name: "Exec", permissions: ["*"] },
  { id: "alumni", name: "Alumni", system_key: "ALUMNI" },
];
/** Four actives, two of them on exec, and an exec who isn't an active. */
const VOTE_MEMBERS = [
  { role_ids: ["everyone", "actives", "exec"] },
  { role_ids: ["everyone", "actives", "exec"] },
  { role_ids: ["everyone", "actives"] },
  { role_ids: ["everyone", "actives"] },
  { role_ids: ["everyone", "exec"] },
];

describe("bidVoteSettings", () => {
  const draw = (
    patch: Partial<RushSettings> = {},
    over: Partial<Parameters<typeof bidVoteSettings>[0]> = {},
  ) =>
    bidVoteSettings({
      settings: settings({ vote_member_count: 4, ...patch }),
      roles: VOTE_ROLES,
      members: VOTE_MEMBERS,
      ...over,
    });

  it("lists the roles with a tick and a head count, Everyone left out", () => {
    expect(draw().who).toEqual({
      value: "Actives",
      options: [
        {
          id: "actives",
          label: "Actives",
          people: 4,
          spoken: "Actives, 4 people",
          picked: true,
          held: "One role has to vote",
        },
        {
          id: "exec",
          label: "Exec",
          people: 3,
          spoken: "Exec, 3 people",
          picked: false,
          held: null,
        },
        {
          id: "alumni",
          label: "Alumni",
          people: 0,
          spoken: "Alumni, 0 people",
          picked: false,
          held: null,
        },
      ],
    });
  });

  it("names one role, counts more, and holds only the last", () => {
    const { who } = draw({ vote_role_ids: ["exec", "actives"] });
    expect(who.value).toBe("2 roles");
    expect(who.options.map((option) => option.held)).toEqual([
      null,
      null,
      null,
    ]);
    expect(draw({ vote_role_ids: [] }).who.value).toBeNull();
  });

  it("says no number it doesn't have", () => {
    const { who } = draw({}, { members: undefined });
    expect(who.options[0]).toMatchObject({ people: null, spoken: "Actives" });
    expect(draw({}, { roles: undefined }).who).toEqual({
      value: null,
      options: [],
    });
  });

  it("holds a role past the most a chapter can pick", () => {
    const roles = Array.from({ length: 26 }, (_, at) => ({
      id: `r${at}`,
      name: `Role ${at}`,
    }));
    const { who } = draw(
      { vote_role_ids: roles.slice(0, 25).map((role) => role.id) },
      { roles },
    );
    expect(who.options[25]?.held).toBe("Up to 25 roles");
    expect(who.options[0]?.held).toBeNull();
  });

  it("says how many people quorum comes to, from the server's count", () => {
    expect(draw({ vote_member_count: 47 }).quorum).toEqual({
      percent: 50,
      of: "At least 24 of 47 voters have to answer for a name to get a result.",
    });
    expect(draw({ vote_member_count: 0 }).quorum.of).toBeNull();
  });

  it("counts each person once while a change of roles is on its way", () => {
    const saving = { vote_role_ids: ["actives", "exec"] };
    const picked = draw({ vote_member_count: 47 }, { saving });
    expect(picked.who.value).toBe("2 roles");
    expect(picked.quorum.of).toBe(
      "At least 3 of 5 voters have to answer for a name to get a result.",
    );
    expect(
      draw({ vote_member_count: 47 }, { saving, members: undefined }).quorum.of,
    ).toBeNull();
    // Any other change leaves the server's count in place.
    expect(
      draw({ vote_member_count: 47 }, { saving: { vote_quorum_percent: 100 } })
        .quorum,
    ).toEqual({
      percent: 100,
      of: "At least 47 of 47 voters have to answer for a name to get a result.",
    });
  });

  it("reads the other three", () => {
    const { pass, abstain, namesSeenBy } = draw({
      vote_names_seen_by: "runner",
    });
    expect(pass).toEqual({ percent: 67 });
    expect(abstain).toBe(true);
    expect(namesSeenBy).toEqual({
      value: "runner",
      label: "Whoever runs the vote",
      options: [
        { value: "nobody", label: "Nobody" },
        { value: "runner", label: "Whoever runs the vote" },
        { value: "everyone", label: "Every member" },
      ],
    });
  });

  it("ticks and unticks in the list's order, never the last away", () => {
    const { options } = draw({
      vote_role_ids: ["gone", "exec", "actives"],
    }).who;
    expect(voterRolesAfter(options, "alumni")).toEqual([
      "actives",
      "exec",
      "alumni",
    ]);
    expect(voterRolesAfter(options, "actives")).toEqual(["exec"]);
    expect(voterRolesAfter(draw().who.options, "actives")).toBeNull();
    expect(voterRolesAfter(options, "gone")).toBeNull();
  });
});

describe("useBidVoteSettings", () => {
  function setup(PUT: ReturnType<typeof vi.fn>) {
    const answers: Record<string, unknown> = {
      "/v1/users/me/permissions": { permissions: ["*"] },
      "/v1/rush/settings": settings({ vote_member_count: 4 }),
      "/v1/roles": VOTE_ROLES,
      "/v1/members": VOTE_MEMBERS,
    };
    const tell = vi.fn();
    const { result } = renderHook(() => useBidVoteSettings({ tell }), {
      wrapper: createHookWrapper({
        client: { GET: async (path: string) => ({ data: answers[path] }), PUT },
        chapterId: "c1",
        userId: "me",
      }),
    });
    return { result, tell };
  }
  const ticked = (hook: ReturnType<typeof setup>) =>
    hook.result.current.vote?.who.options
      .filter((option) => option.picked)
      .map((option) => option.id);

  it("ticks at once, and builds a second tick on the first", async () => {
    const answers: ((saved: unknown) => void)[] = [];
    const PUT = vi.fn(
      () => new Promise((resolve) => answers.push(resolve as () => void)),
    );
    const hook = setup(PUT);
    await waitFor(() => expect(ticked(hook)).toEqual(["actives"]));
    act(() => hook.result.current.toggleRole("exec"));
    await waitFor(() => expect(ticked(hook)).toEqual(["actives", "exec"]));
    act(() => hook.result.current.toggleRole("alumni"));
    await waitFor(() =>
      expect(ticked(hook)).toEqual(["actives", "exec", "alumni"]),
    );
    // One save at a time, so the later pick can't be overtaken.
    expect(PUT).toHaveBeenCalledTimes(1);
    await act(async () => answers[0]?.({ data: settings() }));
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(2));
    expect(PUT.mock.calls.map((call: unknown[]) => call[1])).toEqual([
      { body: { vote_role_ids: ["actives", "exec"] } },
      { body: { vote_role_ids: ["actives", "exec", "alumni"] } },
    ]);
  });

  it("shows every change still on its way, whichever settings they are", async () => {
    const answers: ((saved: unknown) => void)[] = [];
    const PUT = vi.fn(
      () => new Promise((resolve) => answers.push(resolve as () => void)),
    );
    const hook = setup(PUT);
    const quorum = () => hook.result.current.vote?.quorum.percent;
    await waitFor(() => expect(ticked(hook)).toEqual(["actives"]));
    act(() => hook.result.current.toggleRole("exec"));
    await waitFor(() => expect(ticked(hook)).toEqual(["actives", "exec"]));
    act(() => void hook.result.current.saveQuorum("60"));
    await waitFor(() => expect(quorum()).toBe(60));
    expect(ticked(hook)).toEqual(["actives", "exec"]);
    act(() => hook.result.current.toggleRole("alumni"));
    await waitFor(() =>
      expect(ticked(hook)).toEqual(["actives", "exec", "alumni"]),
    );
    expect(quorum()).toBe(60);

    // The first answer knows nothing of the other two, which still show.
    const saved = settings({ vote_role_ids: ["actives", "exec"] });
    await act(async () => answers[0]?.({ data: saved }));
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(2));
    expect(ticked(hook)).toEqual(["actives", "exec", "alumni"]);
    expect(quorum()).toBe(60);
    await act(async () =>
      answers[1]?.({ data: { ...saved, vote_quorum_percent: 60 } }),
    );
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(3));
    expect(PUT.mock.calls.map((call: unknown[]) => call[1])).toEqual([
      { body: { vote_role_ids: ["actives", "exec"] } },
      { body: { vote_quorum_percent: 60 } },
      { body: { vote_role_ids: ["actives", "exec", "alumni"] } },
    ]);
  });

  it("puts a change back when it isn't saved, and says so", async () => {
    const hook = setup(vi.fn().mockResolvedValue({ error: { status: 500 } }));
    await waitFor(() => expect(hook.result.current.vote).not.toBeNull());
    act(() => hook.result.current.setAbstain(false));
    await waitFor(() => expect(hook.tell).toHaveBeenCalledTimes(1));
    expect(hook.tell.mock.calls[0]?.[0]).toContain(
      "Couldn't change whether members can abstain",
    );
    expect(hook.result.current.vote?.abstain).toBe(true);
  });

  it("answers a number's field itself", async () => {
    const PUT = vi
      .fn()
      .mockResolvedValueOnce({ data: settings({ vote_quorum_percent: 60 }) })
      .mockResolvedValueOnce({ error: { status: 500 } });
    const hook = setup(PUT);
    await waitFor(() => expect(hook.result.current.vote).not.toBeNull());
    await act(async () =>
      expect(await hook.result.current.saveQuorum(" 60 ")).toBe(true),
    );
    expect(PUT.mock.calls[0]?.[1]).toEqual({
      body: { vote_quorum_percent: 60 },
    });
    await act(async () =>
      expect(await hook.result.current.savePass("75")).toContain(
        "Couldn't save the yes votes to pass",
      ),
    );
    expect(hook.tell).not.toHaveBeenCalled();
  });
});

describe("recruitmentPicks", () => {
  it("offers the default role first and never the President's", () => {
    const picks = recruitmentPicks({
      settings: settings(),
      roles,
      channels: [],
    });
    expect(picks.role.value).toBe(RECRUITMENT_NONE);
    expect(picks.role.options.map((o) => o.label)).toEqual([
      "New member (default)",
      "Recruitment chair",
    ]);
    expect(picks.role.noRole).toBe(false);
  });

  it("asks for a pick when the New members tier has no role", () => {
    const picks = recruitmentPicks({
      settings: settings({ default_new_member_role_id: null }),
      roles,
      channels: [],
    });
    expect(picks.role.value).toBeNull();
    expect(picks.role.noRole).toBe(true);
  });

  it("doesn't ask before the roles are read", () => {
    const picks = recruitmentPicks({
      settings: settings({ default_new_member_role_id: null }),
      roles: undefined,
      channels: undefined,
    });
    expect(picks.role.noRole).toBe(false);
  });

  it("lists open channels only, and says who isn't told", () => {
    const picks = recruitmentPicks({
      settings: settings({
        card_channel_id: "c1",
        contacts_role_id: "chair",
        contacts_role_skipped: [{ user_id: "u", display_name: "Sam Lee" }],
      } as Partial<RushSettings>),
      roles,
      channels: [
        { id: "c1", name: "recruitment" },
        { id: "c2", name: "old", archived_at: "2026-01-01" },
        { id: "c3", name: "dm", type: "DM" },
      ],
    });
    expect(picks.card.value).toBe("c1");
    expect(picks.card.options.map((o) => o.label)).toEqual([
      "No card",
      "#recruitment",
    ]);
    expect(picks.contacts.value).toBe("chair");
    expect(picks.contacts.skipped).toBe(
      "Sam Lee can't open recruitment, so isn't told.",
    );
  });

  it("shows nothing picked for a pick that's gone", () => {
    const picks = recruitmentPicks({
      settings: settings({ new_member_role_id: "gone", card_channel_id: "x" }),
      roles,
      channels: [],
    });
    expect(picks.role.value).toBeNull();
    expect(picks.card.value).toBeNull();
  });

  it("sends none as null", () => {
    expect(pickedId(RECRUITMENT_NONE)).toBeNull();
    expect(pickedId("chair")).toBe("chair");
  });
});

describe("the tools' rows", () => {
  it("says whether the form takes interest", () => {
    expect(interestFormStatus(undefined)).toBeNull();
    expect(interestFormStatus({ offered: false, form: null, labels: [] })).toBe(
      "Not offered",
    );
    const form = {
      id: "f",
      slug: "s",
      path: "/f/s",
      is_open: true,
      blurb: null,
      questions: [],
      ask_referrer: false,
      updated_at: "",
    };
    expect(interestFormStatus({ offered: true, form, labels: [] })).toBe(
      "Open",
    );
    expect(
      interestFormStatus({
        offered: true,
        form: { ...form, is_open: false },
        labels: [],
      }),
    ).toBe("Closed");
  });

  it("counts the stages on the board", () => {
    const stage = (hidden: boolean) => ({ hidden }) as RushStage;
    expect(shownStageCount([stage(false), stage(true), stage(false)])).toBe(
      "2 stages",
    );
    expect(shownStageCount([stage(false)])).toBe("1 stage");
  });

  it("sorts the tags by name", () => {
    const tag = (label: string) => ({ id: label, label }) as RushTag;
    expect(
      sortedTags([tag("legacy"), tag("athlete")]).map((t) => t.label),
    ).toEqual(["athlete", "legacy"]);
  });
});

describe("questions", () => {
  it("sums a question up", () => {
    expect(questionSummary(question())).toBe("Short answer");
    expect(questionSummary(question({ required: true }))).toBe(
      "Short answer · Required",
    );
  });

  it("says why a question isn't saved yet", () => {
    expect(questionProblem(question())).toBeNull();
    expect(questionProblem(question({ title: " " }))).toBe(
      RECRUITMENT_WORDS.needsTitle,
    );
    expect(
      questionProblem(
        question({
          type: "multiple_choice",
          options: [{ id: "o", label: "" }],
        }),
      ),
    ).toBe(RECRUITMENT_WORDS.needsOption);
  });

  it("puts a question in its place, or at the end, or takes it out", () => {
    const list = [question(), question({ id: "q2", title: "Hometown" })];
    expect(
      questionsWith(list, question({ title: "Minor" })).map((q) => q.title),
    ).toEqual(["Minor", "Hometown"]);
    expect(questionsWith(list, question({ id: "q3" })).length).toBe(3);
    expect(questionsWithout(list, "q1").map((q) => q.id)).toEqual(["q2"]);
  });
});

describe("Quorum, in words (#9448)", () => {
  it("says one voter as one", () => {
    expect(RUSH_SETTINGS_COPY.voting.quorumOf(1, 1)).toBe(
      "The one voter has to answer for a name to get a result.",
    );
  });
});

describe("Yes votes to pass, in words (#9448)", () => {
  const line = RUSH_SETTINGS_COPY.voting.passHint;
  it("says the share as the database counts it", () => {
    expect(line(50)).toBe(
      "More than half of the yes and no votes on a name have to be yes.",
    );
    expect(line(67)).toBe(
      "At least two thirds of the yes and no votes on a name have to be yes.",
    );
    expect(line(75)).toBe(
      "At least 75% of the yes and no votes on a name have to be yes.",
    );
    expect(line(100)).toBe(
      "All of the yes and no votes on a name have to be yes.",
    );
  });
});
