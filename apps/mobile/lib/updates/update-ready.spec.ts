/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  updates: {
    isEnabled: true,
    isEmergencyLaunch: false,
    useUpdates: vi.fn(() => ({
      isUpdatePending: true,
      downloadedUpdate: { updateId: "ABC-123" } as
        { updateId: string } | undefined,
    })),
    reloadAsync: vi.fn(async () => {}),
  },
  keyboardVisible: false,
  keyboard: new Map<string, () => void>(),
  busy: false,
  captureException: vi.fn(),
}));

vi.mock("expo-updates", () => state.updates);
vi.mock("react-native", () => ({
  Image: { resolveAssetSource: () => null },
  Keyboard: {
    isVisible: () => state.keyboardVisible,
    addListener: (event: string, listener: () => void) => {
      state.keyboard.set(event, listener);
      return { remove: () => state.keyboard.delete(event) };
    },
  },
}));
vi.mock("@sentry/react-native", () => ({
  captureException: state.captureException,
}));
vi.mock("@/lib/minutes/recorder/session", () => ({
  isMeetingRecorderBusy: () => state.busy,
  useMeetingRecorder: () => ({ state: { phase: "idle" }, recorder: null }),
}));

import { trackUpload } from "@/lib/uploads-in-flight";
import {
  resetRestartToUpdateForTests,
  showsRestartToUpdate,
  useRestartToUpdate,
  waitingUpdateKey,
  type RestartToUpdateFacts,
} from "./update-ready";

const READY: RestartToUpdateFacts = {
  enabled: true,
  pending: true,
  waiting: "abc-123",
  dismissed: null,
  restarting: false,
  recording: false,
  uploading: false,
  typing: false,
};

describe("showsRestartToUpdate", () => {
  it("offers it once an update has downloaded and nothing is in the way", () => {
    expect(showsRestartToUpdate(READY)).toBe(true);
  });

  it.each<[string, Partial<RestartToUpdateFacts>]>([
    [
      "expo-updates is off (development, Expo Go, an emergency launch)",
      { enabled: false },
    ],
    ["nothing has downloaded", { pending: false }],
    ["the member dismissed it for this update", { dismissed: "abc-123" }],
    ["a restart has started", { restarting: true }],
    ["a meeting is recording", { recording: true }],
    ["a file is uploading", { uploading: true }],
    ["the keyboard is up", { typing: true }],
  ])("not while %s", (_, facts) => {
    expect(showsRestartToUpdate({ ...READY, ...facts })).toBe(false);
  });

  it("comes back for a newer update after a dismiss", () => {
    expect(
      showsRestartToUpdate({
        ...READY,
        dismissed: "abc-123",
        waiting: "def-456",
      }),
    ).toBe(true);
  });

  it("names a roll-back directive, which downloads no update of its own", () => {
    expect(waitingUpdateKey(undefined)).toBe("embedded");
    expect(waitingUpdateKey("ABC-123")).toBe("abc-123");
  });
});

describe("useRestartToUpdate", () => {
  beforeEach(() => {
    resetRestartToUpdateForTests();
    state.keyboardVisible = false;
    state.busy = false;
    state.updates.isEnabled = true;
    state.updates.isEmergencyLaunch = false;
    state.updates.useUpdates.mockReturnValue({
      isUpdatePending: true,
      downloadedUpdate: { updateId: "ABC-123" },
    });
    state.updates.reloadAsync.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("restarts into the update behind the launch screen", () => {
    const { result } = renderHook(() => useRestartToUpdate());
    expect(result.current.shown).toBe(true);
    act(() => result.current.restart());
    expect(state.updates.reloadAsync).toHaveBeenCalledTimes(1);
    expect(state.updates.reloadAsync.mock.calls[0]).toEqual([
      {
        reloadScreenOptions: expect.objectContaining({
          spinner: { enabled: false },
        }),
      },
    ]);
    // Gone at once, so a second press can't restart twice.
    expect(result.current.shown).toBe(false);
    act(() => result.current.restart());
    expect(state.updates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it("offers it again, and reports, when the restart fails", async () => {
    state.updates.reloadAsync.mockRejectedValueOnce(new Error("no"));
    const { result } = renderHook(() => useRestartToUpdate());
    await act(async () => result.current.restart());
    expect(result.current.shown).toBe(true);
    expect(state.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ fingerprint: ["expo-updates", "restart"] }),
    );
  });

  it("stays dismissed for that update in every pill, until a newer one downloads", () => {
    const first = renderHook(() => useRestartToUpdate());
    const second = renderHook(() => useRestartToUpdate());
    act(() => first.result.current.dismiss());
    expect(first.result.current.shown).toBe(false);
    expect(second.result.current.shown).toBe(false);

    state.updates.useUpdates.mockReturnValue({
      isUpdatePending: true,
      downloadedUpdate: { updateId: "DEF-456" },
    });
    first.rerender();
    expect(first.result.current.shown).toBe(true);
  });

  it("offers nothing until an update has downloaded", () => {
    state.updates.useUpdates.mockReturnValue({
      isUpdatePending: false,
      downloadedUpdate: undefined,
    });
    const { result } = renderHook(() => useRestartToUpdate());
    expect(result.current.shown).toBe(false);
  });

  it("is not offered while a meeting records", () => {
    state.busy = true;
    const { result } = renderHook(() => useRestartToUpdate());
    expect(result.current.shown).toBe(false);
  });

  it("is never offered in an emergency launch", () => {
    state.updates.isEmergencyLaunch = true;
    const { result } = renderHook(() => useRestartToUpdate());
    expect(result.current.shown).toBe(false);
  });

  it("steps aside while the keyboard is up", () => {
    const { result } = renderHook(() => useRestartToUpdate());
    // iOS says so as the keyboard starts to move.
    act(() => state.keyboard.get("keyboardWillShow")!());
    expect(result.current.shown).toBe(false);
    act(() => state.keyboard.get("keyboardDidHide")!());
    expect(result.current.shown).toBe(true);
  });

  it("steps aside while a file uploads, and won't restart under one", async () => {
    const { result } = renderHook(() => useRestartToUpdate());
    let finish!: () => void;
    let upload!: Promise<void>;
    act(() => {
      upload = trackUpload(
        () => new Promise<void>((resolve) => (finish = resolve)),
      );
    });
    expect(result.current.shown).toBe(false);
    act(() => result.current.restart());
    expect(state.updates.reloadAsync).not.toHaveBeenCalled();
    await act(async () => {
      finish();
      await upload;
    });
    expect(result.current.shown).toBe(true);
  });

  it("won't restart while a meeting records", () => {
    const { result } = renderHook(() => useRestartToUpdate());
    state.busy = true;
    act(() => result.current.restart());
    expect(state.updates.reloadAsync).not.toHaveBeenCalled();
  });
});
