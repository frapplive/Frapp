import { act, cleanup, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposerModel } from "@repo/chat-core/composer-model";
import {
  type ComposerTarget,
  composerTargetKey,
} from "@repo/chat-core/composer-target";
import {
  ASK_COPY,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  COMPOSER_WORDS,
  type DraftPicks,
  SLASH_WORDS,
  tooLongRefusal,
} from "@repo/validation";
import type { ComposerSendLater } from "./composer-send-later";
import { SCHEDULE_COPY } from "./scheduled-message-times";
import {
  type ComposerSent,
  type ComposerToasts,
  useComposerSend,
  useComposerState,
} from "./use-composer";

const mentions = vi.hoisted(() => ({ refreshed: [] as string[] }));
vi.mock("./record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRecordMentionLabelFor: () => () => "Ride list",
}));
vi.mock("./task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => (body: string) =>
    mentions.refreshed.push(body),
}));

const REPLY: ComposerTarget = {
  kind: "reply",
  messageId: "m1",
  name: "Alice",
  text: "Rides?",
};
const FORWARD: ComposerTarget = {
  kind: "forward",
  messageId: "m3",
  name: "Alice",
  text: "Rides?",
};
const CARD = {
  kind: "card",
  card: { send: { via: "shareTask", taskId: "t1" } },
} as unknown as ComposerTarget;
const editOf = (messageId: string, text: string): ComposerTarget => ({
  kind: "edit",
  messageId,
  text,
  mentioned: ["u-alice"],
});
const ALICE = { user_id: "u-alice", display_name: "Alice Park" };

const toasts = {
  show: vi.fn<ComposerToasts["show"]>(() => 7),
  dismiss: vi.fn<ComposerToasts["dismiss"]>(() => true),
  schedule: vi.fn(),
};

/** A request a test settles by hand. */
function out() {
  let settle!: { resolve: () => void; reject: (error: unknown) => void };
  const promise = new Promise<void>((resolve, reject) => {
    settle = { resolve, reject };
  });
  return { promise, ...settle };
}

type Options = {
  target?: ComposerTarget | null;
  draft?: string;
  press?: ComposerModel["send"]["press"];
  roster?: { members: (typeof ALICE)[]; roles: [] };
  needs?: string | null;
  /** The phone's: a held line belongs to what waits. */
  keyed?: boolean;
  onHeldPress?: (() => void) | null;
  sendLater?: ComposerSendLater | null;
  send?: Partial<Parameters<typeof useComposerSend>[1]>;
};

const app = {
  onSend: vi.fn<(message: unknown) => void | false | Promise<ComposerSent>>(),
  onSaveEdit: vi.fn(),
  onSendCard: vi.fn(),
  onForward: vi.fn(),
  onAsk: vi.fn(),
  onStep: vi.fn(),
  onCancelTarget: vi.fn(),
  onGo: vi.fn(),
  clearPicks: vi.fn(),
  restorePicks: vi.fn(),
  putBack: vi.fn(),
  drop: vi.fn(),
  waiting: 0,
};
const PICKS: DraftPicks = { people: [], links: [] };
/** Words that hold a person, a role and a link, and what they go out as. */
const PICKED = "@Alice Park @Cabinet +Ride list";
const PICKED_BODY = "@Alice Park @Cabinet <task:1>";
const PERSON = { user_id: "u-alice", label: "Alice Park" };
const ROLE = { kind: "role" as const, id: "r-cabinet", label: "Cabinet" };

