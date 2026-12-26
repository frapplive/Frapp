import { describe, expect, it } from "vitest";
import {
  NO_BASE_ROLE_ENTRY,
  pickRepeatPreset,
  TASK_REPEAT_NEEDS_DUE_DATE,
  TASK_TITLE_MAX_LENGTH,
} from "@repo/validation";
import {
  checkTaskForm,
  TASK_FORM_WORDS,
  taskFormDraftFrom,
  taskFormDraftOf,
  taskFormDraftOfSeed,
  taskFormEdit,
  taskFormCreate,
  taskFormReady,
  taskFormChapter,
  taskFormRows,
  withTaskFormDefaults,
  taskFormSet,
  withTaskFormAudience,
  withoutTaskFormAudience,
  withoutTaskFormPerson,
  withTaskFormDue,
  taskFormSetRemovable,
  taskFormWhose,
  withTaskFormLeftOut,
  withTaskFormUpForGrabs,
  withTaskFormPerson,
  postingFormDraftOf,
  postingFormSave,
  type PostingFormStored,
  type TaskFormDraft,
  type TaskFormStored,
} from "./task-form";

// Built on this device's clock, so each reads the same in any zone.
const now = new Date(2026, 11, 4, 14, 20);

const draft = (patch: Partial<TaskFormDraft> = {}): TaskFormDraft => ({
  ...taskFormDraftFrom({ title: "Take out the recycling" }),
  assigneeIds: ["user-jordan"],
  ...patch,
});

describe("taskFormReady", () => {
  it("is grey until there is a title and someone it's for", () => {
    expect(taskFormReady(taskFormDraftFrom())).toBe(false);
    expect(taskFormReady(draft({ assigneeIds: [] }))).toBe(false);
    expect(taskFormReady(draft())).toBe(true);
  });
});

describe("People", () => {
  it("adds each person once, and takes one off", () => {
    const two = withTaskFormPerson(
      withTaskFormPerson(draft(), "user-tess"),
      "user-tess",
    );
    expect(two.assigneeIds).toEqual(["user-jordan", "user-tess"]);
    expect(withoutTaskFormPerson(two, "user-jordan").assigneeIds).toEqual([
      "user-tess",
    ]);
  });
});

