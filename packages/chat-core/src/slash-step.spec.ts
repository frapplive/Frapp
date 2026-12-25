import { describe, expect, it } from "vitest";
import { SLASH_WORDS } from "@repo/validation";
import { matchMember } from "./match-member";
import {
  slashBareStep,
  slashElsewhereLine,
  slashListQuery,
  slashListRows,
  slashRunOutcome,
  slashStep,
  type SlashGate,
} from "./slash-step";
import { getSlashCommand } from "./integrations";

const ROSTER = [
  { user_id: "u-1", display_name: "Sam Rivera" },
  { user_id: "u-2", display_name: "Alex Park" },
];
const GATE: SlashGate = {
  offline: false,
  moduleStatus: "ready",
  isModuleEnabled: () => true,
  canAnnounce: true,
  permissions: undefined,
};
const NOW = new Date("2026-12-14T12:00:00");

function step(
  text: string,
  over: Partial<Parameters<typeof slashStep>[0]> = {},
) {
  return slashStep({
    text,
    gate: GATE,
    composer: { files: 0, replying: false },
    formWhy: () => null,
    resolveMember: (token) => matchMember(ROSTER, token),
    now: NOW,
    ...over,
  });
}

describe("the / list (#7873)", () => {
  it("opens only while the command word is typed", () => {
    expect(slashListQuery("/")).toBe("");
    expect(slashListQuery("/Po")).toBe("po");
    expect(slashListQuery("/poll Lunch?")).toBeNull();
    expect(slashListQuery("hi /poll")).toBeNull();
  });

  it("lists what the new chat runs, without dues, recruitment or the smaller titles", () => {
    const names = slashListRows("", GATE).map((command) => command.name);
    expect(names).toEqual([
      "event",
      "task",
      "poll",
      "points",
      "hours",
      "title",
      "announce",
    ]);
    // Matched on the name and what it does, as today's palette is.
    expect(slashListRows("hou", GATE).map((c) => c.name)).toEqual(["hours"]);
  });

  it("leaves out a module that is off, and /announce for a member who can't post there", () => {
    const names = slashListRows("", {
      ...GATE,
      isModuleEnabled: (key) => key !== "hours",
      canAnnounce: false,
    }).map((command) => command.name);
    expect(names).not.toContain("hours");
    expect(names).not.toContain("announce");
  });
});

