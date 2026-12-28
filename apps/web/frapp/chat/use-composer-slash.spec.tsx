import { act, renderHook } from "@testing-library/react";
import { isValidElement, type KeyboardEvent } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import type { SlashRunFailure } from "@repo/chat-core/slash-step";
import { type ComposerSlash, useComposerSlash } from "./use-composer-slash";

/**
 * The commands' own state and keys. What a member sees typing them in the
 * box is `chat.spec.tsx`'s ("slash commands in a channel's own box").
 */
const toasts = vi.hoisted(() => ({ errorToast: vi.fn() }));
vi.mock("@repo/ui/web/toast", () => toasts);

const gate = {
  offline: false,
  moduleStatus: "ready" as const,
  isModuleEnabled: () => true,
  canAnnounce: true,
  permissions: undefined,
};
const POINTS = { name: "points" } as never;
const TWO: SlashRunFailure = {
  failure: "Pick one.",
  choices: {
    title: "Pick",
    options: [
      { label: "Jake Smith", detail: "Met", args: "c-1" },
      { label: "Jake Smith", detail: "Bid", args: "c-2" },
    ],
  },
};

const box = { shown: true, empty: true };
const composer = {
  hold: vi.fn(),
  say: vi.fn(),
  emptyDraft: vi.fn(),
  isShown: () => box.shown,
  isEmptyNow: () => box.empty,
};
const HELD = { people: ["p1"] } as never;
const picks = {
  heldPicks: () => HELD,
  clearPicks: vi.fn(),
  restorePicks: vi.fn(),
};
const run = vi.fn<ComposerSlash["run"]>();
const write = vi.fn();
const onDraftChange = vi.fn();

type Input = Parameters<typeof useComposerSlash>[0];
const open = (text: string, over: Partial<Input> = {}) =>
  renderHook(
    (later: Partial<Input>) =>
      useComposerSlash({
        slash: { gate, resolveMember: () => null, run },
        target: null,
        text,
        write,
        field: { current: null },
        files: 0,
        composer,
        picks,
        onDraftChange,
        ...over,
        ...later,
      }),
    { initialProps: {} },
  );
type Box = ReturnType<typeof open>["result"];

const press = (on: Box, key: string, more: object = {}) => {
  const preventDefault = vi.fn();
  let took = false;
  act(() => {
    took = on.current.onKeyDown({
      key,
      shiftKey: false,
      nativeEvent: { isComposing: false },
      preventDefault,
      ...more,
    } as unknown as KeyboardEvent<HTMLTextAreaElement>);
  });
  return { took, kept: preventDefault.mock.calls.length === 0 };
};
const listProps = (on: Box) => {
  const { list } = on.current;
  return isValidElement<{
    id: string;
    current: number;
    onPick: (row: unknown) => void;
  }>(list)
    ? list.props
    : null;
};
const runs = (on: Box) =>
  act(async () => on.current.run(POINTS, "grant Jake 5"));

beforeEach(() => {
  vi.clearAllMocks();
  run.mockResolvedValue(null);
  box.shown = true;
  box.empty = true;
});