describe("a set in People (2026-12-17)", () => {
  const exec = { kind: "tier", id: "tier-exec" } as const;

  it("replaces the people, and a person replaces it", () => {
    const set = withTaskFormAudience(draft(), exec);
    expect(set).toMatchObject({ assigneeIds: [], audience: exec });
    expect(taskFormSet(set)).toEqual(exec);
    expect(taskFormReady(set)).toBe(true);
    const person = withTaskFormPerson(set, "user-tess");
    expect(person).toMatchObject({
      audience: null,
      assigneeIds: ["user-tess"],
    });
    expect(taskFormSet(withoutTaskFormAudience(set))).toBeNull();
  });

  it("gives each member a copy: the chapter narrowed to the set", () => {
    const role = { kind: "role", id: "role-rush" } as const;
    const group = { kind: "group", id: "group-fall" } as const;
    expect(checkTaskForm(withTaskFormAudience(draft(), exec), now)).toEqual({
      ok: true,
      value: {
        title: "Take out the recycling",
        audience: "everyone",
        audience_tier_id: "tier-exec",
      },
    });
    expect(
      checkTaskForm(withTaskFormAudience(draft(), role), now),
    ).toMatchObject({
      ok: true,
      value: { audience: "everyone", audience_role_id: "role-rush" },
    });
    expect(
      checkTaskForm(withTaskFormAudience(draft(), group), now),
    ).toMatchObject({
      ok: true,
      value: { audience: "everyone", audience_group_id: "group-fall" },
    });
    const chapter = checkTaskForm(
      withTaskFormAudience(draft(), { kind: "chapter" }),
      now,
    );
    expect(chapter).toEqual({
      ok: true,
      value: { title: "Take out the recycling", audience: "everyone" },
    });
  });

  it("is open to the set's members when up for grabs", () => {
    const grabs = (audience: Parameters<typeof withTaskFormAudience>[1]) =>
      taskFormCreate(
        {
          ...withTaskFormAudience(draft(), audience),
          upForGrabs: true,
          due: "2026-12-18",
        },
        now,
      );
    expect(grabs(exec)).toMatchObject({
      ok: true,
      value: { route: "open-tasks", body: { tier_id: "tier-exec" } },
    });
    expect(grabs({ kind: "role", id: "role-rush" })).toMatchObject({
      value: { body: { role_id: "role-rush" } },
    });
    const chapter = grabs({ kind: "chapter" });
    expect(chapter.ok && chapter.value.body).not.toHaveProperty("user_ids");
  });

  it("can't repeat yet, and an Edit refuses it", () => {
    const set = {
      ...withTaskFormAudience(draft(), exec),
      due: "2026-12-13",
      repeat: pickRepeatPreset(taskFormDraftFrom().repeat, "WEEKLY"),
    };
    expect(checkTaskForm(set, now)).toMatchObject({
      ok: false,
      field: "repeat",
      problem: TASK_FORM_WORDS.noRepeatForMany,
    });
    const stored: TaskFormStored = {
      title: "Take out the recycling",
      description: null,
      assignee_id: "user-jordan",
      due_date: null,
      point_reward: null,
      recurrence_rule: null,
    };
    expect(
      taskFormEdit(
        stored,
        withTaskFormAudience(taskFormDraftOf(stored), exec),
        now,
      ),
    ).toMatchObject({ ok: false, field: "people" });
  });
});

