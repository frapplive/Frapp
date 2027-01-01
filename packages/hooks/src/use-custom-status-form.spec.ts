/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_STATUS_MAX } from "./member-status";
import { OWN_PROFILE_WORDS } from "./own-profile";
import {
  CLEAR_AFTER_CHOICES,
  NEVER,
  useCustomStatusForm,
} from "./use-custom-status-form";

/** Your own status line, for web's dialog and the phone's sheet. */
const setLine = vi.fn();
const onClose = vi.fn();
const errorToast = vi.fn();
const open = (line: string | null, lineEndsAt: number | null = null) =>
  renderHook(() =>
    useCustomStatusForm({
      own: {
        own: { status: "online", statusEndsAt: null, line, lineEndsAt },
        setLine,
      } as never,
      onClose,
      errorToast,
    }),
  );
const held = () => {
  let answer!: () => void;
  let refuse!: (error: unknown) => void;
  const write = new Promise<void>((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  return { write, answer, refuse };
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useCustomStatusForm", () => {
  it("holds what it opened on while a save shows its line early", () => {
    setLine.mockReturnValue(new Promise(() => undefined));
    const own = (line: string | null, lineEndsAt: number | null) =>
      ({
        own: { status: "online", statusEndsAt: null, line, lineEndsAt },
        setLine,
      }) as never;
    const { result, rerender } = renderHook(
      (props: { own: never }) =>
        useCustomStatusForm({ ...props, onClose, errorToast }),
      { initialProps: { own: own(null, null) } },
    );
    act(() => result.current.setText("Studying"));
    act(() => result.current.save());
    rerender({ own: own("Studying", 5) });
    expect(result.current.pending).toBe(true);
    expect(result.current.current).toBeNull();
    expect(result.current.endsAt).toBeNull();
  });

  it("writes once however fast Done is pressed, and closes when it is in", async () => {
    const { write, answer } = held();
    setLine.mockReturnValue(write);
    const { result } = open(null);
    act(() => result.current.setText("  Studying "));
    expect(result.current.count).toBe(`8/${CUSTOM_STATUS_MAX}`);
    act(() => {
      result.current.save();
      result.current.save();
    });
    expect(setLine).toHaveBeenCalledExactlyOnceWith(
      "Studying",
      expect.any(String),
    );
    expect(result.current.pending).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => answer());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("only closes when nothing changed, leaving the end time as it is stored", () => {
    const { result } = open("Studying", 1);
    expect(result.current.changed).toBe(false);
    act(() => result.current.save());
    expect(setLine).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("writes a new end time for the same words once one is picked", async () => {
    setLine.mockResolvedValue(undefined);
    const { result } = open("Studying", 1);
    expect(CLEAR_AFTER_CHOICES.map(({ value }) => value)).toContain(
      result.current.clearAfter,
    );
    act(() => result.current.setClearAfter(NEVER));
    expect(result.current.changed).toBe(true);
    await act(async () => result.current.save());
    expect(setLine).toHaveBeenCalledWith("Studying", null);
  });

  it("clears with a blank line, and with Clear status", async () => {
    setLine.mockResolvedValue(undefined);
    const blank = open("Studying");
    act(() => blank.result.current.setText(" "));
    await act(async () => blank.result.current.save());
    const button = open("Studying");
    await act(async () => button.result.current.clear());
    expect(setLine.mock.calls).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it("sends nothing it can't save", () => {
    const { result } = open(null);
    act(() => result.current.setText("x".repeat(CUSTOM_STATUS_MAX + 1)));
    expect(result.current.problem).not.toBeNull();
    act(() => result.current.save());
    expect(setLine).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stays open on a failure, and Try again presses what failed", async () => {
    setLine.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    setLine.mockResolvedValue(undefined);
    const { result } = open("Studying");
    await act(async () => result.current.clear());
    expect(result.current.failure).toMatchObject({
      line: expect.stringContaining(OWN_PROFILE_WORDS.statusFailed),
      retry: true,
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(errorToast).not.toHaveBeenCalled();
    act(() => result.current.setText("At the gym"));
    await act(async () => result.current.retry());
    expect(setLine).toHaveBeenLastCalledWith(null, null);

    setLine.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => result.current.save());
    act(() => result.current.setText("At the library"));
    await act(async () => result.current.retry());
    expect(setLine).toHaveBeenLastCalledWith("At the library", null);
  });

  it("left while it saves, it closes nothing, and still says a failure", async () => {
    const saved = held();
    setLine.mockReturnValueOnce(saved.write);
    const first = open(null);
    act(() => first.result.current.setText("Studying"));
    act(() => first.result.current.save());
    first.unmount();
    await act(async () => saved.answer());
    expect(onClose).not.toHaveBeenCalled();

    const lost = held();
    setLine.mockReturnValueOnce(lost.write);
    const second = open(null);
    act(() => second.result.current.setText("Studying"));
    act(() => second.result.current.save());
    second.unmount();
    await act(async () => lost.refuse(new TypeError("Failed to fetch")));
    expect(errorToast).toHaveBeenCalledExactlyOnceWith({
      line: expect.stringContaining(OWN_PROFILE_WORDS.statusFailed),
      track: "custom status: not saved",
    });
  });
});
