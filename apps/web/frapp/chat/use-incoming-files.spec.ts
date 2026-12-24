import { fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIncomingFiles } from "./use-incoming-files";

const onDragging = vi.fn();
const zone = { current: document.createElement("section") };
const box = { current: document.createElement("div") };
const PHOTO = new File(["x"], "formal.jpg", { type: "image/jpeg" });
const files = { dataTransfer: { types: ["Files"], files: [PHOTO] } };
const words = { dataTransfer: { types: ["text/plain"], files: [] } };

type Input = Parameters<typeof useIncomingFiles>[0];
const listen = (over: Partial<Input> = {}) =>
  renderHook(
    (later: Partial<Input>) =>
      useIncomingFiles({
        zone,
        box,
        takes: true,
        onDragging,
        onFiles: vi.fn(),
        ...over,
        ...later,
      }),
    { initialProps: {} },
  );

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  // Each test's listeners go with its hook; the nodes are shared.
  expect(fireEvent.dragOver(zone.current, files)).toBe(true);
});

describe("files dropped on a conversation", () => {
  it("says so while they are over it, however many things in it they cross", () => {
    const { unmount } = listen();
    fireEvent.dragEnter(zone.current, files);
    fireEvent.dragEnter(zone.current, files);
    expect(onDragging).toHaveBeenLastCalledWith(true);
    onDragging.mockClear();
    fireEvent.dragLeave(zone.current, files);
    expect(onDragging).not.toHaveBeenCalled();
    fireEvent.dragLeave(zone.current, files);
    expect(onDragging).toHaveBeenLastCalledWith(false);
    unmount();
  });

  it("hands a drop to the box as it is now", () => {
    const [before, now] = [vi.fn(), vi.fn()];
    const { rerender, unmount } = listen({ onFiles: before });
    rerender({ onFiles: now });
    fireEvent.drop(zone.current, files);
    expect(before).not.toHaveBeenCalled();
    expect(now).toHaveBeenCalledWith([PHOTO]);
    expect(onDragging).toHaveBeenLastCalledWith(false);
    unmount();
  });

  it("leaves dragged words to the page", () => {
    const onFiles = vi.fn();
    const { unmount } = listen({ onFiles });
    expect(fireEvent.dragOver(zone.current, words)).toBe(true);
    fireEvent.dragEnter(zone.current, words);
    fireEvent.drop(zone.current, words);
    expect(onDragging).not.toHaveBeenCalled();
    expect(onFiles).not.toHaveBeenCalled();
    unmount();
  });

  it("stops listening, and saying so, once the box takes no files", () => {
    const onFiles = vi.fn();
    const { rerender, unmount } = listen({ onFiles });
    fireEvent.dragEnter(zone.current, files);
    rerender({ takes: false });
    expect(onDragging).toHaveBeenLastCalledWith(false);
    fireEvent.drop(zone.current, files);
    expect(onFiles).not.toHaveBeenCalled();
    unmount();
  });

  it("listens on the box itself where no zone is given", () => {
    const onFiles = vi.fn();
    const { unmount } = listen({ zone: undefined, onFiles });
    fireEvent.drop(box.current, files);
    expect(onFiles).toHaveBeenCalledWith([PHOTO]);
    unmount();
  });

  it("takes a pasted picture only while the box takes files", () => {
    const onFiles = vi.fn();
    const paste = () => ({
      clipboardData: {
        files: [PHOTO],
        items: [],
        types: ["Files"],
        getData: () => "",
      },
      preventDefault: vi.fn(),
    });
    const { result, rerender, unmount } = listen({ onFiles });
    const taken = paste();
    result.current.onPaste(taken as never);
    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(taken.preventDefault).toHaveBeenCalled();
    rerender({ takes: false });
    const left = paste();
    result.current.onPaste(left as never);
    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(left.preventDefault).not.toHaveBeenCalled();
    unmount();
  });
});
