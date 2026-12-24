import { describe, expect, it } from "vitest";
import {
  PLUS_MENU_COMMANDS,
  PLUS_MENU_CREATE_ROWS,
  PLUS_MENU_PERMISSIONS,
  PLUS_MENU_ROWS,
  plusCreateContext,
  plusCreateForms,
  plusCreateHold,
  plusCreateRows,
  plusMenuForms,
  plusMenuModel,
  type PlusMenuContext,
} from "./plus-menu";

function ctx(overrides: Partial<PlusMenuContext> = {}): PlusMenuContext {
  return {
    forms: [
      { command: "poll", roleAllows: true },
      { command: "event", roleAllows: true },
    ],
    moduleStatus: "ready",
    isModuleEnabled: () => true,
    replying: false,
    attachmentNoun: "file",
    attachmentsStaged: 0,
    attachmentLimit: 10,
    offline: false,
    roleRetryHint: "Reload to try again.",
    ...overrides,
  };
}

describe("plusMenuModel (#3865)", () => {
  it("offers every form the role and modules allow, in the menu's order", () => {
    const model = plusMenuModel(ctx());
    expect(model.rows.map((row) => row.command)).toEqual(["poll", "event"]);
    expect(model.rows.every((row) => row.disabledReason === null)).toBe(true);
    expect(model.footer).toEqual([]);
  });

  it("leaves out what the role can't do and names it once, never a permission", () => {
    const model = plusMenuModel(
      ctx({
        forms: [
          { command: "poll", roleAllows: false },
          { command: "event", roleAllows: false },
        ],
      }),
    );
    expect(model.rows).toEqual([]);
    expect(model.footer).toEqual(["Your role can't create polls or events."]);
  });

  it("hides a row without blaming the role while permissions load", () => {
    const model = plusMenuModel(
      ctx({ forms: [{ command: "event", roleAllows: "loading" }] }),
    );
    expect(model.rows).toEqual([]);
    expect(model.footer).toEqual([]);
  });

  it("says when the chapter turned a module off", () => {
    const model = plusMenuModel(
      ctx({ isModuleEnabled: (key) => key !== "polls" }),
    );
    expect(model.rows.map((row) => row.command)).toEqual(["event"]);
    expect(model.footer).toEqual([
      "Polls are turned off in this chapter's Settings.",
    ]);
  });

  it("greys a queueless form offline but keeps Poll, which queues", () => {
    const model = plusMenuModel(ctx({ offline: true }));
    expect(model.rows).toEqual([
      { command: "poll", label: "Poll", disabledReason: null },
      { command: "event", label: "Event", disabledReason: "Reconnect first" },
    ]);
  });

  it("gives the typed command's refusals as reasons beside the row", () => {
    expect(
      plusMenuModel(ctx({ attachmentsStaged: 1 })).rows[0]!.disabledReason,
    ).toBe("Send the file first");
    expect(plusMenuModel(ctx({ replying: true })).rows[0]!.disabledReason).toBe(
      "Not while replying",
    );
  });

  it("greys rather than guesses while the module read is pending", () => {
    expect(
      plusMenuModel(ctx({ moduleStatus: "loading" })).rows[0]!.disabledReason,
    ).toBe("Still loading");
  });

  it("says the role couldn't be checked when the permissions read failed", () => {
    const model = plusMenuModel(
      ctx({
        forms: [
          { command: "poll", roleAllows: "unknown" },
          { command: "event", roleAllows: true },
        ],
      }),
    );
    expect(model.rows.map((row) => row.command)).toEqual(["event"]);
    expect(model.footer).toEqual([
      "Couldn't check whether your role can create polls. Reload to try again.",
    ]);
  });

  it("greys every row, Poll too, while the module read is offline or failed", () => {
    expect(
      plusMenuModel(ctx({ moduleStatus: "offline" })).rows.map(
        (row) => row.disabledReason,
      ),
    ).toEqual(["Reconnect first", "Reconnect first"]);
    expect(
      plusMenuModel(ctx({ moduleStatus: "error" })).rows[0]!.disabledReason,
    ).toBe("Couldn't check Settings");
  });

  it("names the staged file before the staged reply, as the typed refusals do", () => {
    expect(
      plusMenuModel(ctx({ attachmentsStaged: 1, replying: true })).rows[0]!
        .disabledReason,
    ).toBe("Send the file first");
  });

  it("joins several switched-off modules in one line", () => {
    expect(plusMenuModel(ctx({ isModuleEnabled: () => false })).footer).toEqual(
      ["Polls and Events are turned off in this chapter's Settings."],
    );
  });

  it("greys Attach a file at the file limit", () => {
    expect(
      plusMenuModel(ctx({ attachmentsStaged: 10 })).attachDisabledReason,
    ).toBe("Up to 10 files");
  });

  it("names the phone's photos, and its own retry hint", () => {
    const phone = ctx({
      attachmentNoun: "photo",
      attachmentLimit: 4,
      roleRetryHint: "Close this and try again.",
    });
    expect(
      plusMenuModel({ ...phone, attachmentsStaged: 1 }).rows[0]!.disabledReason,
    ).toBe("Send the photo first");
    expect(
      plusMenuModel({ ...phone, attachmentsStaged: 4 }).attachDisabledReason,
    ).toBe("Up to 4 photos");
    expect(
      plusMenuModel({
        ...phone,
        forms: [{ command: "task", roleAllows: "unknown" }],
      }).footer,
    ).toEqual([
      "Couldn't check whether your role can create tasks. Close this and try again.",
    ]);
  });

  it("orders every row as the menu does, whatever order the host lists them in", () => {
    const model = plusMenuModel(
      ctx({
        forms: plusMenuForms(
          ["points", "hours", "task", "event", "poll"],
          ["*"],
          false,
        ),
      }),
    );
    expect(model.rows.map((row) => row.label)).toEqual([
      "Poll",
      "Event",
      "Task",
    ]);
  });
});