function composer(initial: Options = {}) {
  return renderHook(
    (options: Options) => {
      const target = options.target ?? null;
      const [draft, onDraft] = useState(options.draft ?? "");
      const state = useComposerState({
        target,
        draft,
        onDraft,
        roster: (options.roster ?? { members: [], roles: [] }) as never,
        origins: [],
        needs: options.needs ?? null,
        heldFor: options.keyed ? composerTargetKey(target) : "",
        toasts,
      });
      const press = options.press ?? "send";
      const acts = useComposerSend(state, {
        model: {
          send: { press, why: "Nothing to send", state: "ready" },
        } as ComposerModel,
        picks: {
          bodyFor: (words) => words.replace("+Ride list", "<task:1>"),
          // By the words as typed: the labels are gone from what is sent.
          picksFor: (words) => (words.includes(PICKED) ? [PERSON] : []),
          rolePicksFor: (words) => (words.includes(PICKED) ? [ROLE] : []),
          heldPicks: () => PICKS,
          restorePicks: app.restorePicks,
          clearPicks: app.clearPicks,
        },
        files: {
          count: 1,
          uploading: false,
          ready: [],
          take: () => ["photo"],
          putBack: app.putBack,
          drop: app.drop,
          waitingNow: () => app.waiting,
        },
        names: [],
        ask: null,
        askPost: null,
        onHeldPress: options.onHeldPress,
        onGo: app.onGo,
        onAsk: app.onAsk,
        onStep: app.onStep,
        onSend: app.onSend,
        onSaveEdit: app.onSaveEdit,
        onSendCard: app.onSendCard,
        onForward: app.onForward,
        onCancelTarget: app.onCancelTarget,
        sendLater: options.sendLater ?? null,
        ...options.send,
      });
      return { ...state, ...acts, draft };
    },
    { initialProps: initial },
  );
}

beforeEach(() => {
  mentions.refreshed.length = 0;
  app.waiting = 0;
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  toasts.show.mockReturnValue(7);
});

describe("useComposerState (#8837)", () => {
  it("fills the field with an edit and leaves the draft alone", () => {
    const { result, rerender } = composer({ draft: "My draft" });
    rerender({ target: editOf("m2", "Old words") });
    expect(result.current.text).toBe("Old words");
    act(() => result.current.write("New words"));
    expect(result.current.text).toBe("New words");
    expect(result.current.edit?.opened).toBe("Old words");
    expect(result.current.draft).toBe("My draft");
    rerender({ target: null });
    expect(result.current.text).toBe("My draft");
    expect(result.current.edit).toBeNull();
    // The same message again starts from its own words, not what was typed.
    rerender({ target: editOf("m2", "Old words") });
    expect(result.current.text).toBe("Old words");
  });

  it("changes to another edit's words", () => {
    const { result, rerender } = composer({ target: editOf("m2", "One") });
    act(() => result.current.write("One more"));
    rerender({ target: editOf("m4", "Two") });
    expect(result.current.text).toBe("Two");
    expect(result.current.edit?.of).toBe("m4");
  });

  it("reads an edit's picks again once the names are in, keeping what was typed (#8371)", () => {
    const target = editOf("m2", "Hi @Alice Park");
    const { result, rerender } = composer({ target });
    expect(result.current.edit).toMatchObject({ people: [], rostered: false });
    act(() => result.current.write("Hi @Alice Park!"));
    rerender({ target, roster: { members: [ALICE], roles: [] } });
    expect(result.current.edit?.rostered).toBe(true);
    expect(result.current.edit?.people).toHaveLength(1);
    expect(result.current.text).toBe("Hi @Alice Park!");
    // Typing doesn't start its picks again.
    const seed = result.current.edit;
    act(() => result.current.write("Hi @Alice Park!!"));
    expect(result.current.edit).toBe(seed);
  });

  it("drops what was said once the words change", () => {
    const { result } = composer({ draft: "Hi" });
    act(() => {
      result.current.hold("Held");
      result.current.say("Said");
    });
    expect(result.current).toMatchObject({ held: "Held", said: "Said" });
    act(() => result.current.write("Hi!"));
    expect(result.current).toMatchObject({ held: null, said: null });
  });

  it("shows a held line only for what it was about, where the app keys it", () => {
    for (const keyed of [true, false]) {
      const { result, rerender } = composer({ target: FORWARD, keyed });
      act(() => result.current.hold("Too long"));
      rerender({ target: REPLY, keyed });
      expect(result.current.held).toBe(keyed ? null : "Too long");
      cleanup();
    }
  });

  it("stops saying what a send needs once it is met", () => {
    const { result, rerender } = composer({ needs: "Who to?", press: "needs" });
    act(() => result.current.send());
    expect(result.current.needsSaid).toBe(true);
    rerender({ needs: null });
    rerender({ needs: "Who to?" });
    expect(result.current.needsSaid).toBe(false);
  });
});