describe("whom Everyone leaves out (#8816)", () => {
  const manager = { managesTasks: true, repeatEditable: true };
  const everyone = () => withTaskFormAudience(draft(), { kind: "chapter" });
  const grabs = (patch: Partial<TaskFormDraft> = {}) =>
    draft({
      assigneeIds: [],
      upForGrabs: true,
      due: "2026-12-18",
      ...patch,
    });

  it("is added to a copy each, and the body says who", () => {
    const added = withTaskFormLeftOut(everyone(), "role-alumni", true);
    expect(checkTaskForm(added, now)).toEqual({
      ok: true,
      value: {
        title: "Take out the recycling",
        audience: "everyone",
        audience_also_role_ids: ["role-alumni"],
      },
    });
    const both = withTaskFormLeftOut(added, NO_BASE_ROLE_ENTRY, true);
    expect(checkTaskForm(both, now)).toMatchObject({
      value: {
        audience_also_role_ids: ["role-alumni"],
        audience_also_no_base_role: true,
      },
    });
  });

  it("is put back, and adding twice adds once", () => {
    const added = withTaskFormLeftOut(everyone(), "role-alumni", true);
    expect(withTaskFormLeftOut(added, "role-alumni", true)).toEqual(added);
    expect(withTaskFormLeftOut(added, "role-alumni", false)).toEqual(
      everyone(),
    );
  });

  it("is added to a task up for grabs that nobody was picked for", () => {
    expect(taskFormChapter(grabs())).toEqual({ kind: "chapter" });
    const open = taskFormCreate(grabs(), now);
    expect(open.ok && open.value.body).toEqual({
      title: "Take out the recycling",
      due_date: "2026-12-18",
    });
    const added = withTaskFormLeftOut(
      withTaskFormLeftOut(grabs(), "role-alumni", true),
      NO_BASE_ROLE_ENTRY,
      true,
    );
    expect(taskFormCreate(added, now)).toMatchObject({
      ok: true,
      value: {
        route: "open-tasks",
        body: { also_role_ids: ["role-alumni"], also_no_base_role: true },
      },
    });
  });

  it("never picks Everyone by being added up for grabs", () => {
    const added = withTaskFormLeftOut(grabs(), "role-alumni", true);
    expect(withTaskFormLeftOut(added, "role-alumni", false)).toEqual(grabs());
    // Off again, the form asks who, rather than giving everyone a copy.
    expect(withTaskFormUpForGrabs(added, false)).toEqual({
      ...grabs(),
      upForGrabs: false,
    });
    // An Everyone someone picked is theirs, and stays through both.
    const picked = withTaskFormLeftOut(
      withTaskFormUpForGrabs(everyone(), true),
      "role-alumni",
      true,
    );
    expect(withTaskFormUpForGrabs(picked, false).audience).toEqual({
      kind: "chapter",
      alsoRoleIds: ["role-alumni"],
    });
  });

  it("can take Everyone off, but not anyone in the chapter up for grabs", () => {
    expect(taskFormSetRemovable(everyone())).toBe(true);
    expect(taskFormSetRemovable(withTaskFormUpForGrabs(everyone(), true))).toBe(
      false,
    );
    expect(taskFormSetRemovable(grabs())).toBe(false);
  });

  it("stays when Everyone is taken off, where one task can be for it", () => {
    const one = withTaskFormLeftOut(everyone(), "role-alumni", true);
    expect(withoutTaskFormAudience(one).audience).toEqual({
      kind: "role",
      id: "role-alumni",
    });
    const more = withTaskFormLeftOut(one, NO_BASE_ROLE_ENTRY, true);
    expect(withoutTaskFormAudience(more).audience).toBeNull();
    expect(
      withoutTaskFormAudience(
        withTaskFormLeftOut(everyone(), NO_BASE_ROLE_ENTRY, true),
      ).audience,
    ).toBeNull();
  });

  it("is only for the chapter: a person or a role picked has nobody to add", () => {
    const role = withTaskFormAudience(draft(), {
      kind: "role",
      id: "role-rush",
    });
    for (const other of [draft(), role, draft({ upForGrabs: true })]) {
      expect(taskFormChapter(other)).toBeNull();
      expect(withTaskFormLeftOut(other, "role-alumni", true)).toBe(other);
      expect(taskFormRows("new", other, manager).leftOut).toBe(false);
    }
    expect(taskFormRows("new", everyone(), manager).leftOut).toBe(true);
    expect(taskFormRows("new", grabs(), manager).leftOut).toBe(true);
    // A suggestion's accept can't carry whom it adds.
    expect(taskFormRows("suggestion", everyone(), manager).leftOut).toBe(false);
  });

  it("is dropped with Everyone when a person is picked instead", () => {
    const added = withTaskFormLeftOut(everyone(), "role-alumni", true);
    expect(checkTaskForm(withTaskFormPerson(added, "user-tess"), now)).toEqual({
      ok: true,
      value: { title: "Take out the recycling", assignee_id: "user-tess" },
    });
  });
});

describe("Everyone invited (#7533)", () => {
  const seeded = () =>
    taskFormDraftOfSeed({
      title: "Submit your housing form",
      description: null,
      assigneeIds: [],
      audience: "invited",
      due: null,
    });

  it("opens kept from a meeting_invited suggestion, with nobody picked", () => {
    expect(seeded()).toMatchObject({ audience: "invited", assigneeIds: [] });
    expect(
      taskFormDraftOfSeed({
        title: "Book the hall",
        description: null,
        assigneeIds: ["user-tess"],
        due: null,
      }).audience,
    ).toBeNull();
  });

  it("stands in for people: Give is ready and the body sends no who", () => {
    const kept = seeded();
    expect(taskFormReady(kept)).toBe(true);
    const checked = checkTaskForm(kept, now);
    expect(checked).toEqual({
      ok: true,
      value: { title: "Submit your housing form" },
    });
  });

  it("is a copy each, so it can't repeat yet", () => {
    const checked = checkTaskForm(
      {
        ...seeded(),
        due: "2026-12-13",
        repeat: pickRepeatPreset(taskFormDraftFrom().repeat, "WEEKLY"),
      },
      now,
    );
    expect(checked).toMatchObject({
      ok: false,
      field: "repeat",
      problem: TASK_FORM_WORDS.noRepeatForMany,
    });
  });

  it("is replaced by a pick, and its × asks for who again", () => {
    const picked = withTaskFormPerson(seeded(), "user-tess");
    expect(picked).toMatchObject({
      audience: null,
      assigneeIds: ["user-tess"],
    });
    expect(checkTaskForm(picked, now)).toMatchObject({
      ok: true,
      value: { assignee_id: "user-tess" },
    });
    const removed = withoutTaskFormAudience(seeded());
    expect(removed.audience).toBeNull();
    expect(checkTaskForm(removed, now)).toMatchObject({
      ok: false,
      field: "people",
      problem: TASK_FORM_WORDS.needsPeople,
    });
  });
});