describe("the trimmed menu (#5772)", () => {
  it("offers Poll, Event, Find a time (#6335) and Task only; hours and points stay typed-only forms", () => {
    expect(PLUS_MENU_ROWS).toEqual(["poll", "event", "find_time", "task"]);
    expect(PLUS_MENU_COMMANDS).toEqual(
      expect.arrayContaining(["hours", "points"]),
    );
    const model = plusMenuModel(
      ctx({ forms: plusMenuForms(PLUS_MENU_COMMANDS, ["*"], false) }),
    );
    expect(model.rows.map((row) => row.command)).toEqual([
      "poll",
      "event",
      "find_time",
      "task",
    ]);
  });

  it("lets a member without tasks:manage open Task to link one they can see", () => {
    const [task] = plusMenuForms(["task"], ["members:view"], false);
    expect(task).toEqual({ command: "task", roleAllows: true });
  });
});

describe("Find a time (#6335)", () => {
  it("is offered to the roles that make events, and goes with Events", () => {
    const forms = plusMenuForms(
      PLUS_MENU_ROWS,
      ["polls:create", "members:view"],
      false,
    );
    const base = {
      forms,
      moduleStatus: "ready" as const,
      isModuleEnabled: () => true,
      replying: false,
      attachmentNoun: "file" as const,
      attachmentsStaged: 0,
      attachmentLimit: 10,
      offline: false,
      roleRetryHint: "Reload to try again.",
    };
    expect(plusMenuModel(base).footer).toEqual([
      "Your role can't create events or Find a time polls.",
    ]);
    const officer = plusMenuForms(
      PLUS_MENU_ROWS,
      ["polls:create", ...PLUS_MENU_PERMISSIONS.event],
      false,
    );
    const eventsOff = plusMenuModel({
      ...base,
      forms: officer,
      isModuleEnabled: (key) => key !== "events",
    });
    expect(eventsOff.rows.map((row) => row.command)).not.toContain("find_time");
    expect(eventsOff.footer).toEqual([
      "Events are turned off in this chapter's Settings.",
    ]);
    // It queues through the outbox like a poll, so offline doesn't grey it.
    const offline = plusMenuModel({ ...base, forms: officer, offline: true });
    expect(
      offline.rows.find((row) => row.command === "find_time")?.disabledReason,
    ).toBeNull();
  });
});

describe("plusMenuForms", () => {
  it("checks each form against its route's grants", () => {
    const forms = plusMenuForms(
      PLUS_MENU_COMMANDS,
      ["polls:create", "service:log", "tasks:manage"],
      false,
    );
    expect(forms).toEqual([
      { command: "poll", roleAllows: true },
      { command: "event", roleAllows: false },
      { command: "find_time", roleAllows: false },
      // Linking a task reads it, under the controller's `members:view`.
      { command: "task", roleAllows: false },
      { command: "hours", roleAllows: true },
      { command: "points", roleAllows: false },
    ]);
  });

  it("is loading until the permissions are read, and unknown if that failed", () => {
    expect(plusMenuForms(["poll"], undefined, false)).toEqual([
      { command: "poll", roleAllows: "loading" },
    ]);
    expect(plusMenuForms(["poll"], undefined, true)).toEqual([
      { command: "poll", roleAllows: "unknown" },
    ]);
  });

  it("allows a form once its grants are read and held", () => {
    const forms = plusMenuForms(["poll"], ["polls:create"], false);
    expect(forms[0]!.roleAllows).toBe(true);
  });
});