describe("a typed command", () => {
  it("runs when its details read", () => {
    const ran = step('/poll "Lunch?" Pizza Tacos');
    expect(ran).toMatchObject({ kind: "run", args: '"Lunch?" Pizza Tacos' });
    expect(step("/points grant @sam 5 for setup")).toMatchObject({
      kind: "run",
    });
  });

  it("opens its form, filled with what was typed, when the details don't read", () => {
    expect(step("/poll")).toEqual({ kind: "form", form: "poll", seed: null });
    const event = step("/event Chapter Dinner");
    expect(event).toMatchObject({ kind: "form", form: "event" });
    expect(event.kind === "form" && event.seed).toMatchObject({
      name: "Chapter Dinner",
    });
    const task = step("/task Clean the kitchen @sam");
    expect(task.kind === "form" && task.seed).toMatchObject({
      title: "Clean the kitchen",
      assigneeIds: ["u-1"],
    });
  });

  it("reads a member's whole name, as the @ list writes it (#8942)", () => {
    expect(step('/task "Clean the kitchen" @Sam Rivera friday')).toMatchObject({
      kind: "run",
    });
    const task = step("/task Clean the kitchen @Sam Rivera friday");
    expect(task.kind === "form" && task.seed).toMatchObject({
      title: "Clean the kitchen",
      assigneeIds: ["u-1"],
      due: "2026-12-18",
    });
  });

  it("is held with the form's own reason when the plus greys it, or when the plus doesn't offer it", () => {
    expect(
      step("/task", { formWhy: () => "Your role can't create tasks" }),
    ).toEqual({
      kind: "held",
      line: "Your role can't create tasks",
    });
    expect(step("/event", { formWhy: () => undefined })).toEqual({
      kind: "held",
      line: SLASH_WORDS.cantMake("event"),
    });
  });

  it("says how to write a bare /hours or /points, which have no form here", () => {
    expect(step("/hours")).toEqual({
      kind: "held",
      line: SLASH_WORDS.writeAs("hours", "log <duration> <description>"),
    });
  });

  it("refuses in today's order: offline, modules, announcing, files, then a reply", () => {
    expect(
      step("/points grant @sam 5", { gate: { ...GATE, offline: true } }),
    ).toEqual({
      kind: "held",
      line: SLASH_WORDS.needsConnection("points"),
    });
    // A poll queues like a message, so it runs offline.
    expect(
      step('/poll "Lunch?" A B', { gate: { ...GATE, offline: true } }).kind,
    ).toBe("run");
    expect(
      step("/poll", { gate: { ...GATE, moduleStatus: "loading" } }),
    ).toEqual({
      kind: "held",
      line: SLASH_WORDS.checking("poll"),
    });
    expect(
      step("/poll", { gate: { ...GATE, isModuleEnabled: () => false } }),
    ).toEqual({ kind: "held", line: SLASH_WORDS.off("poll") });
    expect(
      step("/announce Hi", { gate: { ...GATE, canAnnounce: false } }),
    ).toEqual({
      kind: "held",
      line: SLASH_WORDS.cantAnnounce,
    });
    expect(
      step("/announce Hi", { composer: { files: 1, replying: true } }),
    ).toEqual({
      kind: "held",
      line: SLASH_WORDS.noFiles("announce"),
    });
    expect(
      step("/announce Hi", { composer: { files: 0, replying: true } }),
    ).toEqual({
      kind: "held",
      line: SLASH_WORDS.noReply("announce"),
    });
  });

  it("holds recruitment's, and treats a title, dues and plain words as words", () => {
    expect(step("/rush add @sam")).toEqual({
      kind: "held",
      line: SLASH_WORDS.notHere("rush"),
    });
    expect(step("/title Rush week")).toEqual({ kind: "words" });
    expect(step("/dues remind overdue")).toEqual({ kind: "words" });
    expect(step("lunch at noon")).toEqual({ kind: "words" });
  });

  it("drops a lone slash and holds a title with nothing to title", () => {
    expect(slashBareStep("/")).toEqual({ kind: "drop" });
    expect(slashBareStep("/title")).toEqual({
      kind: "held",
      line: SLASH_WORDS.writeAs("title", "<text>"),
    });
    expect(slashBareStep("/title Agenda")).toBeNull();
    expect(slashBareStep("/poll")).toBeNull();
  });

  it("is held where none runs, with why", () => {
    expect(slashElsewhereLine("/task")).toBe(SLASH_WORDS.cantRunHere("task"));
    expect(slashElsewhereLine("/title Agenda")).toBeNull();
  });
});

describe("a run's answer", () => {
  const poll = getSlashCommand("poll")!;
  it("is a failure to show, or a line that stays for an outcome nobody could piece together", () => {
    expect(
      slashRunOutcome({ ok: false, error: "No such member" }, poll),
    ).toEqual({
      failure: "No such member",
    });
    expect(slashRunOutcome({ ok: false }, poll)).toEqual({
      failure: SLASH_WORDS.didntRun("poll"),
    });
    // Several matches carry what to pick from; an empty list is a refusal.
    const choices = {
      title: 'Several prospects match "Jake Smith"',
      options: [{ label: "Jake Smith", detail: "Met", args: "vote c-1" }],
    };
    expect(
      slashRunOutcome({ ok: false, error: "Pick one.", choices }, poll),
    ).toEqual({ failure: "Pick one.", choices });
    expect(
      slashRunOutcome(
        { ok: false, error: "Pick one.", choices: { ...choices, options: [] } },
        poll,
      ),
    ).toEqual({ failure: "Pick one." });
    expect(slashRunOutcome({ ok: true, unconfirmed: true }, poll)).toEqual({
      failure: null,
      lasting: SLASH_WORDS.unconfirmed("poll"),
    });
    // Its row says so beside its own Retry, which a toast would cover (#8592).
    expect(
      slashRunOutcome({ ok: true, unconfirmed: true, onRow: true }, poll),
    ).toEqual({ failure: null, lasting: null });
    // Nobody sees that row from another conversation.
    expect(
      slashRunOutcome({ ok: true, unconfirmed: true, onRow: true }, poll, false),
    ).toEqual({ failure: null, lasting: SLASH_WORDS.unconfirmed("poll") });
    expect(
      slashRunOutcome({ ok: true, warning: "Card didn't post" }, poll),
    ).toEqual({
      failure: null,
      lasting: "Card didn't post",
    });
    expect(slashRunOutcome({ ok: true }, poll)).toEqual({
      failure: null,
      lasting: null,
    });
  });
});