describe("withTaskFormDue", () => {
  it("takes the time off with the day, and asks for a day before it repeats", () => {
    const repeating = draft({
      due: "2026-12-13",
      dueTime: "09:00",
      repeat: pickRepeatPreset(taskFormDraftFrom().repeat, "WEEKLY"),
    });
    const none = withTaskFormDue(repeating, null);
    expect(none).toMatchObject({ due: null, dueTime: null });
    expect(none.repeat.preset).toBe("WEEKLY");
    expect(checkTaskForm(none, now)).toMatchObject({
      field: "repeat",
      problem: TASK_FORM_WORDS.dueFirst,
    });
  });
});

describe("checkTaskForm", () => {
  it("gives one person their task, sending nothing it doesn't set", () => {
    const checked = checkTaskForm(draft(), now);
    expect(checked).toEqual({
      ok: true,
      value: { title: "Take out the recycling", assignee_id: "user-jordan" },
    });
  });

  it("keeps a passed day the form opened on, and refuses one picked (#6062)", () => {
    const opened = draft({ due: "2026-12-03" });
    expect(checkTaskForm(opened, now, opened)).toMatchObject({
      ok: true,
      value: { due_date: "2026-12-03" },
    });
    expect(
      checkTaskForm(draft({ due: "2026-12-02" }), now, opened),
    ).toMatchObject({ field: "due", problem: TASK_FORM_WORDS.duePassed });
  });

  it("gives several people a copy each, with the board's rows", () => {
    const checked = checkTaskForm(
      draft({
        assigneeIds: ["user-jordan", "user-tess"],
        due: "2026-12-13",
        dueTime: "18:00",
        proof: "photo",
        pointsInput: "5",
        description: " Bins by the back door ",
      }),
      now,
    );
    if (!checked.ok) throw new Error(checked.problem);
    expect(checked.value).toMatchObject({
      assignee_ids: ["user-jordan", "user-tess"],
      due_date: "2026-12-13",
      due_at: new Date(2026, 11, 13, 18, 0).toISOString(),
      proof_kind: "photo",
      point_reward: 5,
      description: "Bins by the back door",
    });
    expect(checked.value.assignee_id).toBeUndefined();
  });

  it("repeats one person's task, but not several people's", () => {
    const weekly = pickRepeatPreset(taskFormDraftFrom().repeat, "WEEKLY");
    const one = checkTaskForm(
      draft({ due: "2026-12-13", repeat: weekly }),
      now,
    );
    if (!one.ok) throw new Error(one.problem);
    expect(one.value.recurrence_rule).toEqual(expect.any(String));
    expect(
      checkTaskForm(
        draft({
          assigneeIds: ["user-jordan", "user-tess"],
          due: "2026-12-13",
          repeat: weekly,
        }),
        now,
      ),
    ).toMatchObject({
      field: "repeat",
      problem: TASK_FORM_WORDS.noRepeatForMany,
    });
  });

  it("says what is wrong, under its row", () => {
    expect(checkTaskForm(draft({ title: " " }), now)).toMatchObject({
      field: "title",
      problem: TASK_FORM_WORDS.needsTitle,
    });
    expect(
      checkTaskForm(
        draft({ title: "x".repeat(TASK_TITLE_MAX_LENGTH + 1) }),
        now,
      ),
    ).toMatchObject({ field: "title", problem: TASK_FORM_WORDS.titleTooLong });
    expect(checkTaskForm(draft({ assigneeIds: [] }), now)).toMatchObject({
      field: "people",
      problem: TASK_FORM_WORDS.needsPeople,
    });
    expect(checkTaskForm(draft({ due: "2026-12-03" }), now)).toMatchObject({
      field: "due",
      problem: TASK_FORM_WORDS.duePassed,
    });
    expect(
      checkTaskForm(draft({ due: "2026-12-04", dueTime: "09:00" }), now),
    ).toMatchObject({ field: "due", problem: TASK_FORM_WORDS.timePassed });
    expect(
      checkTaskForm(
        draft({
          repeat: pickRepeatPreset(taskFormDraftFrom().repeat, "WEEKLY"),
        }),
        now,
      ),
    ).toMatchObject({ field: "repeat", problem: TASK_FORM_WORDS.dueFirst });
    expect(checkTaskForm(draft({ pointsInput: "-1" }), now)).toMatchObject({
      field: "points",
      problem: TASK_FORM_WORDS.points,
    });
  });
});

