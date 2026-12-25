import { useRef, useState } from "react";
import { TextInput } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertContentFreeProperties } from "@repo/validation";
import { AnalyticsContext } from "@/lib/analytics-provider";
import { useClearedOnSend } from "./use-cleared-on-send";

/**
 * A send's clear reaches the native field as a command stamped with the last
 * event count JS has read, and the field drops one that is behind, so a
 * keyboard event still in flight at the tap puts the sent words back in the
 * box (#4632, #5364, #6588, #9105). On the hook itself, not on a composer:
 * the last tests of this went with the composer they were written on.
 */
describe("a box emptied by a send stays empty", () => {
  const clear = vi.fn();
  const track = vi.fn();
  /** What reached the draft: a change turned away isn't here. */
  const taken = vi.fn();
  let tree: ReactTestRenderer;
  let box: { send: (left?: string) => void; openEdit: (words: string) => void };

  function Box({ opened }: { opened: string }) {
    const field = useRef<TextInput>(null);
    const [words, setWords] = useState(opened);
    const { markSent, isStaleEcho, endWindow } = useClearedOnSend(
      field,
      words,
      "chat",
    );
    box = {
      send: (left = "") => {
        markSent();
        setWords(left);
      },
      openEdit: (message) => {
        endWindow();
        setWords(message);
      },
    };
    return (
      <TextInput
        ref={field}
        value={words}
        onChangeText={(next) => {
          if (isStaleEcho(next)) return;
          taken(next);
          setWords(next);
        }}
      />
    );
  }

  /** A box holding `words`, sent. `left` is what the send leaves in it. */
  const sendFrom = (words: string, left = "") => {
    vi.clearAllMocks();
    act(() => {
      tree = create(
        <AnalyticsContext.Provider value={track}>
          <Box opened={words} />
        </AnalyticsContext.Provider>,
        { createNodeMock: () => ({ clear }) },
      );
    });
    act(() => box.send(left));
  };
  const type = (next: string) =>
    act(() =>
      tree.root.findByType("TextInput" as never).props.onChangeText(next),
    );
  const wait = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    act(() => tree.unmount());
    vi.useRealTimers();
  });

  it.each([
    ["the words as sent", "You should have to submitproof", null],
    ["the keystroke in flight", "hell", "hello"],
    [
      "a word split in two",
      "You should have to submitproof",
      "You should have to submit proof ",
    ],
    ["a capital and an apostrophe", "go to mcdonalds", "go to McDonald’s"],
    ["an earlier word", "There going to be lat", "Their going to be late"],
    ["a word on its own", "thnaks", "Thanks"],
    ["a space after it", "Thanks ", null],
  ])("turns away the copy carrying %s", (_, sent, copy) => {
    sendFrom(sent);
    wait(1500);
    type(copy ?? sent);
    expect(taken).not.toHaveBeenCalled();
  });

  it.each([
    ["its first letter", "hello", "h"],
    ["its first letter, after a short word", "hey", "h"],
    ["a letter sent twice", "k", "k"],
    ["an emoji sent twice", "👍🏽", "👍🏽"],
    ["a prediction that opens the sent message", "Thanks all", "Thanks "],
    [
      "a dictated one that starts the same",
      "Sounds good",
      "Sounds great, see you then",
    ],
  ])("takes the next message: %s", (_, sent, next) => {
    sendFrom(sent);
    type(next);
    expect(taken).toHaveBeenLastCalledWith(next);
  });

  it("takes every letter of the next message once it has started", () => {
    sendFrom("hello");
    type("h");
    type("hel");
    expect(taken).toHaveBeenLastCalledWith("hel");
  });

  it("takes the same words typed again once the moment has passed", () => {
    sendFrom("hello");
    wait(3500);
    type("hello");
    expect(taken).toHaveBeenLastCalledWith("hello");
  });

  // A member's report, 2026-12-02: an empty change reached JS first and
  // closed the window before the copy arrived.
  it("keeps watching for the copy through an empty change", () => {
    sendFrom("Meet at noon");
    type("");
    type("Meet at Noon");
    expect(taken).not.toHaveBeenCalledWith("Meet at Noon");
  });

  it("after an edit saved over a draft, keeps the draft and turns away the edit's copy", () => {
    sendFrom("see you there instead", "see you at 7");
    type("see you there instead");
    expect(taken).not.toHaveBeenCalled();
    type("see you at 7!");
    expect(taken).toHaveBeenLastCalledWith("see you at 7!");
  });

  it("takes every change to an edit opened just after a send", () => {
    sendFrom("So we wouldn't need to do thsy ");
    act(() => box.openEdit("So we wouldn't need to do thsy"));
    type("So we wouldn't need to do that");
    expect(taken).toHaveBeenLastCalledWith("So we wouldn't need to do that");
  });

  it("clears the field again a frame later, and on through the next three seconds", () => {
    sendFrom("hello");
    wait(20);
    expect(clear).toHaveBeenCalledTimes(1);
    wait(300);
    expect(clear).toHaveBeenCalledTimes(3);
    wait(3000);
    expect(clear).toHaveBeenCalledTimes(6);
    wait(5000);
    expect(clear).toHaveBeenCalledTimes(6);
  });

  it("starts the clears over after turning a copy away, then takes the next message", () => {
    sendFrom("So we wouldn't need to do thsy");
    wait(1600);
    const before = clear.mock.calls.length;
    type("So we wouldn't need to do that");
    // A frame, then 100 and 300ms from the copy, not from the send.
    wait(320);
    expect(clear.mock.calls.length - before).toBe(3);
    type("O");
    expect(taken).toHaveBeenLastCalledWith("O");
  });

  it("never clears words typed since", () => {
    sendFrom("hello");
    type("O");
    wait(5000);
    expect(clear).not.toHaveBeenCalled();
  });

  // Whether a copy that gets through comes after the window is unproven, so
  // each is reported with how late it came.
  it.each([
    ["inside the window, turned away", 400, true],
    ["after it, let through", 5000, false],
  ])("reports a copy that comes back %s", (_, late, turnedAway) => {
    sendFrom("Meet at noon");
    wait(late);
    type("Meet at Noon");
    expect(taken).toHaveBeenCalledTimes(turnedAway ? 0 : 1);
    expect(track).toHaveBeenCalledOnce();
    const [name, properties] = track.mock.calls[0]!;
    expect(name).toBe("composer-sent-text-returned");
    expect(properties).toEqual({
      surface: "chat",
      ms_since_send: late,
      turned_away: turnedAway,
    });
    // The API would refuse it otherwise.
    expect(() =>
      assertContentFreeProperties({ name, properties }),
    ).not.toThrow();
  });

  it("reports nothing for the next message, or the same words a minute on", () => {
    sendFrom("hello");
    type("h");
    type("hello");
    expect(track).not.toHaveBeenCalled();

    sendFrom("Meet at noon");
    wait(61_000);
    type("Meet at noon");
    expect(track).not.toHaveBeenCalled();
  });
});
