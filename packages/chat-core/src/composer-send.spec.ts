import { describe, expect, it } from "vitest";
import {
  ASK_COPY,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  SLASH_WORDS,
  tooLongRefusal,
} from "@repo/validation";
import {
  type ComposerCommands,
  type ComposerSendInput,
  composerSendStep,
  composerWords,
  heldReason,
} from "./composer-send";
import type { ComposerTarget } from "./composer-target";

const REPLY: ComposerTarget = {
  kind: "reply",
  messageId: "m1",
  name: "Alice",
  text: "Rides?",
};
const EDIT: ComposerTarget = { kind: "edit", messageId: "m2", text: "Old" };
const FORWARD: ComposerTarget = {
  kind: "forward",
  messageId: "m3",
  name: "Alice",
  text: "Rides?",
};
const ANSWER: ComposerTarget = {
  kind: "ask",
  turnId: "t1",
  question: "When?",
  text: "Friday",
};
const CARD = { kind: "card", card: {} } as unknown as ComposerTarget;

const ASKS = {
  access: "yes",
  asks: true,
  busy: false,
  where: "reply",
} as const;
const TOO_LONG = "x".repeat(CHAT_MESSAGE_CONTENT_MAX_LENGTH + 1);
const LONG_LINE = tooLongRefusal(
  "your message",
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
);

/** A channel's own box on web, whose commands this member may run. */
const CHANNEL: ComposerCommands = {
  slash: {
    gate: {
      offline: false,
      moduleStatus: "ready",
      isModuleEnabled: () => true,
      canAnnounce: true,
      permissions: ["*"],
    },
    resolveMember: () => null as never,
  },
  formWhy: () => null,
};
/** A box that knows commands and runs none: a thread's reply on web. */
const ELSEWHERE: ComposerCommands = { slash: null, formWhy: () => null };

const step = (over: Partial<ComposerSendInput>) =>
  composerSendStep({
    text: "Hi",
    target: null,
    editOpened: null,
    bodyFor: (words) => words.replace("+Ride list", "<task:1>"),
    files: 0,
    names: [],
    ask: null,
    ...over,
  });