describe("Edit", () => {
  const stored: TaskFormStored = {
    title: "Take out the recycling",
    description: null,
    assignee_id: "user-jordan",
    due_date: "2026-12-03",
    due_at: null,
    point_reward: null,
    proof_kind: "none",
    recurrence_rule: null,
  };

  it("reads a stored task back into the form", () => {
    expect(taskFormDraftOf(stored)).toMatchObject({
      title: "Take out the recycling",
      assigneeIds: ["user-jordan"],
      due: "2026-12-03",
      dueTime: null,
      proof: "none",
      pointsInput: "",
    });
  });

  it("an untouched form saves nothing, even past due", () => {
    expect(taskFormEdit(stored, taskFormDraftOf(stored), now)).toEqual({
      ok: true,
      value: { body: {}, movesDay: false },
    });
  });

  it("sends only what changed, the day with its time", () => {
    const edited = {
      ...taskFormDraftOf(stored),
      due: "2026-12-06",
      dueTime: "18:00",
      proof: "link" as const,
    };
    const result = taskFormEdit(stored, edited, now);
    if (!result.ok) throw new Error(result.problem);
    expect(result.value).toEqual({
      body: {
        due_date: "2026-12-06",
        due_at: new Date(2026, 11, 6, 18, 0).toISOString(),
        proof_kind: "link",
      },
      movesDay: true,
    });
  });

  it("clears the details and points it had", () => {
    const withBoth = { ...stored, description: "Old", point_reward: 5 };
    const result = taskFormEdit(
      withBoth,
      { ...taskFormDraftOf(withBoth), description: "", pointsInput: "" },
      now,
    );
    if (!result.ok) throw new Error(result.problem);
    expect(result.value.body).toEqual({
      description: null,
      point_reward: null,
    });
  });

  it("gives an edited task to one person only", () => {
    expect(
      taskFormEdit(
        stored,
        {
          ...taskFormDraftOf(stored),
          assigneeIds: ["user-jordan", "user-tess"],
        },
        now,
      ),
    ).toMatchObject({
      field: "people",
      problem: TASK_FORM_WORDS.editOnePerson,
    });
  });

  it("starts no series on a one-off task's edit", () => {
    const edited = {
      ...taskFormDraftOf(stored),
      due: "2026-12-06",
      repeat: pickRepeatPreset(taskFormDraftFrom().repeat, "WEEKLY"),
    };
    expect(taskFormEdit(stored, edited, now)).toMatchObject({
      field: "repeat",
      problem: TASK_FORM_WORDS.repeatOnlyNew,
    });
  });

  describe("a copy of a repeating task", () => {
    const copy: TaskFormStored = {
      ...stored,
      due_date: "2026-12-07",
      recurrence_rule: "FREQ=WEEKLY;BYDAY=MO;TZID=America/Chicago",
    };

    it("saves untouched with nothing, and sends a stopped repeat", () => {
      expect(taskFormEdit(copy, taskFormDraftOf(copy), now)).toEqual({
        ok: true,
        value: { body: {}, movesDay: false },
      });
      const stopped = {
        ...taskFormDraftOf(copy),
        repeat: pickRepeatPreset(taskFormDraftOf(copy).repeat, "NONE"),
      };
      const result = taskFormEdit(copy, stopped, now);
      if (!result.ok) throw new Error(result.problem);
      expect(result.value.body).toEqual({ recurrence_rule: null });
    });

    it("keeps its day: taking it off says why", () => {
      expect(
        taskFormEdit(copy, withTaskFormDue(taskFormDraftOf(copy), null), now),
      ).toMatchObject({ field: "due", problem: TASK_REPEAT_NEEDS_DUE_DATE });
    });
  });
});

