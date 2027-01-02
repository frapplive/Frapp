import { describe, expect, it } from "vitest";
import {
  PLUS_MENU_COMMANDS,
  PLUS_MENU_ROWS,
  plusCreateContext,
  plusCreateForms,
  plusCreateHold,
  plusCreatePills,
  plusCreateRows,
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
    // The phone's chat, whose box takes videos too: neither is named.
    const media = { ...phone, attachmentNoun: "photo or video" as const };
    expect(
      plusMenuModel({ ...media, attachmentsStaged: 4 }).attachDisabledReason,
    ).toBe("Up to 4");
    expect(
      plusMenuModel({ ...media, attachmentsStaged: 1 }).rows[0]!.disabledReason,
    ).toBe("Send it first");
    expect(
      plusMenuModel({
        ...phone,
        forms: [{ command: "task", roleAllows: "unknown" }],
      }).footer,
    ).toEqual([
      "Couldn't check whether your role can create tasks. Close this and try again.",
    ]);
  });
});

describe("the trimmed menu (#5772, #9181)", () => {
  it("offers Poll, Event, Find a time and Task only; hours and points stay typed-only forms", () => {
    expect(PLUS_MENU_ROWS).toEqual(["poll", "event", "find_time", "task"]);
    expect(PLUS_MENU_COMMANDS).toEqual(
      expect.arrayContaining(["hours", "points"]),
    );
  });
});

describe("the new look's plus (R6Composer, #6450 step 3c)", () => {
  const offered = (permissions: string[]) =>
    plusMenuModel(ctx({ forms: plusCreateForms(permissions, false) })).rows.map(
      (row) => row.label,
    );

  it("offers Find a time under Event, to whoever can make one (#9181)", () => {
    expect(
      offered([
        "polls:create",
        "events:create",
        "tasks:manage",
        "members:view",
      ]),
    ).toEqual(["Poll", "Event", "Find a time", "Task"]);
    expect(offered(["polls:create", "members:view"])).toEqual(["Poll"]);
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
      "loading",
    ]);
    expect(plusCreateForms(undefined, true).map((f) => f.roleAllows)).toEqual([
      "unknown",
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

  it("hands on the app's modules, connection and hint", () => {
    expect(
      read({ data: { permissions: ["polls:create"] }, isError: false }),
    ).toEqual({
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

  it("draws them as the phone's pills, gone while a reply or a photo waits (#9544)", () => {
    const four = {
      ...context,
      rows: undefined,
      forms: plusCreateForms(
        ["polls:create", "events:create", "members:view"],
        false,
      ),
    };
    const at = (over: Partial<Parameters<typeof plusCreatePills>[1]> = {}) =>
      plusCreatePills(four, { replying: false, photosStaged: 0, ...over });
    // What the role may make, in the menu's order; Task needs more.
    expect(at().map((pill) => pill.label)).toEqual([
      "Poll",
      "Event",
      "Find a time",
    ]);
    expect(at().every((pill) => pill.why === null)).toBe(true);
    expect(at({ replying: true })).toEqual([]);
    expect(at({ photosStaged: 1 })).toEqual([]);
    // Offline, what has no outbox keeps its place, greyed.
    expect(
      plusCreatePills(
        { ...four, offline: true },
        { replying: false, photosStaged: 0 },
      ).map((pill) => [pill.kind, pill.why]),
    ).toEqual([
      ["poll", null],
      ["event", "Reconnect first"],
      ["find_time", null],
    ]);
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
