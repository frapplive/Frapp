/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Text } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";
import {
  CONTROL_WORDS,
  PRESIDENCY_CLAIM_WORDS,
  RESTART_TO_UPDATE_WORDS,
} from "@repo/validation";
import type { RecorderState } from "@repo/hooks/recorder-machine";

const session = vi.hoisted(() => ({
  state: { phase: "idle", refusal: null } as unknown,
}));
vi.mock("@repo/hooks/recorder-session", () => ({
  useMeetingRecorder: () => ({ state: session.state, recorder: null }),
}));
// A store, as the real one is, so a change redraws whatever reads it.
const connection = vi.hoisted(() => ({
  state: "ONLINE",
  listeners: new Set<() => void>(),
  set(state: string) {
    connection.state = state;
    connection.listeners.forEach((listener) => listener());
  },
}));
vi.mock("@/lib/connection/use-connection", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (listener: () => void) => {
    connection.listeners.add(listener);
    return () => connection.listeners.delete(listener);
  };
  return {
    useConnection: () => ({
      state: useSyncExternalStore(subscribe, () => connection.state),
    }),
  };
});
const transport = vi.hoisted(() => ({ now: null as string | null }));
vi.mock("@repo/hooks/open-chat-transport", () => ({
  useOpenChatTransport: () => transport.now,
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
// are `@repo/hooks/presidency-claim.spec.tsx`'s; here only the mark.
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
// The bar's own words and Exit are `role-preview-bar.spec.tsx`'s; here only
// that a preview moves the mark from the header to under the bar.
const preview = vi.hoisted(() => ({ now: null as unknown }));
vi.mock("@/lib/role-preview-store", () => ({
  useRolePreview: () => preview.now,
}));
vi.mock("@/frapp/shell/role-preview-bar", () => ({
  RolePreviewBar: () => null,
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toast,
  errorToast: (said: object) => toast({ ...said, tone: "error" }),
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { StatusLayer, StatusMarksProvider } from "@/frapp/shell/status-marks";
import { color } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Glass } from "@repo/ui/phone/glass";
import { Header, SpokenTitle } from "@/frapp/ui/header";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { StatusMark } from "@/frapp/ui/status-mark";
import { TopName } from "@repo/ui/phone/top-name";
import { fakeScreen } from "@/test/fake-screen";
import { screenText } from "@/test/screen-text";
import { flatStyle } from "@/test/flat-style";

const RECORDING: RecorderState = {
  phase: "recording",
  subject: {
    meetingId: "m1",
    eventId: "e1",
    eventName: "Chapter meeting",
    maxSeconds: 7200,
  },
  seconds: 3723,
  paused: null,
};

const OFFLINE_SENTENCE = "You're offline.";

/**
 * The app's status marks (Paul's picks, 2026-12-15: "Symbol beside the
 * menu", "Every status pill"): what each says is its own rule's
 * (`connectionIndicator`, `recordingBarView`, `usePresidencyClaim`,
 * `useRestartToUpdate`), held in their own specs; here, where they are
 * drawn and what a press does.
 */
describe("the new Frapp's status marks", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    session.state = { phase: "idle", refusal: null };
    connection.state = "ONLINE";
    transport.now = null;
    update.shown = false;
    presidency.needsPresident = false;
    presidency.eligible = false;
    presidency.line = null;
    preview.now = null;
    vi.mocked(usePathname).mockReturnValue("/channel");
    vi.mocked(useGlobalSearchParams).mockReturnValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(usePathname).mockReturnValue("/");
  });

  /** A conversation's name, as the channel screen draws it. */
  const chatHeader = (
    <TopName
      name="Dev Log"
      entries={[{ label: "Search", icon: "search", onSelect: vi.fn() }]}
    />
  );
  const app = (screen: React.ReactNode) => (
    <StatusMarksProvider>
      <FrappUi over={<StatusLayer />}>{screen}</FrappUi>
    </StatusMarksProvider>
  );
  const draw = (screen: React.ReactNode = chatHeader) => {
    act(() => {
      tree = create(app(screen));
    });
    return tree!;
  };
  const marks = () => tree!.root.findAllByType(StatusMark);
  const over = () => tree!.root.findByProps({ testID: "over" });
  /** The last control so named: a bubble's, over its mark's. */
  const press = (label: string) =>
    act(() =>
      tree!.root
        .findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityLabel === label,
        )
        .at(-1)!
        .props.onPress(),
    );

  it("draws nothing while the connection is fine and nothing else has a word", () => {
    draw();
    expect(marks()).toHaveLength(0);
    expect(screenText(tree!)).toBe("Dev Log");
  });

  it("draws offline as a red struck cloud beside the menu, never over the title", () => {
    connection.state = "OFFLINE";
    draw();
    const [mark] = marks();
    expect(mark!.props.symbol).toBe("cloudOff");
    expect(mark!.props.tint).toBe(color.bad);
    // A screen reader hears the whole sentence as its name, and once as it
    // changes, from the provider, however many headers are mounted.
    expect(mark!.props.label).toBe(OFFLINE_SENTENCE);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      OFFLINE_SENTENCE,
    );
    // It is the header's, not a floating layer's, and the title still reads.
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
    expect(screenText(tree!)).toBe("Dev Log");
  });

  it("draws a live link that is reconnecting as a yellow cloud with a mark", () => {
    transport.now = "reconnecting";
    draw();
    const [mark] = marks();
    expect(mark!.props.symbol).toBe("notSynced");
    expect(mark!.props.tint).toBe(color.warn);
    expect(mark!.props.label).toBe("Reconnecting to live updates.");
  });

  it("opens its sentence beside it on a press, and has no dismiss", () => {
    connection.state = "OFFLINE";
    draw();
    expect(marks()[0]!.props.expanded).toBe(false);
    press(OFFLINE_SENTENCE);
    expect(marks()[0]!.props.expanded).toBe(true);
    expect(screenText(tree!)).toContain(OFFLINE_SENTENCE);
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === CONTROL_WORDS.dismiss,
      ),
    ).toHaveLength(0);
  });

  it("says a meeting is recording in red, and opens the meeting's page, where its recorder is (#8045)", () => {
    session.state = RECORDING;
    draw();
    const [mark] = marks();
    expect(mark!.props.symbol).toBe("mic");
    expect(mark!.props.tint).toBe(color.bad);
    act(() => mark!.props.onPress());
    expect(vi.mocked(router.push).mock.calls).toEqual([["/event?id=e1"]]);
  });

  // Minutes with no event, and a recording begun before the meeting's page
  // held the recorder: their own page holds it.
  it.each([
    ["with no event", { eventId: null }],
    ["begun before the page held it", {}],
  ])("opens the minutes themselves for a recording %s (#8045)", (_, event) => {
    session.state = {
      ...RECORDING,
      subject: {
        meetingId: "m1",
        eventName: "Chapter meeting",
        maxSeconds: 7200,
        ...event,
      },
    } as RecorderState;
    draw();
    act(() => marks()[0]!.props.onPress());
    expect(vi.mocked(router.push).mock.calls).toEqual([["/minutes?id=m1"]]);
    // It steps aside there, and not on some event's page.
    act(() => tree?.unmount());
    vi.mocked(usePathname).mockReturnValue("/minutes");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "m1" });
    draw();
    expect(marks()).toHaveLength(0);
    act(() => tree?.unmount());
    vi.mocked(usePathname).mockReturnValue("/event");
    draw();
    expect(marks()).toHaveLength(1);
  });

  it.each([
    ["held on the phone", { phase: "kept", reason: "stopped", message: null }],
    ["uploading", { phase: "uploading", sent: 0, total: 100 }],
  ])(
    "opens the meeting's page for a recording %s, in yellow (#7569, #8045)",
    (_, phase) => {
      session.state = {
        subject: RECORDING.subject,
        seconds: 3723,
        bytes: 1024,
        ...phase,
      } as unknown as RecorderState;
      draw();
      const [mark] = marks();
      expect(mark!.props.tint).toBe(color.warn);
      act(() => mark!.props.onPress());
      expect(vi.mocked(router.push).mock.calls).toEqual([["/event?id=e1"]]);
    },
  );

  it.each([
    ["own page", "/event", "e1", "e2"],
    ["minutes in today's app", "/minutes-details", "m1", "m2"],
  ])(
    "steps aside on that meeting's %s, and on no other's",
    (_, path, own, other) => {
      session.state = RECORDING;
      vi.mocked(usePathname).mockReturnValue(path);
      vi.mocked(useGlobalSearchParams).mockReturnValue({ id: own });
      draw();
      expect(marks()).toHaveLength(0);
      act(() => tree?.unmount());
      vi.mocked(useGlobalSearchParams).mockReturnValue({ id: other });
      draw();
      expect(marks()).toHaveLength(1);
    },
  );

  it("stays on the minutes' own page when the meeting's page holds the recorder", () => {
    session.state = RECORDING;
    vi.mocked(usePathname).mockReturnValue("/minutes");
    vi.mocked(useGlobalSearchParams).mockReturnValue({ id: "m1" });
    draw();
    expect(marks()).toHaveLength(1);
  });

  it("offers Restart to update beside its mark, with Dismiss", () => {
    update.shown = true;
    draw();
    const [mark] = marks();
    expect(mark!.props.symbol).toBe("restart");
    // A press opens the choice; it never restarts by itself.
    act(() => mark!.props.onPress());
    expect(update.restart).not.toHaveBeenCalled();
    press(
      `${RESTART_TO_UPDATE_WORDS.restart}. ${RESTART_TO_UPDATE_WORDS.restartHint}`,
    );
    expect(update.restart).toHaveBeenCalledTimes(1);
    press(`${CONTROL_WORDS.dismiss}. ${RESTART_TO_UPDATE_WORDS.dismissHint}`);
    expect(update.dismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps Dismiss and Restart inside the bubble: a short word, and a row that wraps", () => {
    update.shown = true;
    draw();
    act(() => marks()[0]!.props.onPress());
    const buttons = tree!.root.findAllByType(Button);
    expect(buttons.map((button) => button.props.label)).toEqual([
      CONTROL_WORDS.dismiss,
      "Restart",
    ]);
    const row = buttons[0]!.parent!;
    expect(flatStyle(row.props.style)).toMatchObject({
      flexDirection: "row",
      flexWrap: "wrap",
    });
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
    draw();
    press(PRESIDENCY_CLAIM_WORDS.title);
    expect(presidency.claim).not.toHaveBeenCalled();
    const text = screenText(tree!);
    expect(text).toContain(PRESIDENCY_CLAIM_WORDS.confirmTitle);
    expect(text).toContain("(Vice President)");
    const claim = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === PRESIDENCY_CLAIM_WORDS.claim,
    );
    await act(async () => {
      claim.props.onPress();
    });
    expect(presidency.claim).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: PRESIDENCY_CLAIM_WORDS.claimed,
      }),
    );
  });

  it("shows no presidency mark to a member who can't claim it, or on a failed read", () => {
    presidency.needsPresident = true;
    presidency.line = PRESIDENCY_CLAIM_WORDS.onlyRole("Vice President");
    draw();
    expect(marks()).toHaveLength(0);
    act(() => tree!.unmount());
    presidency.line = PRESIDENCY_CLAIM_WORDS.checkFailed;
    draw();
    expect(marks()).toHaveLength(0);
  });

  it("is one mark however many states, wearing the most pressing, and lists them all on a press", () => {
    update.shown = true;
    presidency.eligible = true;
    session.state = RECORDING;
    connection.state = "OFFLINE";
    draw();
    // One round, so the header never gives a row of them its room.
    const [mark, ...rest] = marks();
    expect(rest).toHaveLength(0);
    expect(mark!.props.symbol).toBe("mic");
    // The next state shows as a dot in its colour.
    expect(mark!.props.also).toBe(color.bad);
    // A screen reader hears every state in its name.
    expect(mark!.props.label).toContain(OFFLINE_SENTENCE);
    expect(mark!.props.label).toContain(PRESIDENCY_CLAIM_WORDS.title);
    // A press opens the list rather than going to the recording.
    act(() => mark!.props.onPress());
    expect(router.push).not.toHaveBeenCalled();
    const text = screenText(tree!);
    expect(text).toContain(OFFLINE_SENTENCE);
    expect(text).toContain(PRESIDENCY_CLAIM_WORDS.title);
    // The recording's line goes to its screen.
    press(marks()[0]!.props.label.split(". ")[0]!);
    expect(router.push).toHaveBeenCalledWith("/event?id=e1");
  });

  it("closes an open sentence when it changes, and never brings it back by itself", () => {
    connection.state = "OFFLINE";
    draw();
    press(OFFLINE_SENTENCE);
    expect(marks()[0]!.props.expanded).toBe(true);
    act(() => connection.set("DEGRADED"));
    expect(marks()[0]!.props.expanded).toBe(false);
    act(() => connection.set("OFFLINE"));
    expect(marks()[0]!.props.expanded).toBe(false);
  });

  it("floats under the View as bar while an officer previews a role, which would cover the header's", () => {
    connection.state = "OFFLINE";
    preview.now = { roleId: "r1" };
    draw();
    expect(marks()).toHaveLength(1);
    expect(over().findAllByType(StatusMark)).toHaveLength(1);
  });

  it("leads a plain header's buttons, so they never move when it comes or goes", () => {
    connection.state = "OFFLINE";
    draw(
      <Header
        title="Calendar"
        more={[{ label: "Settings", icon: "settings", onSelect: vi.fn() }]}
      />,
    );
    expect(marks()).toHaveLength(1);
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
  });

  it("stands over a form's paper and takes no room, so what is being written never moves", () => {
    draw(<SpokenTitle title="New event" />);
    expect(marks()).toHaveLength(0);
    act(() => connection.set("OFFLINE"));
    expect(marks()).toHaveLength(1);
    const drawn = tree!.root
      .findByType(SpokenTitle)
      .findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          node.parent?.type === SpokenTitle,
      );
    expect(drawn).toHaveLength(2);
    for (const view of drawn)
      expect(view.props.style.position).toBe("absolute");
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
  });

  it("is bare in a header, and floats on glass once the page is read past it (#9141)", () => {
    connection.state = "OFFLINE";
    draw(<Screen header={<Header title="Calendar" />}>{null}</Screen>);
    const read = (y: number) =>
      act(() =>
        tree!.root.findByType("ScrollView" as never).props.onScroll({
          nativeEvent: {
            contentOffset: { y },
            layoutMeasurement: { height: 600 },
            contentSize: { height: 3000 },
          },
        }),
      );
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
    expect(marks()[0]!.findAllByType(Glass)).toHaveLength(0);
    // Still beside the page's buttons while they are in sight, never over them.
    read(40);
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
    read(200);
    expect(marks()).toHaveLength(1);
    expect(over().findAllByType(StatusMark)).toHaveLength(1);
    expect(marks()[0]!.findAllByType(Glass)).toHaveLength(1);
    read(0);
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
  });

  it("floats at the top corner on a screen with no header, so it is never missing", () => {
    connection.state = "OFFLINE";
    draw(<Text>A screen with no header</Text>);
    expect(over().findAllByType(StatusMark)).toHaveLength(1);
  });

  it("floats while the only header is on a screen behind another", () => {
    connection.state = "OFFLINE";
    const screen = fakeScreen();
    draw(
      <NavigationContext.Provider value={screen.navigation as never}>
        {chatHeader}
      </NavigationContext.Provider>,
    );
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
    act(() => screen.blur());
    expect(over().findAllByType(StatusMark)).toHaveLength(1);
    act(() => screen.focus());
    expect(over().findAllByType(StatusMark)).toHaveLength(0);
  });
});