describe("useComposerSend (#8837)", () => {
  it("sends the message and spends its picks", () => {
    const { result } = composer({ draft: " See +Ride list " });
    act(() => {
      result.current.hold("Held");
      result.current.say("Said");
    });
    act(() => result.current.send());
    expect(app.onSend).toHaveBeenCalledWith({
      body: "See <task:1>",
      mentionPicks: [],
      rolePicks: [],
      words: "See +Ride list",
    });
    expect(app.onGo).toHaveBeenCalledTimes(1);
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    expect(mentions.refreshed).toEqual(["See <task:1>"]);
    expect(result.current).toMatchObject({ held: null, said: null });
  });

  it("keeps everything when the message wasn't taken", () => {
    app.onSend.mockReturnValue(false);
    const { result } = composer({ draft: "Hi" });
    act(() => result.current.send());
    expect(app.clearPicks).not.toHaveBeenCalled();
    expect(mentions.refreshed).toEqual([]);
  });

  it("says why a grey Send didn't go, and does nothing while it waits", () => {
    const { result, rerender } = composer({ draft: "Hi", press: "say" });
    act(() => result.current.send());
    expect(result.current.said).toBe("Nothing to send");
    rerender({ press: "wait" });
    act(() => result.current.send());
    expect(app.onSend).not.toHaveBeenCalled();
  });

  it("stops dictation instead of sending while it listens", () => {
    const onHeldPress = vi.fn();
    const { result, rerender } = composer({ draft: "Hi", onHeldPress });
    act(() => result.current.send());
    expect(onHeldPress).toHaveBeenCalledTimes(1);
    rerender({ onHeldPress, press: "wait" });
    act(() => result.current.send());
    expect(onHeldPress).toHaveBeenCalledTimes(1);
    expect(app.onSend).not.toHaveBeenCalled();
  });

  it("closes an edit once it saves", async () => {
    const request = out();
    app.onSaveEdit.mockReturnValue(request.promise);
    const { result } = composer({ target: editOf("m2", "Old") });
    act(() => result.current.write("New +Ride list"));
    act(() => result.current.send());
    expect(app.onSaveEdit).toHaveBeenCalledWith("m2", "New <task:1>", [], []);
    expect(result.current.sending).toBe("edit");
    expect(app.onCancelTarget).not.toHaveBeenCalled();
    await act(async () => request.resolve());
    expect(app.onCancelTarget).toHaveBeenCalledTimes(1);
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    expect(mentions.refreshed).toEqual(["New <task:1>"]);
    expect(result.current.sending).toBeNull();
  });

  it("keeps an edit open for what was typed while it saved (#8849)", async () => {
    const first = out();
    app.onSaveEdit.mockReturnValue(first.promise);
    const { result } = composer({ target: editOf("m2", "Old") });
    act(() => result.current.write("New"));
    act(() => result.current.send());
    act(() => result.current.write("New words"));
    await act(async () => first.resolve());
    expect(app.onCancelTarget).not.toHaveBeenCalled();
    expect(app.clearPicks).not.toHaveBeenCalled();
    expect(result.current.text).toBe("New words");

    const second = out();
    app.onSaveEdit.mockReturnValue(second.promise);
    act(() => result.current.send());
    expect(app.onSaveEdit).toHaveBeenLastCalledWith("m2", "New words", [], []);
    await act(async () => second.resolve());
    expect(app.onCancelTarget).toHaveBeenCalledTimes(1);
  });

  it("reads what an edit saved as its words, going back to the old ones included", async () => {
    app.onSaveEdit.mockResolvedValue(undefined);
    const { result } = composer({ target: editOf("m2", "Old") });
    act(() => result.current.write("New"));
    act(() => {
      result.current.send();
      result.current.write("Old");
    });
    await act(async () => undefined);
    act(() => result.current.send());
    expect(app.onSaveEdit).toHaveBeenLastCalledWith("m2", "Old", [], []);
    expect(app.onSaveEdit).toHaveBeenCalledTimes(2);
  });

  it("closes an unchanged edit without a request", () => {
    const { result } = composer({ target: editOf("m2", "Old") });
    act(() => result.current.send());
    expect(app.onSaveEdit).not.toHaveBeenCalled();
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    expect(app.onCancelTarget).toHaveBeenCalledTimes(1);
  });

  it("leaves what was picked while a save was out", async () => {
    const request = out();
    app.onSaveEdit.mockReturnValue(request.promise);
    const { result, rerender } = composer({ target: editOf("m2", "Old") });
    act(() => result.current.write("New"));
    act(() => result.current.send());
    rerender({ target: REPLY });
    await act(async () => request.resolve());
    expect(app.onCancelTarget).not.toHaveBeenCalled();
    expect(app.clearPicks).not.toHaveBeenCalled();
  });

  it("keeps an edit that failed, and Try again presses Send", async () => {
    app.onSaveEdit.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = composer({ target: editOf("m2", "Old") });
    act(() => result.current.write("New"));
    await act(async () => result.current.send());
    expect(app.onCancelTarget).not.toHaveBeenCalled();
    const [line, track, retry] = toasts.show.mock.calls[0]!;
    expect(line).toContain(COMPOSER_WORDS.editFailed);
    expect(track).toBe("composer: edit failed");
    expect(result.current.sending).toBeNull();
    act(() => result.current.write("Newer"));
    await act(async () => retry?.());
    expect(app.onSaveEdit).toHaveBeenLastCalledWith("m2", "Newer", [], []);
    // Sent again, so the first failure comes down.
    expect(toasts.dismiss).toHaveBeenCalledWith(7);
  });

  it("offers no Try again once something else waits", async () => {
    const request = out();
    app.onForward.mockReturnValue(request.promise);
    const { result, rerender } = composer({ target: FORWARD });
    act(() => result.current.send());
    rerender({ target: REPLY });
    await act(async () => request.reject(new TypeError("Failed to fetch")));
    expect(toasts.show).toHaveBeenCalledTimes(1);
    expect(toasts.show.mock.calls[0]![2]).toBeUndefined();
  });

  it("empties the note once a forward has gone, and drops the quote", async () => {
    const request = out();
    app.onForward.mockReturnValue(request.promise);
    const { result } = composer({ target: FORWARD, draft: "+Ride list" });
    act(() => result.current.hold("Held"));
    act(() => result.current.send());
    expect(result.current.held).toBeNull();
    expect(app.onForward).toHaveBeenCalledWith("m3", "<task:1>", []);
    expect(result.current).toMatchObject({
      sending: "forward",
      draft: "+Ride list",
    });
    await act(async () => request.resolve());
    expect(result.current).toMatchObject({ sending: null, draft: "" });
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    expect(app.onCancelTarget).toHaveBeenCalledTimes(1);
    expect(mentions.refreshed).toEqual(["<task:1>"]);
  });

  it("leaves a message picked while a forward was out", async () => {
    const request = out();
    app.onForward.mockReturnValue(request.promise);
    const { result, rerender } = composer({ target: FORWARD });
    act(() => result.current.send());
    rerender({ target: REPLY });
    await act(async () => request.resolve());
    expect(app.onCancelTarget).not.toHaveBeenCalled();
  });

  it("keeps a forward and its note when it fails", async () => {
    app.onForward.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = composer({ target: FORWARD, draft: "Look" });
    await act(async () => result.current.send());
    expect(result.current.draft).toBe("Look");
    expect(app.onCancelTarget).not.toHaveBeenCalled();
    expect(toasts.show.mock.calls[0]![1]).toBe("composer: forward failed");
  });

  it("sends a card with its note, and leaves letting it go to the host", async () => {
    app.onSendCard.mockResolvedValue(undefined);
    const { result } = composer({ target: CARD, draft: "Vote" });
    act(() => result.current.say("Said"));
    await act(async () => result.current.send());
    expect(app.onSendCard).toHaveBeenCalledWith("Vote", []);
    expect(result.current).toMatchObject({ draft: "", said: null });
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    expect(app.onCancelTarget).not.toHaveBeenCalled();
    app.onSendCard.mockRejectedValue(new TypeError("Failed to fetch"));
    act(() => result.current.write("Again"));
    await act(async () => result.current.send());
    expect(result.current.draft).toBe("Again");
    expect(toasts.show.mock.calls[0]![1]).toBe("composer: card failed");
  });

  it("names who was picked, whatever the words go out with", async () => {
    app.onSaveEdit.mockResolvedValue(undefined);
    app.onForward.mockResolvedValue(undefined);
    app.onSendCard.mockResolvedValue(undefined);
    const press = async (target: ComposerTarget | null, send = {}) => {
      const { result } = composer({ target, draft: PICKED, send });
      if (target?.kind === "edit") act(() => result.current.write(PICKED));
      await act(async () => result.current.send());
    };
    await press(null);
    expect(app.onSend).toHaveBeenCalledWith({
      body: PICKED_BODY,
      mentionPicks: [PERSON],
      rolePicks: [ROLE],
      words: PICKED,
    });
    await press(editOf("m2", "Old"));
    expect(app.onSaveEdit).toHaveBeenCalledWith(
      "m2",
      PICKED_BODY,
      [PERSON],
      [ROLE],
    );
    await press(FORWARD);
    expect(app.onForward).toHaveBeenCalledWith(FORWARD.messageId, PICKED_BODY, [
      PERSON,
    ]);
    await press(CARD);
    expect(app.onSendCard).toHaveBeenCalledWith(PICKED_BODY, [PERSON]);
    const post = vi.fn();
    await press(
      { kind: "ask", turnId: "t1", question: "When?", text: "Friday" },
      { askPost: { lines: [], warned: false, posting: false, post } },
    );
    expect(post).toHaveBeenCalledWith(PICKED_BODY, [PERSON]);
  });

  it("holds an over-long edit only where the app asks for it", async () => {
    app.onSaveEdit.mockResolvedValue(undefined);
    const long = "a".repeat(CHAT_MESSAGE_CONTENT_MAX_LENGTH + 1);
    const press = async (send: Options["send"]) => {
      const { result } = composer({ target: editOf("m2", "Old"), send });
      act(() => result.current.write(long));
      await act(async () => result.current.send());
      return result.current.held;
    };
    expect(await press({ holdsLongEdit: true })).toBe(
      tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
    );
    expect(app.onSaveEdit).not.toHaveBeenCalled();
    expect(await press({})).toBeNull();
    expect(app.onSaveEdit).toHaveBeenCalledTimes(1);
  });

  it("asks Frapp instead of sending, and lets a reply go", () => {
    const { result } = composer({
      target: REPLY,
      draft: "@Frapp when is dues day?",
      send: {
        ask: { access: "yes", asks: true, busy: false, where: "reply" },
        files: {
          count: 0,
          uploading: false,
          ready: [],
          take: () => null,
          putBack: () => undefined,
          waitingNow: () => 0,
        },
      },
    });
    act(() => {
      result.current.hold("Held");
      result.current.say("Said");
    });
    act(() => result.current.send());
    expect(app.onAsk).toHaveBeenCalledWith("when is dues day?");
    expect(app.onCancelTarget).toHaveBeenCalledTimes(1);
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    expect(app.onSend).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ draft: "", held: null, said: null });
  });

  it("holds what can't go, with why, and keeps the words", () => {
    const { result } = composer({
      draft: "@Frapp when?",
      send: {
        ask: { access: "yes", asks: false, busy: false, where: "reply" },
      },
    });
    act(() => result.current.send());
    expect(result.current).toMatchObject({
      held: ASK_COPY.not_in_reply,
      draft: "@Frapp when?",
    });
    expect(app.onSend).not.toHaveBeenCalled();
  });

  it("posts an answer with its note, and keeps the words until it has posted", () => {
    const post = vi.fn();
    const target: ComposerTarget = {
      kind: "ask",
      turnId: "t1",
      question: "When?",
      text: "Friday",
    };
    const askPost = { lines: [], warned: false, posting: false, post };
    const { result, rerender } = composer({
      target,
      draft: "FYI",
      send: { askPost },
    });
    act(() => result.current.hold("Held"));
    act(() => result.current.send());
    expect(post).toHaveBeenCalledWith("FYI", []);
    expect(result.current).toMatchObject({ draft: "FYI", held: null });
    // Not ready to post yet: nothing happens.
    rerender({ target, send: { askPost: null } });
    act(() => result.current.hold("Held"));
    act(() => result.current.send());
    expect(post).toHaveBeenCalledTimes(1);
    expect(result.current.held).toBe("Held");
  });

  it("hands a / command to the app", () => {
    const { result } = composer({
      draft: "/poll",
      send: {
        commands: {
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
        },
        files: {
          count: 0,
          uploading: false,
          ready: [],
          take: () => null,
          putBack: () => undefined,
          waitingNow: () => 0,
        },
      },
    });
    act(() => result.current.send());
    expect(app.onStep).toHaveBeenCalledWith({
      kind: "form",
      form: "poll",
      seed: null,
    });
  });
});

