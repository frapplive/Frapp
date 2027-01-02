import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSavedText, type SavedTextOptions } from "./use-saved-text";

const toasts = { errorToast: vi.fn(() => 1), dismissToast: vi.fn(() => true) };

/** A save that answers when it is told to. */
function slowSave() {
  const answers: ((result: true | string) => void)[] = [];
  const onSave = vi.fn(
    () => new Promise<true | string>((resolve) => answers.push(resolve)),
  );
  return {
    onSave,
    land: (result: true | string = true) =>
      act(async () => answers.shift()!(result)),
  };
}

function field(options: Partial<SavedTextOptions> & { value: string }) {
  const view = renderHook(
    (props: SavedTextOptions) => useSavedText(toasts, props),
    { initialProps: { onSave: vi.fn(async () => true as const), ...options } },
  );
  return {
    now: () => view.result.current,
    type: (next: string) => act(() => view.result.current.change(next)),
    leave: () => act(async () => view.result.current.commit()),
    /** What is stored moved: the page read it again. */
    read: (value: string) =>
      view.rerender({
        onSave: vi.fn(async () => true as const),
        ...options,
        value,
      }),
    close: () => view.unmount(),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("useSavedText", () => {
  it("sends what was typed once, trimmed, and says so for a moment", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type(" Rush week ");
    await name.leave();
    await name.leave();
    await save.land();
    expect(save.onSave.mock.calls).toEqual([["Rush week", "Rush"]]);
    expect(name.now()).toMatchObject({ shown: "Rush week", saved: true });
    act(() => vi.advanceTimersByTime(2000));
    expect(name.now().saved).toBe(false);
  });

  it("sends nothing for text that is what is stored, or for spaces alone over nothing", async () => {
    const onSave = vi.fn(async () => true as const);
    const name = field({ value: "", onSave });
    name.type("   ");
    await name.leave();
    expect(onSave).not.toHaveBeenCalled();
    expect(name.now().shown).toBe("");
  });

  it("sends the old text typed back while the change was still saving", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Recruitment");
    await name.leave();
    name.type("Rush");
    await name.leave();
    expect(save.onSave).toHaveBeenCalledTimes(1);
    await save.land();
    // Each with what is stored by then, for a save that needs to know.
    expect(save.onSave.mock.calls).toEqual([
      ["Recruitment", "Rush"],
      ["Rush", "Recruitment"],
    ]);
    await save.land();
    expect(name.now().shown).toBe("Rush");
  });

  it("sends newer text though the save before it failed", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Recruitment");
    await name.leave();
    name.type("Rush week");
    await name.leave();
    await save.land("That name is taken.");
    expect(save.onSave.mock.calls).toEqual([
      ["Recruitment", "Rush"],
      ["Rush week", "Rush"],
    ]);
    // The first one's failure is said all the same, until the second lands.
    expect(toasts.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "That name is taken." }),
    );
    expect(toasts.dismissToast).not.toHaveBeenCalled();
    await save.land();
    expect(toasts.dismissToast).toHaveBeenCalled();
    expect(name.now()).toMatchObject({ shown: "Rush week", saved: true });
  });

  it("never sends half a word: typing again before the save lands takes the wait back", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Recruitment");
    await name.leave();
    name.type("Rush w");
    await name.leave();
    name.type("Rush we");
    await save.land();
    expect(save.onSave).toHaveBeenCalledTimes(1);
    expect(name.now().shown).toBe("Rush we");
    name.type("Rush week");
    await name.leave();
    expect(save.onSave).toHaveBeenLastCalledWith("Rush week", "Recruitment");
  });

  it("shows what it stored until the page reads it, then what the page reads", async () => {
    const name = field({ value: "Rush" });
    name.type("Recruitment");
    await name.leave();
    expect(name.now().shown).toBe("Recruitment");
    name.read("Recruitment");
    // Put back from somewhere else.
    name.read("Rush");
    expect(name.now().shown).toBe("Rush");
  });

  it("shows what was stored, not what was typed, once the page read it back during the save", async () => {
    const save = slowSave();
    const limit = field({ value: "30", onSave: save.onSave });
    limit.type("050");
    await limit.leave();
    limit.read("50");
    await save.land();
    expect(limit.now().shown).toBe("50");
  });

  it("keeps newer text shown while the page is still reading the save before it", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Recruitment");
    await name.leave();
    name.type("Rush week");
    await name.leave();
    await save.land();
    name.read("Recruitment");
    await save.land();
    expect(name.now().shown).toBe("Rush week");
  });

  it("still sends what was waiting when the control closes first, and says why if it can't", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Recruitment");
    await name.leave();
    name.type("Rush week");
    await name.leave();
    name.close();
    await save.land();
    expect(save.onSave).toHaveBeenLastCalledWith("Rush week", "Recruitment");
    await save.land("That name is taken.");
    expect(toasts.errorToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "That name is taken." }),
    );

    const limit = field({
      value: "50",
      onSave: save.onSave,
      check: (next) => (Number(next) > 100 ? "Up to 100." : null),
    });
    limit.type("60");
    await limit.leave();
    limit.type("400");
    await limit.leave();
    limit.close();
    await save.land();
    expect(save.onSave).toHaveBeenCalledTimes(3);
    expect(toasts.errorToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Up to 100." }),
    );
  });

  it("checks what waited against what the save before it stored", async () => {
    const save = slowSave();
    const check = vi.fn((next: string, stored: string) =>
      !next && stored ? "It can't be removed." : null,
    );
    const year = field({ value: "", onSave: save.onSave, check });
    year.type("1901");
    await year.leave();
    year.type("");
    await year.leave();
    await save.land();
    expect(year.now().problem).toBe("It can't be removed.");
    expect(save.onSave).toHaveBeenCalledTimes(1);
  });

  it("puts the stored text back and says why when a save fails", async () => {
    const name = field({
      value: "Rush",
      onSave: async () => "That name is taken.",
    });
    name.type("Exec");
    await name.leave();
    expect(name.now()).toMatchObject({ shown: "Rush", saved: false });
    expect(toasts.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "That name is taken." }),
    );
  });

  it("says why though the control has closed since, for a save or a problem", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Exec");
    await name.leave();
    name.close();
    await save.land("That name is taken.");
    expect(toasts.errorToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "That name is taken." }),
    );
    const number = field({ value: "50", check: () => "Up to 100." });
    number.type("400");
    await number.leave();
    expect(number.now()).toMatchObject({ problem: "Up to 100.", shown: "400" });
    number.close();
    expect(toasts.errorToast).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: "Up to 100." }),
    );
  });

  it("sends what was typed when the control goes away with the cursor in it", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Exec");
    name.close();
    expect(save.onSave.mock.calls).toEqual([["Exec", "Rush"]]);
    const untouched = field({ value: "Rush", onSave: save.onSave });
    untouched.close();
    expect(save.onSave).toHaveBeenCalledTimes(1);
  });

  it("sends once what was sent already as the control goes away", async () => {
    const save = slowSave();
    const name = field({ value: "Rush", onSave: save.onSave });
    name.type("Exec");
    await name.leave();
    name.close();
    await save.land("That name is taken.");
    expect(save.onSave).toHaveBeenCalledTimes(1);
    expect(toasts.errorToast).toHaveBeenCalledTimes(1);
  });

  it("puts a required name back when it is left blank, sending nothing", async () => {
    const onSave = vi.fn(async () => true as const);
    const name = field({ value: "Rush", required: true, onSave });
    name.type("  ");
    await name.leave();
    expect(onSave).not.toHaveBeenCalled();
    expect(name.now().shown).toBe("Rush");
  });

  it("puts the stored text back on Escape, and says when there was nothing to put back", () => {
    const name = field({ value: "Rush" });
    expect(name.now().revert()).toBe(false);
    name.type("Exec");
    act(() => void expect(name.now().revert()).toBe(true));
    expect(name.now().shown).toBe("Rush");
  });
});