describe("Steps, From, Fixed deadline and Up for grabs (#7897)", () => {
  it("sends steps, From and a fixed deadline with a new task", () => {
    const checked = checkTaskForm(
      draft({
        due: "2026-12-10",
        steps: [" Rinse the bins ", "", "Line them"],
        followedBy: "role:exec",
        fixedDeadline: true,
      }),
      now,
    );
    expect(checked.ok && checked.value).toMatchObject({
      subtasks: ["Rinse the bins", "Line them"],
      followed_by: "role:exec",
      fixed_deadline: true,
    });
  });

  it("sends no fixed deadline without a day", () => {
    const checked = checkTaskForm(draft({ fixedDeadline: true }), now);
    expect(checked.ok && checked.value.fixed_deadline).toBeUndefined();
  });

  it("refuses From on a repeating task", () => {
    const checked = checkTaskForm(
      draft({
        due: "2026-12-10",
        followedBy: "role:exec",
        repeat: pickRepeatPreset(draft().repeat, "WEEKLY"),
      }),
      now,
    );
    expect(checked).toMatchObject({
      ok: false,
      field: "repeat",
      problem: TASK_FORM_WORDS.fromNoRepeat,
    });
  });

  it("puts a task up for grabs, open to the people picked or the chapter", () => {
    expect(taskFormReady(draft({ assigneeIds: [], upForGrabs: true }))).toBe(
      true,
    );
    expect(taskFormCreate(draft({ upForGrabs: true }), now)).toMatchObject({
      ok: false,
      field: "due",
      problem: TASK_FORM_WORDS.grabsNeedsDue,
    });
    expect(
      taskFormCreate(
        draft({
          assigneeIds: [],
          upForGrabs: true,
          due: "2026-12-10",
          steps: ["Bring the keys"],
          followedBy: "role:exec",
          fixedDeadline: true,
        }),
        now,
      ),
    ).toEqual({
      ok: true,
      value: {
        route: "open-tasks",
        body: {
          title: "Take out the recycling",
          due_date: "2026-12-10",
          subtasks: ["Bring the keys"],
        },
      },
    });
    const picked = taskFormCreate(
      draft({ upForGrabs: true, due: "2026-12-10" }),
      now,
    );
    expect(
      picked.ok &&
        picked.value.route === "open-tasks" &&
        picked.value.body.user_ids,
    ).toEqual(["user-jordan"]);
  });

  it("leaves out a repeat set before Up for grabs, as its row is hidden", () => {
    const checked = taskFormCreate(
      draft({
        upForGrabs: true,
        due: "2026-12-10",
        repeat: pickRepeatPreset(draft().repeat, "WEEKLY"),
      }),
      now,
    );
    expect(checked.ok && checked.value.route).toBe("open-tasks");
    expect(checked.ok && "recurrence_rule" in checked.value.body).toBe(false);
  });

  it("edits From and Fixed deadline only when they change", () => {
    const stored: TaskFormStored = {
      title: "Take out the recycling",
      description: null,
      assignee_id: "user-jordan",
      due_date: "2026-12-10",
      due_at: null,
      point_reward: null,
      proof_kind: "none",
      recurrence_rule: null,
      followed_by: "role:exec",
      fixed_deadline: false,
    };
    const opened = taskFormDraftOf(stored);
    expect(taskFormEdit(stored, opened, now)).toMatchObject({
      ok: true,
      value: { body: {} },
    });
    const edited = taskFormEdit(
      stored,
      { ...opened, followedBy: null, fixedDeadline: true },
      now,
    );
    expect(edited.ok && edited.value.body).toEqual({
      followed_by: null,
      fixed_deadline: true,
    });
  });

  it("fills a draft kept by an older build", () => {
    const old = { ...draft() } as Partial<TaskFormDraft>;
    delete old.steps;
    delete old.upForGrabs;
    expect(withTaskFormDefaults(old as TaskFormDraft)).toMatchObject({
      steps: [],
      upForGrabs: false,
      followedBy: null,
      fixedDeadline: false,
    });
  });
});

