import { useEffect, useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Profile › Hours › Study on the phone (#7438): a session starts, pauses
 * when the app leaves, resumes when it comes back, and ends on End and its
 * confirm; the zone picker picks; the primer comes before the first Start;
 * a refusal says why and withdraws Start. The state machine itself is
 * `useStudySession`'s, proven in depth by `lib/study/study-screen.spec.tsx`
 * on today's screen; this proves the new tree draws it.
 */
const state = vi.hoisted(() => ({
  zones: [] as unknown[],
  sessions: [] as unknown[],
  api: {
    start: vi.fn(),
    heartbeat: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
  },
  refetchSessions: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({
    data: { enabled_modules: { hours: true } },
    refetch: vi.fn(),
  }),
  usePermissionList: () => [],
  useGeofences: () => ({
    data: state.zones,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useStudySessions: () => ({
    data: state.sessions,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: state.refetchSessions,
  }),
  useStartStudySession: () => ({ mutateAsync: state.api.start }),
  useStudyHeartbeat: () => ({ mutateAsync: state.api.heartbeat }),
  usePauseStudySession: () => ({ mutateAsync: state.api.pause }),
  useResumeStudySession: () => ({ mutateAsync: state.api.resume }),
  useStopStudySession: () => ({ mutateAsync: state.api.stop }),
}));
vi.mock("@/lib/location", () => ({
  readForegroundPermission: vi.fn(),
  requestForegroundPermission: vi.fn(),
  readForegroundFix: vi.fn(),
  latLngOf: (fix: { lat: number; lng: number }) => ({
    lat: fix.lat,
    lng: fix.lng,
  }),
}));
vi.mock("@/lib/notifications/study-pause", () => ({
  notifyStudyPaused: vi.fn().mockResolvedValue(undefined),
  clearStudyPausedNotification: vi.fn().mockResolvedValue(undefined),
}));

import { AppState } from "react-native";
import { startErrorCopy } from "@repo/hooks/study/errors";
import { SUBSCRIPTION_REFUSAL_COPY } from "@/lib/subscription-refusal";
import { STUDY_REFUSALS } from "@/lib/study/refusals";
import {
  readForegroundFix,
  readForegroundPermission,
  requestForegroundPermission,
} from "@/lib/location";
import { notifyStudyPaused } from "@/lib/notifications/study-pause";
import { StudyPanel, useProfileStudy } from "@/frapp/profile/study-panel";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const LIBRARY = { id: "zone-1", name: "Main library", is_active: true };
const COMMONS = { id: "zone-2", name: "Commons", is_active: true };

const row = (overrides: Record<string, unknown>) => ({
  id: "session-1",
  geofence_id: "zone-1",
  status: "ACTIVE",
  start_time: "2026-12-09T12:00:00Z",
  end_time: null,
  last_heartbeat_at: "2026-12-09T12:00:00Z",
  paused_at: null,
  total_foreground_minutes: 0,
  points_awarded: false,
  ...overrides,
});
const LIVE = row({});

/** What the 403 a chapter that never finished checkout gets looks like. */
const REFUSED = {
  statusCode: 403,
  error: "Forbidden",
  message:
    "Chapter subscription is not active; complete checkout to use this feature.",
  requestId: "req_refused",
};

/**
 * The Profile screen's part, cut down: it holds the session
 * (`useProfileStudy`) and draws the panel only while Study is shown.
 */
const panel: { show: (shown: boolean) => void } = { show: () => undefined };
function Host() {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    panel.show = setShown;
  }, []);
  const { study, primer } = useProfileStudy({ shown });
  return (
    <>
      {shown ? <StudyPanel study={study} /> : null}
      {primer}
    </>
  );
}

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <Host />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const labelled = (label: string) =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      typeof node.props.onPress === "function" &&
      node.props.accessibilityLabel === label,
  );
const press = async (label: string) => {
  const [node] = labelled(label);
  if (!node) throw new Error(`No "${label}" on screen`);
  await act(async () => node.props.onPress({ nativeEvent: {} }));
};
const startButton = () => labelled("Start studying")[0]!;

/** The listener the panel registered last with the mocked `AppState`. */
const appState = (next: string) => {
  const calls = vi.mocked(AppState.addEventListener).mock.calls as unknown[][];
  const listener = calls[calls.length - 1]![1] as (state: string) => void;
  return act(async () => listener(next));
};

beforeEach(() => {
  vi.clearAllMocks();
  // Only the clock is faked, so promises and the sheets' timers run as usual.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T12:06:00Z"));
  state.zones = [LIBRARY];
  state.sessions = [];
  state.refetchSessions.mockImplementation(async () => ({
    data: state.sessions,
  }));
  vi.mocked(readForegroundPermission).mockResolvedValue({
    granted: true,
    canAskAgain: true,
  } as never);
  vi.mocked(requestForegroundPermission).mockResolvedValue({
    granted: true,
    canAskAgain: true,
  } as never);
  vi.mocked(readForegroundFix).mockResolvedValue({
    lat: 42.73,
    lng: -73.68,
  } as never);
});

afterEach(() => {
  act(() => tree?.unmount());
  vi.useRealTimers();
  tree = undefined;
});

describe("StudyPanel: a session start to finish", () => {
  it("starts, pauses when the app leaves, resumes on return, and ends on End", async () => {
    state.api.start.mockResolvedValue(LIVE);
    state.api.pause.mockResolvedValue(
      row({ paused_at: "2026-12-09T12:05:00Z" }),
    );
    state.api.resume.mockResolvedValue(
      row({
        total_foreground_minutes: 5,
        last_heartbeat_at: "2026-12-09T12:06:00Z",
      }),
    );
    state.api.stop.mockResolvedValue(
      row({ status: "COMPLETED", total_foreground_minutes: 5 }),
    );
    await draw();
    expect(text()).toContain("Main library");

    await press("Start studying");
    expect(state.api.start).toHaveBeenCalledWith({
      geofence_id: "zone-1",
      lat: 42.73,
      lng: -73.68,
    });
    expect(text()).toContain("Inside the zone");
    expect(labelled("End session")).toHaveLength(1);

    // Leaving the app is the pause; the server's answer is what shows.
    await appState("background");
    expect(state.api.pause).toHaveBeenCalledTimes(1);
    expect(notifyStudyPaused).toHaveBeenCalled();
    expect(text()).toContain("Paused");

    // Coming back resumes with a fresh fix.
    await appState("active");
    expect(state.api.resume).toHaveBeenCalledWith({
      lat: 42.73,
      lng: -73.68,
    });
    expect(text()).toContain("Inside the zone");
    // Credited time, from the server's watermark: five banked minutes.
    expect(text()).toContain("5:00");
    expect(text()).not.toContain("Location unconfirmed");

    // End asks first, and the safe answer keeps the session.
    await press("End session");
    expect(text()).toContain("End this session?");
    await press("Keep studying");
    expect(state.api.stop).not.toHaveBeenCalled();

    await press("End session");
    const [, confirm] = labelled("End session");
    await act(async () => confirm!.props.onPress({ nativeEvent: {} }));
    expect(state.api.stop).toHaveBeenCalledTimes(1);
    expect(text()).toContain("Session ended.");
    expect(labelled("Start studying")).toHaveLength(1);
  });

  it("explains the zone check before the system asks, on the first Start", async () => {
    vi.mocked(readForegroundPermission).mockResolvedValue({
      granted: false,
      canAskAgain: true,
    } as never);
    state.api.start.mockResolvedValue(LIVE);
    await draw();

    await press("Start studying");
    expect(state.api.start).not.toHaveBeenCalled();
    expect(requestForegroundPermission).not.toHaveBeenCalled();
    expect(text()).toContain("Location check");

    await press("Continue");
    expect(requestForegroundPermission).toHaveBeenCalledTimes(1);
    expect(state.api.start).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain("Location check");
  });
});

describe("StudyPanel: the session outlives the panel", () => {
  it("keeps the running session, its pause and its resume while another tab is up", async () => {
    state.api.start.mockResolvedValue(LIVE);
    state.api.pause.mockResolvedValue(
      row({ paused_at: "2026-12-09T12:05:00Z" }),
    );
    state.api.resume.mockResolvedValue(
      row({
        total_foreground_minutes: 5,
        last_heartbeat_at: "2026-12-09T12:06:00Z",
      }),
    );
    await draw();
    await press("Start studying");
    expect(labelled("End session")).toHaveLength(1);
    const listeners = vi.mocked(AppState.addEventListener).mock.calls.length;

    // A tap on another tab: the panel goes, the session doesn't.
    await act(async () => panel.show(false));
    expect(labelled("End session")).toHaveLength(0);
    // Not remounted: the hook registered no fresh AppState listener.
    expect(vi.mocked(AppState.addEventListener).mock.calls.length).toBe(
      listeners,
    );
    await appState("background");
    expect(state.api.pause).toHaveBeenCalledTimes(1);
    await appState("active");
    expect(state.api.resume).toHaveBeenCalledTimes(1);

    // Back on Study, the same session, though the server's list is empty:
    // a remounted hook would have nothing to adopt and offer Start.
    await act(async () => panel.show(true));
    expect(labelled("End session")).toHaveLength(1);
    expect(labelled("Start studying")).toHaveLength(0);
    expect(text()).toContain("5:00");
  });
});

describe("StudyPanel: the zone picker", () => {
  it("lists every zone and starts in the one picked", async () => {
    state.zones = [LIBRARY, COMMONS];
    state.api.start.mockResolvedValue(LIVE);
    await draw();

    // Zones come sorted by name, so Commons is offered first.
    await press("Study zone, Commons");
    // The picker's rows, each with what the zone pays.
    const options = tree!.root.findAll(
      (node) => node.props.accessibilityRole === "radio",
    );
    expect(options.length).toBeGreaterThanOrEqual(2);
    const library = options.find((node) =>
      String(node.props.accessibilityLabel).startsWith("Main library"),
    )!;
    await act(async () => library.props.onPress());

    expect(labelled("Study zone, Main library")).toHaveLength(1);
    await press("Start studying");
    expect(state.api.start).toHaveBeenCalledWith(
      expect.objectContaining({ geofence_id: "zone-1" }),
    );
  });
});

describe("StudyPanel: a refusal", () => {
  it("says in an error toast a failure that doesn't hold Start back", async () => {
    state.api.start.mockRejectedValue(new TypeError("Failed to fetch"));
    await draw();
    await press("Start studying");
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error" }),
    );
    expect(startButton().props.accessibilityState.disabled).toBe(false);
  });

  it("says why, and withdraws Start", async () => {
    state.api.start.mockRejectedValue(REFUSED);
    await draw();
    expect(startButton().props.accessibilityState.disabled).toBe(false);

    await press("Start studying");
    expect(startErrorCopy(REFUSED, STUDY_REFUSALS)).toContain(
      SUBSCRIPTION_REFUSAL_COPY.study,
    );
    // It holds Start back, so it stays under the button, not in a toast that
    // can be closed (#8544).
    expect(text()).toContain(startErrorCopy(REFUSED, STUDY_REFUSALS));
    expect(said.toast).not.toHaveBeenCalled();
    // The server's own words are a purchase instruction.
    expect(text()).not.toContain(REFUSED.message);
    expect(startButton().props.accessibilityState.disabled).toBe(true);

    // A second press says why again, and sends nothing.
    await press("Start studying");
    expect(state.api.start).toHaveBeenCalledTimes(1);
  });
});

describe("StudyPanel: recent sessions", () => {
  it("lists them with no symbol, but for one that credited nothing", async () => {
    state.sessions = [
      row({
        id: "s-done",
        status: "COMPLETED",
        end_time: "2026-12-08T13:30:00Z",
        start_time: "2026-12-08T12:00:00Z",
        total_foreground_minutes: 90,
      }),
      // Closed in the background: it keeps its points, so no symbol.
      row({
        id: "s-background",
        status: "PAUSED_EXPIRED",
        end_time: "2026-12-07T15:20:00Z",
        start_time: "2026-12-07T15:00:00Z",
        total_foreground_minutes: 20,
      }),
      row({
        id: "s-early",
        status: "EXPIRED",
        end_time: "2026-12-07T12:40:00Z",
        start_time: "2026-12-07T12:00:00Z",
        total_foreground_minutes: 40,
      }),
    ];
    await draw();
    expect(text()).toContain("1h 30m");
    expect(text()).toContain("40m");
    const symbols = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Ended early"),
    );
    expect(symbols).toHaveLength(1);
    expect(symbols[0]!.props.accessibilityLabel).toBe(
      "Ended early. No points · You left the study zone, or the app stopped reporting",
    );
  });
});
