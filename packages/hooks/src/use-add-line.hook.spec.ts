import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAddLine } from "./use-add-line";

const line = (onAdd: (text: string) => boolean | Promise<boolean>) => {
  const { result } = renderHook(() => useAddLine(onAdd));
  const type = (text: string) => act(() => result.current.setValue(text));
  const enter = () => act(async () => result.current.submit());
  return { type, enter, value: () => result.current.value };
};

describe("useAddLine", () => {
  it("clears once it is taken, and keeps what isn't", async () => {
    const onAdd = vi.fn((text: string) => text !== "");
    const { type, enter, value } = line(onAdd);
    type("Song Leader");
    await enter();
    expect(value()).toBe("");
    onAdd.mockReturnValue(false);
    type("Historian");
    await enter();
    expect(value()).toBe("Historian");
  });

  it("adds once however often Enter is pressed while it saves", async () => {
    let landed!: (taken: boolean) => void;
    const onAdd = vi.fn(
      () => new Promise<boolean>((resolve) => (landed = resolve)),
    );
    const { type, enter, value } = line(onAdd);
    type("Song Leader");
    await enter();
    await enter();
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(value()).toBe("Song Leader");
    // What is typed meanwhile is the next one.
    type("Historian");
    await act(async () => landed(true));
    expect(value()).toBe("Historian");
    await enter();
    expect(onAdd).toHaveBeenLastCalledWith("Historian");
  });

  it.each([
    ["answers false", () => Promise.resolve(false)],
    ["fails", () => Promise.reject(new Error("nope"))],
  ])(
    "keeps the words when the save %s, ready to try again",
    async (_, save) => {
      const onAdd = vi.fn(save);
      const { type, enter, value } = line(onAdd);
      type("Legacy");
      await enter();
      expect(value()).toBe("Legacy");
      await enter();
      expect(onAdd).toHaveBeenCalledTimes(2);
    },
  );
});