describe("a send that couldn't be queued (#9020)", () => {
  /** Sends the box; `settle` says what became of it. */
  function sent(sending: () => void) {
    let settle!: (sent: ComposerSent) => void;
    app.onSend.mockReturnValueOnce(
      new Promise<ComposerSent>((resolve) => (settle = resolve)),
    );
    act(sending);
    const giveBack = vi.fn();
    const letGo = vi.fn();
    return {
      giveBack,
      letGo,
      refuse: () => act(async () => settle({ queued: false, giveBack, letGo })),
      queue: () => act(async () => settle({ queued: true })),
    };
  }

  it("empties the box at once, and puts all of it back with its reply", async () => {
    const { result } = composer({ draft: "On it " });
    const { refuse, giveBack, letGo } = sent(() => result.current.send());
    expect(result.current.draft).toBe("");
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    await refuse();
    expect(result.current.draft).toBe("On it ");
    expect(app.putBack).toHaveBeenCalledExactlyOnceWith(["photo"]);
    expect(app.restorePicks).toHaveBeenCalledExactlyOnceWith(PICKS);
    expect(giveBack).toHaveBeenCalledOnce();
    expect(letGo).not.toHaveBeenCalled();
    expect(app.drop).not.toHaveBeenCalled();
  });

  it("lets the files go once it was queued", async () => {
    const { result } = composer({ draft: "On it" });
    const { queue } = sent(() => result.current.send());
    await queue();
    expect(result.current.draft).toBe("");
    expect(app.drop).toHaveBeenCalledExactlyOnceWith(["photo"]);
    expect(app.putBack).not.toHaveBeenCalled();
    expect(app.restorePicks).not.toHaveBeenCalled();
  });

  it.each(["words", "a photo", "leaving"])(
    "brings nothing back over %s since, its reply included",
    async (what) => {
      const { result, unmount } = composer({ draft: "On it" });
      const { refuse, giveBack, letGo } = sent(() => result.current.send());
      if (what === "words") act(() => result.current.write("Next"));
      if (what === "a photo") app.waiting = 1;
      if (what === "leaving") unmount();
      await refuse();
      expect(result.current.draft).toBe(what === "words" ? "Next" : "");
      expect(giveBack).not.toHaveBeenCalled();
      // The files it took with it have nowhere to go back to (#9543).
      expect(letGo).toHaveBeenCalledOnce();
      expect(app.putBack).not.toHaveBeenCalled();
      expect(app.restorePicks).not.toHaveBeenCalled();
      expect(app.drop).toHaveBeenCalledExactlyOnceWith(["photo"]);
    },
  );

  it("brings back only the newest of two", async () => {
    const { result } = composer({ draft: "First" });
    const first = sent(() => result.current.send());
    act(() => result.current.write("Second"));
    const second = sent(() => result.current.send());
    await first.refuse();
    expect(result.current.draft).toBe("");
    expect(first.giveBack).not.toHaveBeenCalled();
    await second.refuse();
    expect(result.current.draft).toBe("Second");
    expect(second.giveBack).toHaveBeenCalledOnce();
  });
});