describe("composerSendStep (#8837)", () => {
  it("sends a message or a reply, trimmed, with each + label as its token", () => {
    const sent = {
      kind: "send",
      words: "See +Ride list",
      body: "See <task:1>",
    };
    expect(step({ text: " See +Ride list " })).toEqual(sent);
    expect(step({ text: " See +Ride list ", target: REPLY })).toEqual(sent);
  });

  it("saves an edit, and closes one that changes nothing", () => {
    const edit = { target: EDIT, editOpened: "Old" };
    expect(step({ ...edit, text: "New +Ride list " })).toEqual({
      kind: "save",
      messageId: "m2",
      words: "New +Ride list",
      body: "New <task:1>",
    });
    expect(step({ ...edit, text: " Old " })).toEqual({ kind: "close" });
    // Its words aren't read yet.
    expect(step({ target: EDIT })).toEqual({ kind: "nothing" });
  });

  it("holds an edit past the limit only where the app says it here", () => {
    const edit = { target: EDIT, editOpened: "Old", text: TOO_LONG };
    expect(step(edit).kind).toBe("save");
    expect(step({ ...edit, holdsLongEdit: true })).toEqual({
      kind: "hold",
      line: LONG_LINE,
    });
  });

  it("never reads an edit as a question or a command", () => {
    const edit = { target: EDIT, editOpened: "Old", ask: ASKS };
    expect(step({ ...edit, text: "@Frapp when?" }).kind).toBe("save");
    expect(
      step({ ...edit, text: "/poll Lunch?", commands: CHANNEL }).kind,
    ).toBe("save");
  });

  it.each([
    ["an answer", ANSWER, { kind: "post" }],
    ["a card", CARD, { kind: "card" }],
    ["a forward", FORWARD, { kind: "forward", messageId: "m3" }],
  ])("sends the note with %s, or none", (_name, target, sent) => {
    expect(step({ target, text: " +Ride list " })).toEqual({
      ...sent,
      words: "+Ride list",
      body: "<task:1>",
    });
    expect(step({ target, text: "" })).toEqual({
      ...sent,
      words: "",
      body: "",
    });
    expect(step({ target, text: TOO_LONG })).toEqual({
      kind: "hold",
      line: LONG_LINE,
    });
    // Everyone sees a note, so a question in it is held.
    expect(step({ target, text: "@Frapp when?", ask: ASKS })).toEqual({
      kind: "hold",
      line: ASK_COPY.not_in_note,
    });
  });

  it("asks Frapp where it can, and never posts the question", () => {
    const text = "@Frapp when is dues day?";
    expect(step({ text, ask: ASKS })).toEqual({
      kind: "ask",
      question: "when is dues day?",
    });
    expect(step({ text, ask: { ...ASKS, busy: true } })).toEqual({
      kind: "hold",
      line: ASK_COPY.still_answering,
    });
    expect(step({ text, ask: ASKS, files: 1 })).toEqual({
      kind: "hold",
      line: ASK_COPY.no_attachments,
    });
    expect(step({ text, ask: { ...ASKS, access: "unknown" } })).toEqual({
      kind: "hold",
      line: ASK_COPY.ask_unknown,
    });
    // Without Ask it is ordinary words.
    expect(step({ text, ask: { ...ASKS, access: "no" } }).kind).toBe("send");
    expect(step({ text }).kind).toBe("send");
  });

  it("says where to ask from a box that can't", () => {
    const text = "@Frapp when is dues day?";
    for (const commands of [null, ELSEWHERE]) {
      expect(step({ text, commands, ask: { ...ASKS, asks: false } })).toEqual({
        kind: "hold",
        line: ASK_COPY.not_in_reply,
      });
      expect(
        step({ text, commands, ask: { ...ASKS, asks: false, where: "new" } }),
      ).toEqual({ kind: "hold", line: ASK_COPY.not_in_new });
    }
  });

  it("reads /title in every box, the phone's too (#8850)", () => {
    expect(step({ text: "/title Rush week" })).toEqual({
      kind: "send",
      words: "# Rush week",
      body: "# Rush week",
    });
    expect(step({ text: "/title" })).toEqual({
      kind: "hold",
      line: SLASH_WORDS.writeAs("title", "<text>"),
    });
    expect(step({ text: "/" }).kind).toBe("send");
  });

  it("reads / only where the box has commands", () => {
    const text = "/poll Lunch?";
    expect(step({ text }).kind).toBe("send");
    expect(step({ text, commands: ELSEWHERE })).toEqual({
      kind: "hold",
      line: SLASH_WORDS.cantRunHere("poll"),
    });
    expect(step({ text: "/poll", commands: CHANNEL })).toEqual({
      kind: "form",
      form: "poll",
      seed: null,
    });
    expect(step({ text: "/announce Dues", commands: CHANNEL })).toMatchObject({
      kind: "run",
      args: "Dues",
    });
    expect(
      step({
        text: "/poll",
        commands: { ...CHANNEL, formWhy: () => "Not while offline." },
      }),
    ).toEqual({ kind: "hold", line: "Not while offline." });
    // A note is never a command.
    expect(step({ text, commands: CHANNEL, target: CARD })).toEqual({
      kind: "hold",
      line: SLASH_WORDS.cantRunHere("poll"),
    });
    expect(step({ text: "/", commands: CHANNEL, target: CARD })).toEqual({
      kind: "card",
      words: "/",
      body: "/",
    });
  });

  it("drops a lone / but sends the files with it, and writes a title", () => {
    const commands = CHANNEL;
    expect(step({ text: " / ", commands })).toEqual({ kind: "nothing" });
    expect(step({ text: "/", commands, files: 1 })).toEqual({
      kind: "send",
      words: "",
      body: "",
    });
    expect(step({ text: "/title", commands }).kind).toBe("hold");
    expect(step({ text: "/title Rush week", commands })).toEqual({
      kind: "send",
      words: "# Rush week",
      body: "# Rush week",
    });
    expect(step({ text: "/" })).toMatchObject({ kind: "send", body: "/" });
  });
});

describe("composerWords", () => {
  it("writes /title as a heading only where the box has commands", () => {
    expect(composerWords(" /title Rush week ")).toBe("# Rush week");
    expect(composerWords(" Rush week ")).toBe("Rush week");
  });
});

describe("what a send holds back", () => {
  it("holds today's slash commands and questions for Frapp, and lets everything else through", () => {
    expect(heldReason("/poll Lunch?")).toBe(SLASH_WORDS.cantRunHere("poll"));
    // Recruitment's waits until after the flip; a title is words.
    expect(heldReason("/rush add @sam")).toBe(SLASH_WORDS.notHere("rush"));
    expect(heldReason("/title Rush week")).toBeNull();
    // Where there is nowhere to draw the answer (#7370): told where to ask,
    // held while Ask isn't known, ordinary words without it.
    expect(heldReason("@Frapp when is dues day?", "yes")).toBe(
      ASK_COPY.not_in_reply,
    );
    expect(heldReason("@Frapp when is dues day?", "unknown")).toBe(
      ASK_COPY.ask_unknown,
    );
    expect(heldReason("@Frapp when is dues day?", "no")).toBeNull();
    // A channel's composer reads the question itself.
    expect(heldReason("@Frapp when is dues day?", "yes", [], true)).toBeNull();
    expect(heldReason("tailgate starts at 11")).toBeNull();
    expect(heldReason("/notacommand hello")).toBeNull();
    expect(heldReason("and/or")).toBeNull();
  });
});
