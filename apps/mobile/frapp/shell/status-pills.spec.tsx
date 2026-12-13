/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import {
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import {
  CONNECTION_DISMISS_HINT,
  CONTROL_WORDS,
  PRESIDENCY_CLAIM_WORDS,
  RESTART_TO_UPDATE_WORDS,
} from "@repo/validation";
import type { RecorderState } from "@/lib/minutes/recorder/machine";
import { INDICATOR_REAPPEAR_AFTER_MS } from "@/lib/connection/use-indicator-dismissal";

const session = vi.hoisted(() => ({
  state: { phase: "idle", refusal: null } as unknown,
}));
vi.mock("@/lib/minutes/recorder/session", () => ({
  useMeetingRecorder: () => ({ state: session.state, recorder: null }),
}));
const connection = vi.hoisted(() => ({ state: "ONLINE" }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ state: connection.state }),
}));
// The rule is `update-ready.spec.ts`'s; here only whether it is drawn.
const update = vi.hoisted(() => ({
  shown: false,
  restart: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("@/lib/updates/update-ready", () => ({
  useRestartToUpdate: () => update,
}));
// Who may claim a vacant presidency, a failed read and the refusals' words
// are `@repo/hooks/presidency-claim.spec.tsx`'s; here only the pill.
const presidency = vi.hoisted(() => ({
  needsPresident: false,
  eligible: false,
  line: null as string | null,
  pending: false,
  claim: vi.fn(),
}));
vi.mock("@repo/hooks/presidency-claim", () => ({
  usePresidencyClaim: () => presidency,
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toast,
}));
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { StatusPills } from "@/frapp/shell/status-pills";
import { Menu } from "@/frapp/ui/menu";
import { FrappUi } from "@/frapp/ui/provider";
import { Sheet } from "@/frapp/ui/sheet";
import { screenText } from "@/test/screen-text";

const RECORDING: RecorderState = {
  phase: "recording",
  subject: { meetingId: "m1", eventName: "Chapter meeting", maxSeconds: 7200 },
  seconds: 3723,
  paused: null,
};

/**
 * The new tree's two pills over every new screen (#6447): the connection
 * and the recording, by the rules today's pills read (`connectionIndicator`,
 * `recordingBarView`), which hold their words in their own specs.
 */
describe("the new Frapp's status pills", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    session.state = { phase: "idle", refusal: null };
    connection.state = "ONLINE";
    update.shown = false;
    presidency.needsPresident = false;
    presidency.eligible = false;
    presidency.line = null;
    vi.mocked(usePathname).mockReturnValue("/x/chat");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(usePathname).mockReturnValue("/");
    vi.useRealTimers();
  });

  const draw = () => {
    act(() => {
      tree = create(<StatusPills />);
    });
    return tree!;
  };
  /** Each pill's own press: the connection's label, the recording. */
  const pills = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel !== CONTROL_WORDS.dismiss,
    );
  const dismissButtons = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === CONTROL_WORDS.dismiss,
    );
  const liveRegions = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLiveRegion === "polite",
    );

  it("draws nothing while the connection is fine and nothing records", () => {
    expect(draw().toJSON()).toBeNull();
  });

  it("says the connection's state short, and the whole sentence on a press", () => {
    connection.state = "OFFLINE";
    draw();
    const [pill] = pills();
    expect(screenText(tree!)).toBe("Offline");
    // A screen reader hears the whole sentence, and when it changes.
    expect(pill!.props.accessibilityLabel).toBe(
      "You're offline. Showing cached data.",
    );
    expect(pill!.props.accessibilityState).toEqual({ expanded: false });
    expect(liveRegions()).toHaveLength(1);
    expect(liveRegions()[0]!.props.accessibilityRole).toBe("alert");

    act(() => pills()[0]!.props.onPress());
    expect(screenText(tree!)).toBe("You're offline. Showing cached data.");
    expect(pills()[0]!.props.accessibilityState).toEqual({ expanded: true });
    act(() => pills()[0]!.props.onPress());
    expect(screenText(tree!)).toBe("Offline");
  });

  it("says a meeting is recording, and opens its recording screen", () => {
    session.state = RECORDING;
    draw();
    expect(screenText(tree!)).toContain("Recording");
    act(() => pills()[0]!.props.onPress());
    expect(vi.mocked(router.push).mock.calls).toEqual([
      ["/x/recording?meeting=m1"],
    ]);
  });

  it.each([
    ["held on the phone", { phase: "kept", reason: "stopped", message: null }],
    ["uploading", { phase: "uploading", sent: 0, total: 100 }],
  ])(
    "opens the new recording screen for a recording %s, never today's minutes (#7569)",
    (_, phase) => {
      session.state = {
        subject: RECORDING.subject,
        seconds: 3723,
        bytes: 1024,
        ...phase,
      } as unknown as RecorderState;
      draw();
      act(() => pills()[0]!.props.onPress());
      expect(vi.mocked(router.push).mock.calls).toEqual([
        ["/x/recording?meeting=m1"],
      ]);
    },
  );

  it("steps aside on that meeting's recording screen, and on no other's", () => {
    session.state = RECORDING;
    vi.mocked(usePathname).mockReturnValue("/x/recording");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ meeting: "m1" });
    expect(draw().toJSON()).toBeNull();
    act(() => tree?.unmount());
    vi.mocked(useGlobalSearchParams).mockReturnValue({ meeting: "m2" });
    expect(draw().toJSON()).not.toBeNull();
  });

  it("steps aside on that meeting's own minutes, and on no other's", () => {
    session.state = RECORDING;
    vi.mocked(usePathname).mockReturnValue("/minutes-details");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "m1" });
    expect(draw().toJSON()).toBeNull();
    act(() => tree?.unmount());
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "m2" });
    expect(draw().toJSON()).not.toBeNull();
  });

  it("draws both when both have something to say", () => {
    session.state = RECORDING;
    connection.state = "OFFLINE";
    draw();
    expect(pills()).toHaveLength(2);
  });

  it("lets the connection pill be dismissed, and brings it back after 30 seconds", () => {
    vi.useFakeTimers();
    connection.state = "OFFLINE";
    draw();
    const [dismiss] = dismissButtons();
    expect(dismiss!.props.accessibilityHint).toBe(CONNECTION_DISMISS_HINT);
    act(() => dismiss!.props.onPress());
    // Unmounted, not hidden: a screen reader can't reach it either.
    expect(tree!.toJSON()).toBeNull();
    expect(liveRegions()).toHaveLength(0);

    act(() => vi.advanceTimersByTime(INDICATOR_REAPPEAR_AFTER_MS - 1));
    expect(tree!.toJSON()).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screenText(tree!)).toBe("Offline");
  });

  it("shows a dismissed pill again at once when it has something new to say", () => {
    vi.useFakeTimers();
    connection.state = "OFFLINE";
    draw();
    act(() => dismissButtons()[0]!.props.onPress());
    expect(tree!.toJSON()).toBeNull();
    connection.state = "DEGRADED";
    act(() => tree!.update(<StatusPills />));
    expect(screenText(tree!)).toBe("Slow connection");
  });

  it("offers Restart to update once one has downloaded, in the desktop app's words", () => {
    update.shown = true;
    draw();
    expect(screenText(tree!)).toBe(RESTART_TO_UPDATE_WORDS.restart);
    const [pill] = pills();
    expect(pill!.props.accessibilityHint).toBe(
      RESTART_TO_UPDATE_WORDS.restartHint,
    );
    act(() => pill!.props.onPress());
    expect(update.restart).toHaveBeenCalledTimes(1);
    const [dismiss] = dismissButtons();
    expect(dismiss!.props.accessibilityHint).toBe(
      RESTART_TO_UPDATE_WORDS.dismissHint,
    );
    act(() => dismiss!.props.onPress());
    expect(update.dismiss).toHaveBeenCalledTimes(1);
  });

  it("draws Restart to update after the connection and the recording", () => {
    update.shown = true;
    session.state = RECORDING;
    connection.state = "OFFLINE";
    draw();
    const labels = pills().map((pill) => pill.props.accessibilityLabel);
    expect(labels).toHaveLength(3);
    expect(labels[2]).toBe(RESTART_TO_UPDATE_WORDS.restart);
  });

  it("offers a vacant presidency to the officer who may claim it, and asks first (#7517)", async () => {
    presidency.needsPresident = true;
    presidency.eligible = true;
    presidency.line =
      "As the highest-ranked remaining officer (Vice President), you can claim the presidency now.";
    presidency.claim.mockResolvedValue({
      ok: true,
      line: PRESIDENCY_CLAIM_WORDS.claimed,
    });
    act(() => {
      tree = create(
        <FrappUi over={<StatusPills />}>
          <Text>The screen</Text>
        </FrappUi>,
      );
    });
    const pill = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === PRESIDENCY_CLAIM_WORDS.title,
    );
    act(() => pill.props.onPress());
    expect(presidency.claim).not.toHaveBeenCalled();
    // The sheet says who can claim it, then web's confirm.
    const text = screenText(tree!);
    expect(text).toContain(PRESIDENCY_CLAIM_WORDS.confirmTitle);
    expect(text).toContain("(Vice President)");
    expect(text).toContain(PRESIDENCY_CLAIM_WORDS.confirmBody);
    const claim = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === PRESIDENCY_CLAIM_WORDS.claim,
    );
    await act(async () => {
      claim.props.onPress();
    });
    expect(presidency.claim).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith({
      line: PRESIDENCY_CLAIM_WORDS.claimed,
    });
  });

  it("shows no presidency pill to a member who can't claim it, or on a failed read", () => {
    presidency.needsPresident = true;
    presidency.line = PRESIDENCY_CLAIM_WORDS.onlyRole("Vice President");
    expect(draw().toJSON()).toBeNull();
    act(() => tree!.unmount());
    presidency.line = PRESIDENCY_CLAIM_WORDS.checkFailed;
    expect(draw().toJSON()).toBeNull();
  });

  it("gives the recording pill no dismiss: it shows for as long as it records", () => {
    session.state = RECORDING;
    draw();
    expect(dismissButtons()).toHaveLength(0);
  });

  describe("over an open sheet or menu", () => {
    /** Every node above `node`, nearest first. */
    const ancestors = (node: ReactTestInstance) => {
      const up: ReactTestInstance[] = [];
      for (let at = node.parent; at; at = at.parent) up.push(at);
      return up;
    };
    const hiddenFromReader = (node: ReactTestInstance) =>
      ancestors(node).some(
        (above) =>
          above.props.accessibilityElementsHidden === true ||
          above.props.importantForAccessibility === "no-hide-descendants",
      );
    /** The host's own children, in drawing order. */
    const drawn = () => {
      const screen = tree!.root.findByProps({ testID: "layer-host-screen" });
      return screen.parent!.children as ReactTestInstance[];
    };

    const drawIn = (layer: React.ReactNode) => {
      session.state = RECORDING;
      connection.state = "OFFLINE";
      act(() => {
        tree = create(
          <FrappUi over={<StatusPills />}>
            <Text>The screen</Text>
            {layer}
          </FrappUi>,
        );
      });
    };

    const expectOverTheLayer = () => {
      // The screen under the layer is hidden from a screen reader; the pills
      // are not, and draw after the layer.
      const screen = tree!.root.findByProps({ testID: "layer-host-screen" });
      expect(screen.props.accessibilityElementsHidden).toBe(true);
      const over = tree!.root.findByProps({ testID: "over" });
      // Seen and heard, but not pressed: the layer's own controls keep their
      // taps, and nothing opens over a layer still open underneath.
      expect(over.props.pointerEvents).toBe("none");
      const inOver = over.findAll(
        (node) => (node.type as unknown) === "Pressable",
      );
      // The connection's label, its Dismiss, and the recording.
      expect(inOver).toHaveLength(3);
      for (const pressable of inOver) {
        expect(hiddenFromReader(pressable)).toBe(false);
      }
      const order = drawn().map((node) => node.props.testID);
      expect(order).toEqual(["layer-host-screen", "layer", "over"]);
    };

    it("takes touches again once no layer is up", () => {
      drawIn(null);
      expect(
        tree!.root.findByProps({ testID: "over" }).props.pointerEvents,
      ).toBe("box-none");
    });

    it("stays drawn and reachable over a sheet", () => {
      drawIn(
        <Sheet open onClose={vi.fn()} label="New">
          <Text>In the sheet</Text>
        </Sheet>,
      );
      expectOverTheLayer();
    });

    it("stays drawn and reachable over a menu", () => {
      drawIn(
        <Menu
          at={{ x: 10, y: 10 }}
          entries={[{ label: "Copy", icon: "close", onSelect: vi.fn() }]}
          onClose={vi.fn()}
        />,
      );
      expectOverTheLayer();
    });
  });
});