describe("Send later (#8837)", () => {
  const AT = new Date("2027-01-02T15:00:00Z");
  const later = (schedule: ComposerSendLater["schedule"]) => ({
    offline: false,
    schedule,
  });

  it("is offered for a message or a reply that is ready, and nothing else", () => {
    const sendLater = later(async () => undefined);
    const { result, rerender } = composer({ sendLater });
    expect(result.current.laterShown).toBe(true);
    rerender({ sendLater, target: REPLY });
    expect(result.current.laterShown).toBe(true);
    for (const target of [FORWARD, CARD, editOf("m2", "Old")]) {
      rerender({ sendLater, target });
      expect(result.current.laterShown).toBe(false);
    }
    rerender({ sendLater, onHeldPress: () => undefined });
    expect(result.current.laterShown).toBe(false);
    rerender({});
    expect(result.current.laterShown).toBe(false);
  });

  it("empties the box as it goes, holds Send, and lets the reply go once scheduled", async () => {
    const request = out();
    const schedule = vi.fn(() => request.promise);
    const { result } = composer({
      draft: " See +Ride list ",
      target: REPLY,
      sendLater: later(schedule),
    });
    act(() => {
      result.current.hold("Held");
      result.current.say("Said");
    });
    let done!: Promise<void>;
    act(() => {
      done = result.current.scheduleAt(AT);
    });
    expect(result.current).toMatchObject({ held: null, said: null });
    expect(schedule).toHaveBeenCalledWith({
      text: "See <task:1>",
      attachments: [],
      mentionPicks: [],
      rolePicks: [],
      replyToId: "m1",
      at: AT,
    });
    expect(result.current).toMatchObject({ draft: "", scheduleOut: true });
    expect(app.onGo).toHaveBeenCalledTimes(1);
    expect(app.clearPicks).toHaveBeenCalledTimes(1);
    await act(async () => {
      request.resolve();
      await done;
    });
    expect(result.current.scheduleOut).toBe(false);
    expect(app.drop).toHaveBeenCalledWith(["photo"]);
    expect(app.onCancelTarget).toHaveBeenCalledTimes(1);
    expect(mentions.refreshed).toEqual(["See <task:1>"]);
  });

  it("schedules a title as the heading it sends, with who was picked", async () => {
    const schedule = vi.fn(async () => undefined);
    const { result } = composer({
      draft: `/title ${PICKED}`,
      sendLater: later(schedule),
      send: { commands: { slash: null, formWhy: () => null } },
    });
    await act(async () => result.current.scheduleAt(AT));
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        text: `# ${PICKED_BODY}`,
        mentionPicks: [PERSON],
        rolePicks: [ROLE],
      }),
    );
  });

  it("leaves another reply picked while it was out", async () => {
    const request = out();
    const sendLater = later(() => request.promise);
    const { result, rerender } = composer({
      draft: "Hi",
      target: REPLY,
      sendLater,
    });
    let done!: Promise<void>;
    act(() => {
      done = result.current.scheduleAt(AT);
    });
    rerender({ target: { ...REPLY, messageId: "m9" }, sendLater });
    await act(async () => {
      request.resolve();
      await done;
    });
    expect(app.onCancelTarget).not.toHaveBeenCalled();
  });

  it("puts everything back when it fails and nothing was written since", async () => {
    const { result } = composer({
      draft: "Hi ",
      sendLater: later(async () => Promise.reject(new Error("no"))),
    });
    await act(async () => {
      await result.current.scheduleAt(AT).catch(() => undefined);
    });
    expect(result.current.draft).toBe("Hi ");
    expect(app.putBack).toHaveBeenCalledWith(["photo"]);
    expect(app.restorePicks).toHaveBeenCalledWith(PICKS);
    expect(app.drop).not.toHaveBeenCalled();
    expect(toasts.schedule).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["words", () => undefined],
    ["a photo", () => (app.waiting = 1)],
  ])("never overwrites %s added since", async (what, add) => {
    const request = out();
    const { result } = composer({
      draft: "Hi",
      sendLater: later(() => request.promise),
    });
    let done!: Promise<void>;
    act(() => {
      done = result.current.scheduleAt(AT).catch(() => undefined);
    });
    if (what === "words") act(() => result.current.write("New"));
    add();
    await act(async () => {
      request.reject(new Error("no"));
      await done;
    });
    expect(result.current.draft).toBe(what === "words" ? "New" : "");
    expect(app.putBack).not.toHaveBeenCalled();
    expect(app.drop).toHaveBeenCalledWith(["photo"]);
  });

  it("says a failure that lasts once the composer has gone", async () => {
    const request = out();
    const { result, unmount } = composer({
      draft: "Hi",
      sendLater: later(() => request.promise),
    });
    let done!: Promise<void>;
    act(() => {
      done = result.current.scheduleAt(AT).catch(() => undefined);
    });
    unmount();
    request.reject(new Error("no"));
    await done;
    expect(toasts.schedule).toHaveBeenCalledWith(
      expect.stringContaining("Hi"),
      { lasting: true },
    );
  });

  it("holds a bare /title, and a lone / where the box reads commands, as Send does (#8850)", async () => {
    const schedule = vi.fn();
    const held = async (draft: string, send: Options["send"]) => {
      const { result } = composer({ draft, sendLater: later(schedule), send });
      await act(async () => {
        await result.current.scheduleAt(AT).catch(() => undefined);
      });
      expect(result.current.draft).toBe(draft);
      cleanup();
    };
    const files = {
      count: 0,
      uploading: false,
      ready: [],
      take: () => [],
      putBack: vi.fn(),
      waitingNow: () => 0,
    };
    await held("/title", { files });
    await held("/", { files, commands: { slash: null, formWhy: () => null } });
    expect(toasts.schedule.mock.calls.map(([line]) => line)).toEqual([
      SLASH_WORDS.writeAs("title", "<text>"),
      SCHEDULE_COPY.empty,
    ]);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("refuses a question for Frapp and a command, keeping the words", async () => {
    const schedule = vi.fn();
    const refused = async (draft: string, send: Options["send"]) => {
      const { result } = composer({ draft, sendLater: later(schedule), send });
      await act(async () => {
        await result.current.scheduleAt(AT).catch(() => undefined);
      });
      expect(result.current.draft).toBe(draft);
      cleanup();
    };
    const ask = {
      access: "unknown",
      asks: true,
      busy: false,
      where: "reply",
    } as const;
    await refused("@Frapp when?", { ask });
    await refused("/poll Lunch?", {
      commands: { slash: null, formWhy: () => null },
    });
    expect(toasts.schedule.mock.calls.map(([line]) => line)).toEqual([
      SCHEDULE_COPY.askFrapp,
      SCHEDULE_COPY.command,
    ]);
    expect(schedule).not.toHaveBeenCalled();
  });
});