describe("the new look's plus (R6Composer, #6450 step 3c)", () => {
  it("offers Poll, Event and Task and nothing else: no Find a time", () => {
    const model = plusMenuModel(
      ctx({
        rows: PLUS_MENU_CREATE_ROWS,
        forms: plusCreateForms(
          ["polls:create", "events:create", "tasks:manage", "members:view"],
          false,
        ),
      }),
    );
    expect(model.rows.map((row) => row.command)).toEqual([
      "poll",
      "event",
      "task",
    ]);
  });

  it("offers a chat only chapter Poll alone (#8877)", () => {
    expect(
      plusCreateForms(["*"], false, true).map((form) => form.command),
    ).toEqual(["poll"]);
  });

  it("offers Task to a role that can make a task, not to one that can only read them", () => {
    const reader = plusCreateForms(["members:view"], false);
    expect(reader.find((form) => form.command === "task")!.roleAllows).toBe(
      false,
    );
    const maker = plusCreateForms(["tasks:manage", "members:view"], false);
    expect(maker.find((form) => form.command === "task")!.roleAllows).toBe(
      true,
    );
  });

  it("waits for the role read without blaming the role, and says when it failed", () => {
    expect(plusCreateForms(undefined, false).map((f) => f.roleAllows)).toEqual([
      "loading",
      "loading",
      "loading",
    ]);
    expect(plusCreateForms(undefined, true).map((f) => f.roleAllows)).toEqual([
      "unknown",
      "unknown",
      "unknown",
    ]);
  });
});

describe("what both apps' plus reads (#8917)", () => {
  const isEnabled = (key: string) => key === "polls";
  const read = (
    role: Parameters<typeof plusCreateContext>[0]["role"],
    chatOnly = false,
  ) =>
    plusCreateContext({
      role,
      modules: { status: "offline", isEnabled },
      offline: true,
      chatOnly,
      roleRetryHint: "Reload to try again.",
    });

  it("hands on the app's modules, connection and hint with the board's rows", () => {
    expect(
      read({ data: { permissions: ["polls:create"] }, isError: false }),
    ).toEqual({
      rows: PLUS_MENU_CREATE_ROWS,
      forms: plusCreateForms(["polls:create"], false),
      moduleStatus: "offline",
      isModuleEnabled: isEnabled,
      offline: true,
      roleRetryHint: "Reload to try again.",
    });
  });

  it("keeps the poll alone in a chapter that is chat only", () => {
    const role = { data: { permissions: ["polls:create"] }, isError: false };
    expect(read(role, true).forms.map((form) => form.command)).toEqual([
      "poll",
    ]);
  });

  it("tells a role still being read from one that couldn't be", () => {
    expect(read({ isError: false }).forms).toEqual(
      plusCreateForms(undefined, false),
    );
    expect(read({ isError: true }).forms).toEqual(
      plusCreateForms(undefined, true),
    );
  });
});

describe("the new plus's form rows, shared by both apps (#7037)", () => {
  const context = {
    rows: ["poll" as const],
    forms: [{ command: "poll" as const, roleAllows: true as const }],
    moduleStatus: "ready" as const,
    isModuleEnabled: () => true,
    offline: false,
    roleRetryHint: "Close this and try again.",
  };

  it("lists each row with why it is greyed: a reply, then a photo waiting", () => {
    expect(
      plusCreateRows(context, { replying: false, photosStaged: 0 }),
    ).toEqual([{ kind: "poll", label: "Poll", why: null }]);
    expect(
      plusCreateRows(context, { replying: true, photosStaged: 0 })[0]!.why,
    ).toBe("Not while replying");
    expect(
      plusCreateRows(context, { replying: false, photosStaged: 2 })[0]!.why,
    ).toBe("Send the photo first");
    // One card per message: a card in the box greys every form (#8187).
    expect(
      plusCreateRows(context, {
        replying: false,
        photosStaged: 0,
        cardWaiting: "poll",
      })[0]!.why,
    ).toBe("Send the poll first");
  });

  it("holds a form reached without its row by the same rules", () => {
    expect(plusCreateHold(context, "poll")).toEqual({
      loading: false,
      refused: null,
    });
    expect(
      plusCreateHold(
        { ...context, forms: [{ command: "poll", roleAllows: "loading" }] },
        "poll",
      ),
    ).toEqual({ loading: true, refused: null });
    expect(
      plusCreateHold(
        { ...context, forms: [{ command: "poll", roleAllows: false }] },
        "poll",
      ).refused,
    ).toBe("Locked for your role");
    expect(
      plusCreateHold({ ...context, moduleStatus: "loading" }, "poll").refused,
    ).toBe("Still loading");
  });
});