describe("the / list", () => {
  const target = (kind: string) =>
    ({ kind, messageId: "m1" }) as unknown as ComposerTarget;

  it("opens for a new message, a reply and a card's note, and not where the words are something else", () => {
    for (const on of [null, target("reply"), target("card")]) {
      expect(open("/", { target: on }).result.current.list).not.toBeNull();
    }
    for (const kind of ["edit", "forward", "ask"]) {
      expect(
        open("/", { target: target(kind) }).result.current.list,
      ).toBeNull();
    }
    expect(open("/", { slash: null }).result.current.list).toBeNull();
  });

  it("points the field at its current row, and starts at the top as the words change", () => {
    const { result, rerender } = open("/");
    const first = result.current.popup;
    expect(first).toEqual({
      controls: listProps(result)!.id,
      active: expect.stringMatching(/-event$/),
    });
    press(result, "ArrowDown");
    expect(listProps(result)!.current).toBe(1);
    expect(result.current.popup!.active).not.toBe(first!.active);
    rerender({ text: "/p" });
    expect(listProps(result)!.current).toBe(0);
  });

  it("leaves the keys to a member still composing a letter", () => {
    const { result } = open("/");
    const composing = { nativeEvent: { isComposing: true } };
    for (const key of ["ArrowDown", "Enter", "Escape"]) {
      expect(press(result, key, composing)).toEqual({
        took: false,
        kept: true,
      });
    }
    expect(result.current.list).not.toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it("has no keys while it is closed", () => {
    const { result } = open("Dues are Friday");
    expect(result.current.popup).toBeNull();
    for (const key of ["ArrowDown", "Enter", "Tab", "Escape"]) {
      expect(press(result, key)).toEqual({ took: false, kept: true });
    }
  });
});

describe("running a command", () => {
  it("empties the box with its picks, and runs one at a time", async () => {
    let finish: (answer: null) => void = () => undefined;
    run.mockReturnValueOnce(new Promise((done) => (finish = done)));
    const { result } = open("/points grant Jake 5");
    await runs(result);
    await runs(result);
    expect(run).toHaveBeenCalledTimes(1);
    expect(composer.emptyDraft).toHaveBeenCalledTimes(1);
    expect(picks.clearPicks).toHaveBeenCalledTimes(1);
    await act(async () => finish(null));
    expect(onDraftChange).not.toHaveBeenCalled();
    await runs(result);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("puts the words and picks back when it didn't run and the box is still theirs", async () => {
    run.mockResolvedValue({ failure: "No member matches" });
    const { result } = open("/points grant Jake 5");
    await runs(result);
    expect(onDraftChange).toHaveBeenCalledWith("/points grant Jake 5");
    expect(picks.restorePicks).toHaveBeenCalledWith(HELD);
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: "No member matches",
      track: "composer: failure",
    });
  });

  it.each([
    ["the box has new words", { shown: true, empty: false }],
    ["the box is gone", { shown: false, empty: true }],
  ])("only says why when %s", async (_, now) => {
    run.mockResolvedValue(TWO);
    Object.assign(box, now);
    const { result } = open("/points grant Jake 5");
    await runs(result);
    expect(onDraftChange).not.toHaveBeenCalled();
    expect(picks.restorePicks).not.toHaveBeenCalled();
    expect(result.current.list).toBeNull();
    expect(toasts.errorToast).toHaveBeenCalledTimes(1);
  });
});

describe("a command's choices (#5985)", () => {
  const choosing = async () => {
    run.mockResolvedValueOnce(TWO);
    const view = open("/points grant Jake 5");
    await runs(view.result);
    return view;
  };

  it("points the field at the current choice", async () => {
    const { result } = await choosing();
    const { id } = listProps(result)!;
    expect(result.current.popup).toEqual({
      controls: id,
      active: `${id}-choice-0`,
    });
    press(result, "ArrowDown");
    expect(result.current.popup!.active).toBe(`${id}-choice-1`);
  });

  it("are gone for good once the box turns to something else", async () => {
    const { result, rerender } = await choosing();
    expect(result.current.list).not.toBeNull();
    rerender({ target: { kind: "reply", messageId: "m1" } as never });
    expect(result.current.list).toBeNull();
    rerender({ target: null });
    expect(result.current.list).toBeNull();
  });

  it("close with why they were asked, on Escape and on Tab", async () => {
    for (const [key, kept] of [
      ["Escape", false],
      ["Tab", true],
    ] as const) {
      const { result, unmount } = await choosing();
      composer.hold.mockClear();
      expect(press(result, key)).toEqual({ took: true, kept });
      expect(result.current.list).toBeNull();
      expect(composer.hold).toHaveBeenCalledWith(null);
      unmount();
    }
  });
});
