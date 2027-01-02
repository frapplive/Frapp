import { AppState, Platform, type AppStateStatus } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/phone";
import { oncePickerCloses } from "./picker-closed";

describe("when a pick's tile may show (never before a photo is picked)", () => {
  let hear: ((next: AppStateStatus) => void) | null = null;
  const removed = vi.fn();
  const show = vi.fn();
  const on = (os: "ios" | "android") =>
    vi.spyOn(Platform, "OS", "get").mockReturnValue(os);

  beforeEach(() => {
    vi.useFakeTimers();
    show.mockClear();
    removed.mockClear();
    hear = null;
    vi.spyOn(AppState, "addEventListener").mockImplementation(((
      _event: string,
      listener: (next: AppStateStatus) => void,
    ) => {
      hear = listener;
      return { remove: removed };
    }) as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("on iPhone, waits until the picker covers the box", () => {
    on("ios");
    oncePickerCloses(show);
    vi.advanceTimersByTime(timing.pickerCoversBox - 1);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledOnce();
  });

  it("on iPhone, never shows for a pick answered first", () => {
    on("ios");
    const callOff = oncePickerCloses(show);
    callOff();
    vi.advanceTimersByTime(timing.pickerCoversBox * 2);
    expect(show).not.toHaveBeenCalled();
  });

  it("on Android, waits for the return however long the library is open, then for a cancel to land", () => {
    on("android");
    oncePickerCloses(show);
    hear!("background");
    vi.advanceTimersByTime(60_000);
    expect(show).not.toHaveBeenCalled();
    hear!("active");
    vi.advanceTimersByTime(timing.pickerAnswers - 1);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledOnce();
  });

  it("on Android, never shows for a cancel, which answers as the app returns", () => {
    on("android");
    const callOff = oncePickerCloses(show);
    hear!("background");
    hear!("active");
    callOff();
    vi.advanceTimersByTime(timing.pickerAnswers * 2);
    expect(show).not.toHaveBeenCalled();
    expect(removed).toHaveBeenCalledOnce();
  });
});