describe("taskFormRows: one form, every job (#7976)", () => {
  const manager = { managesTasks: true, repeatEditable: true };
  it("shows a new task every row a manager may fill", () => {
    expect(taskFormRows("new", draft({ due: "2026-12-18" }), manager)).toEqual({
      people: true,
      peopleSets: true,
      leftOut: false,
      clearDue: true,
      grabs: false,
      dueTime: true,
      proof: true,
      details: true,
      repeat: true,
      points: true,
      steps: true,
      from: true,
      fixedDeadline: true,
      upForGrabs: true,
    });
  });

  it("keeps a suggestion's rows to what its accept carries", () => {
    const rows = taskFormRows(
      "suggestion",
      draft({ due: "2026-12-18" }),
      manager,
    );
    expect(rows).toMatchObject({
      from: false,
      fixedDeadline: false,
      steps: false,
    });
    expect(rows).toMatchObject({ repeat: true, points: true });
    // Its accept takes a role, tier or class (2026-12-17).
    expect(rows.peopleSets).toBe(true);
  });

  it("lets a task Ask suggests be from a group, or up for grabs", () => {
    const due = { due: "2026-12-18" };
    expect(taskFormRows("ask", draft(due), manager)).toMatchObject({
      peopleSets: true,
      from: true,
      upForGrabs: true,
      grabs: false,
      steps: false,
      fixedDeadline: false,
    });
    expect(
      taskFormRows("ask", draft({ ...due, upForGrabs: true }), manager),
    ).toMatchObject({ grabs: true, from: false, repeat: false });
  });

  it("keeps an action item's task to a name, people and a due day (#6062)", () => {
    expect(
      taskFormRows("action-item", draft({ due: "2026-12-18" }), manager),
    ).toEqual({
      people: true,
      peopleSets: false,
      leftOut: false,
      clearDue: true,
      grabs: false,
      dueTime: false,
      proof: false,
      details: false,
      repeat: false,
      points: false,
      steps: false,
      from: false,
      fixedDeadline: false,
      upForGrabs: false,
    });
  });

  it("drops Repeats, From and Fixed deadline for a task up for grabs", () => {
    const rows = taskFormRows(
      "new",
      draft({ due: "2026-12-18", upForGrabs: true }),
      manager,
    );
    expect(rows).toMatchObject({
      grabs: true,
      repeat: false,
      from: false,
      fixedDeadline: false,
    });
  });

  it("offers Up for grabs only on New task, and Points only to a manager", () => {
    expect(taskFormRows("chat", draft(), manager).upForGrabs).toBe(false);
    const member = { managesTasks: false, repeatEditable: true };
    expect(taskFormRows("new", draft(), member)).toMatchObject({
      points: false,
      upForGrabs: false,
    });
    // The rows follow what the form will send, not the permission read, so
    // a kept draft up for grabs never shows rows its create would drop.
    expect(taskFormRows("new", draft({ upForGrabs: true }), member).grabs).toBe(
      true,
    );
  });
});

