import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  busy: false,
  signal: null as null | ((signal: { kind: string }) => void),
  hold: null as null | {
    busy: () => boolean;
    onChange: (held: boolean) => void;
  },
  freed: vi.fn(),
  stopped: vi.fn(),
  load: vi.fn(),
  open: vi.fn(),
  runtime: [] as (object | null)[],
  bind: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@repo/hooks", () => ({ useActiveChapterId: () => "c1" }));
vi.mock("@/lib/auth/use-frapp-user", () => ({
  useFrappUser: () => ({ userId: "u1" }),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("@/lib/providers/analytics-provider", async () => ({
  AnalyticsContext: (await import("react")).createContext(null),
}));
vi.mock("@repo/hooks/recorder-session", () => ({
  bindMeetingRecorder: state.bind,
  isMeetingRecorderBusy: () => state.busy,
  useMeetingRecorderBusy: () => state.busy,
  useMeetingRecorder: () => ({ recorder: SESSION }),
}));
const SESSION = {
  onSignal: (listener: NonNullable<typeof state.signal>) => {
    state.signal = listener;
    return () => undefined;
  },
};
vi.mock("@repo/hooks/recorder-runtime", () => ({
  useRecorderRuntime: ({ device }: { device: () => object | null }) => {
    state.runtime.push(device());
  },
}));
vi.mock("@/frapp/recorder/browser-recorder", () => ({
  browserRecorder: {},
  browserRecorderStore: "store",
  loadBrowserDevice: state.load,
}));
vi.mock("@/frapp/recorder/tab-hold", () => ({
  holdRecorder: (hold: NonNullable<typeof state.hold>) => {
    state.hold = hold;
    return { freed: state.freed, stop: state.stopped };
  },
}));
vi.mock("@repo/ui/web/toast", () => ({ toast: state.toast }));

import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import RecorderRunner from "./recorder-runner";

/** The browser's recorder over every page (#8011). */
const DEVICE = { a: "device" };
/** Mounted, with the recorder's code loaded. */
const run = async () => {
  const view = render(<RecorderRunner />);
  await act(async () => {});
  return view;
};
const leaves = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented ? "asks" : "goes";
};

beforeEach(() => {
  vi.clearAllMocks();
  state.busy = false;
  state.runtime = [];
  state.hold = null;
  state.load.mockResolvedValue(state.open);
  state.open.mockResolvedValue(DEVICE);
});
afterEach(cleanup);

describe("the recorder this window runs", () => {
  it("has a microphone only while this tab holds the recorder", async () => {
    await run();
    expect(state.runtime.at(-1)).toBeNull();
    await act(async () => state.hold!.onChange(true));
    expect(state.runtime.at(-1)).toBe(DEVICE);
    await act(async () => state.hold!.onChange(false));
    expect(state.runtime.at(-1)).toBeNull();
  });

  it("opens none that came too late, or that the browser refuses", async () => {
    let opened!: (device: object) => void;
    state.open.mockReturnValueOnce(
      new Promise((resolve) => {
        opened = resolve;
      }),
    );
    await run();
    await act(async () => {
      state.hold!.onChange(true);
      state.hold!.onChange(false);
      opened(DEVICE);
    });
    expect(state.runtime.at(-1)).toBeNull();
    state.open.mockRejectedValueOnce(new Error("Storage is blocked."));
    await act(async () => state.hold!.onChange(true));
    expect(state.runtime.at(-1)).toBeNull();
  });

  it("asks before the tab closes on a recording, and never otherwise", () => {
    const { rerender } = render(<RecorderRunner />);
    expect(leaves()).toBe("goes");
    state.busy = true;
    rerender(<RecorderRunner />);
    expect(leaves()).toBe("asks");
    // One kept here is on the disk: closing loses nothing.
    state.busy = false;
    rerender(<RecorderRunner />);
    expect(leaves()).toBe("goes");
  });

  it("tells the other tabs once it is done", async () => {
    state.busy = true;
    const { rerender } = await run();
    expect(state.freed).not.toHaveBeenCalled();
    state.busy = false;
    rerender(<RecorderRunner />);
    expect(state.freed).toHaveBeenCalled();
  });

  it("says when it is recording again, on whatever page", () => {
    render(<RecorderRunner />);
    act(() => state.signal!({ kind: "again" }));
    expect(state.toast).toHaveBeenCalledWith({
      line: RECORDING_SCREEN_WORDS.recordingAgain,
    });
  });

  // A tab handed the recorder offline with nothing loaded held it and showed
  // none of what the other tab had kept (found by hand, #8011).
  it("asks for the recorder only once it could open it, trying again online", async () => {
    state.load.mockRejectedValueOnce(new Error("Loading chunk failed."));
    await run();
    expect(state.hold).toBeNull();
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(state.hold).not.toBeNull();
    const first = state.hold;
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(state.hold).toBe(first);
  });

  it("closes and keeps the recording when the member signs out", async () => {
    (await run()).unmount();
    expect(state.stopped).toHaveBeenCalled();
    expect(state.bind).toHaveBeenCalledWith(null, null, "store");
  });
});