describe("a posting's Edit (#7840)", () => {
  const manager = { managesTasks: true, repeatEditable: false };
  const posting: PostingFormStored = {
    title: "Stock the pantry",
    description: null,
    due_date: "2026-12-18",
    due_at: null,
    point_reward: 5,
    proof_kind: "none",
  };

  it("shows a posting its own fields and none of what a claim decides", () => {
    expect(
      taskFormRows("posting", postingFormDraftOf(posting), manager),
    ).toEqual({
      people: false,
      peopleSets: false,
      leftOut: false,
      clearDue: false,
      grabs: false,
      dueTime: true,
      proof: true,
      details: true,
      repeat: false,
      points: true,
      steps: false,
      from: false,
      fixedDeadline: false,
      upForGrabs: false,
    });
  });

  it("saves nothing when nothing changed", () => {
    expect(postingFormSave(posting, postingFormDraftOf(posting), now)).toEqual({
      kind: "unchanged",
    });
  });

  it("sends only what changed", () => {
    const edited = {
      ...postingFormDraftOf(posting),
      title: "Stock the pantry shelves",
      pointsInput: "10",
      proof: "photo" as const,
      description: "Top shelf first",
    };
    expect(postingFormSave(posting, edited, now)).toEqual({
      kind: "save",
      body: {
        title: "Stock the pantry shelves",
        description: "Top shelf first",
        point_reward: 10,
        proof_kind: "photo",
      },
    });
  });

  it("sends a new due day with its time, and takes points off as none", () => {
    const edited = {
      ...postingFormDraftOf(posting),
      due: "2026-12-20",
      pointsInput: "",
    };
    expect(postingFormSave(posting, edited, now)).toEqual({
      kind: "save",
      body: { due_date: "2026-12-20", due_at: null, point_reward: null },
    });
  });

  it("refuses to take its due day away", () => {
    const edited = { ...postingFormDraftOf(posting), due: null };
    expect(postingFormSave(posting, edited, now)).toEqual({
      kind: "refused",
      field: "due",
      problem: TASK_FORM_WORDS.grabsNeedsDue,
    });
  });

  it("refuses a blank name as a task's Edit does", () => {
    const edited = { ...postingFormDraftOf(posting), title: "  " };
    expect(postingFormSave(posting, edited, now)).toMatchObject({
      kind: "refused",
      field: "title",
    });
  });
});

describe("whose the form's card says it is", () => {
  const whose = (over: Partial<ReturnType<typeof taskFormDraftFrom>>) =>
    taskFormWhose({ ...taskFormDraftFrom(), ...over }, "me");

  it("is a box for nobody yet or the viewer, dashed for whoever claims it", () => {
    expect(whose({})).toEqual({ kind: "box", box: "open" });
    expect(whose({ assigneeIds: ["me"] })).toEqual({
      kind: "box",
      box: "open",
    });
    expect(whose({ assigneeIds: ["sam"], upForGrabs: true })).toEqual({
      kind: "box",
      box: "free",
    });
  });

  it("is one other person's face, and the people symbol for more", () => {
    expect(whose({ assigneeIds: ["sam"] })).toEqual({
      kind: "face",
      userId: "sam",
    });
    expect(whose({ assigneeIds: ["me", "sam"] })).toEqual({ kind: "people" });
    expect(whose({ audience: "invited" })).toEqual({ kind: "people" });
  });
});
