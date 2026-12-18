import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";

const state = vi.hoisted(() => ({
  me: {
    id: "u-jordan",
    display_name: "Jordan Reyes" as string | null,
    email: "jordan@example.com",
    avatar_url: null as string | null,
  },
  frontDoorPending: true as boolean | undefined,
  markSeen: vi.fn(),
  updateUser: vi.fn(async () => undefined),
  updateOnboarding: vi.fn(async () => undefined),
  nicknames: undefined as
    { enabled: boolean; nickname: string | null } | undefined,
  setNickname: vi.fn<(nickname: string) => Promise<undefined>>(
    async () => undefined,
  ),
  primer: {
    showPrimer: true,
    ready: true,
    action: "ask" as "ask" | "settings",
    isRequesting: false,
    turnOn: vi.fn(async () => "granted" as const),
    notNow: vi.fn(async () => true),
  },
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useCurrentUser: () => ({ data: state.me, isError: false }),
    useFrontDoorPending: () => state.frontDoorPending,
    useMarkFrontDoorSeen: () => ({ mutate: state.markSeen }),
    useUpdateUser: () => ({ mutateAsync: state.updateUser }),
    // Nicknames read as off unless a test turns them on (#8231).
    useOwnNickname: () => ({ data: state.nicknames }),
    useSetOwnNickname: () => ({ mutateAsync: state.setNickname }),
    useUpdateOnboarding: () => ({ mutateAsync: state.updateOnboarding }),
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useHouse: () => ({
      data: {
        viewer_member_id: "m-me",
        classes: [{ id: "class-fall", name: "Fall 2026" }],
        members: [
          {
            id: "m-me",
            user_id: "u-jordan",
            display_name: "Jordan Reyes",
            avatar_url: null,
            pledge_class_id: "class-fall",
            joined_at: "2026-11-30T12:00:00.000Z",
          },
        ],
        invited_pending: 0,
      },
    }),
    useActiveChapterId: () => "ch-north",
    useConfirmAvatar: () => ({ mutateAsync: vi.fn() }),
    useRemoveAvatar: () => ({ mutate: vi.fn() }),
    useRequestAvatarUploadUrl: () => ({ mutateAsync: vi.fn() }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: "authenticated" }),
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => null }));
vi.mock("@/lib/more/profile-photo", () => ({
  pickAndSetProfilePhoto: vi.fn(),
}));
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushPrimer: () => state.primer,
}));

import { JOIN_WORDS, NICKNAME_COPY, REAL_NAME_COPY } from "@repo/validation";
import { flatStyle } from "@/test/flat-style";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { HOME_PATH } from "../../shell/places";
import { motion, timing } from "../../theme";
import { Face } from "../../ui/face";
import { FrappUi } from "../../ui/provider";
import { WelcomeFlow } from "./welcome-flow";
import {
  resetWelcomeBackMemoryForTests,
  useWelcomeBackMemory,
} from "../welcome-back/welcome-back-memory";

/**
 * After joining, on the phone (Cutover 4.2, #6560): Your room, then
 * Notifications, then the front door once per person, then the chapter.
 * Onboarding is marked done only on leaving Notifications, the phone's last
 * question (#5815). People are made up.
 */
describe("the phone's welcome after joining", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    state.me.display_name = "Jordan Reyes";
    state.nicknames = undefined;
    state.me.avatar_url = null;
    state.frontDoorPending = true;
    state.primer.showPrimer = true;
    state.primer.ready = true;
    vi.mocked(useReducedMotion).mockReturnValue(false);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <WelcomeFlow />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const text = () => screenText(tree!);
  const leaveRoom = () => press.press(JOIN_WORDS.continue);
  // A box's name carries its error while one stands ("Last name, Letters
  // only"), so it is found by the label it starts with.
  const box = (label: string) =>
    tree!.root.find(
      (node) =>
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith(label) &&
        typeof node.props.onChangeText === "function",
    );

  it("decides nothing while the account is read: the first question's still shape", () => {
    state.frontDoorPending = undefined;
    draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityRole === "progressbar",
      ).length,
    ).toBeGreaterThan(0);
    expect(text()).not.toContain(JOIN_WORDS.continue);
  });

  it("Your room fills the room with the photo at portrait size, the room changing it (Paul, 2026-12-18)", () => {
    state.me.avatar_url = "https://example.com/jordan.jpg";
    draw();
    const room = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === JOIN_WORDS.changePhoto &&
        typeof node.props.onPress === "function",
    );
    expect(room.findByType(Face).props.size).toBe("portrait");
  });

  it("Your room: the name from the account in two boxes, the name and class on the room, and Continue confirms it without finishing onboarding", async () => {
    const words = draw();
    expect(words).toContain(JOIN_WORDS.roomTitle);
    // The room says whose it is, with no narration of where it is (Paul,
    // 2026-12-18).
    expect(words).toContain("Jordan Reyes");
    expect(words).toContain("Fall 2026");
    expect(words).not.toMatch(/ground floor/i);
    expect(box(REAL_NAME_COPY.firstLabel).props.value).toBe("Jordan");
    expect(box(REAL_NAME_COPY.lastLabel).props.value).toBe("Reyes");
    await leaveRoom();
    // Sent unchanged too: it is what confirms the name (#8209).
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Jordan",
      last_name: "Reyes",
    });
    expect(state.updateOnboarding).not.toHaveBeenCalled();
    expect(text()).toContain(JOIN_WORDS.notifyTitle("Northfield"));
  });

  it("Your room holds Continue until both boxes hold a name", async () => {
    state.me.display_name = null;
    draw();
    expect(box(REAL_NAME_COPY.firstLabel).props.value).toBe("");
    act(() => box(REAL_NAME_COPY.firstLabel).props.onChangeText("Jordan"));
    await leaveRoom();
    expect(state.updateUser).not.toHaveBeenCalled();
    expect(text()).toContain(JOIN_WORDS.roomTitle);
    act(() => box(REAL_NAME_COPY.lastLabel).props.onChangeText("Reyes2"));
    act(() => box(REAL_NAME_COPY.lastLabel).props.onBlur());
    expect(text()).toContain(REAL_NAME_COPY.notAName);
    expect(box(REAL_NAME_COPY.lastLabel).props.accessibilityLabel).toBe(
      `${REAL_NAME_COPY.lastLabel}, ${REAL_NAME_COPY.notAName}`,
    );
    await leaveRoom();
    expect(state.updateUser).not.toHaveBeenCalled();
    act(() => box(REAL_NAME_COPY.lastLabel).props.onChangeText(" Reyes "));
    await leaveRoom();
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Jordan",
      last_name: "Reyes",
    });
  });

  it("offers to keep an old name as the nickname, ticked, saved after the name (#8231)", async () => {
    state.me.display_name = "Big Mike";
    state.nicknames = { enabled: true, nickname: null };
    draw();
    act(() => box(REAL_NAME_COPY.firstLabel).props.onChangeText("Michael"));
    act(() => box(REAL_NAME_COPY.lastLabel).props.onChangeText("Smith"));
    const keep = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        node.props.accessibilityLabel === NICKNAME_COPY.keepOld("Big Mike") &&
        typeof node.props.onPress === "function",
    );
    expect(keep.props.accessibilityState.checked).toBe(true);
    await leaveRoom();
    expect(state.updateUser).toHaveBeenCalledWith({
      first_name: "Michael",
      last_name: "Smith",
    });
    expect(state.setNickname).toHaveBeenCalledWith("Big Mike");
  });

  it("offers no nickname where the chapter shows none", () => {
    state.me.display_name = "Big Mike";
    state.nicknames = { enabled: false, nickname: null };
    draw();
    act(() => box(REAL_NAME_COPY.firstLabel).props.onChangeText("Michael"));
    expect(text()).not.toContain(NICKNAME_COPY.keepOld("Big Mike"));
  });

  it("a member back only for their name sees Your room alone, then home", async () => {
    state.frontDoorPending = false;
    act(() => {
      tree = create(
        <FrappUi>
          <WelcomeFlow nameOnly />
        </FrappUi>,
      );
    });
    await leaveRoom();
    expect(state.updateUser).toHaveBeenCalled();
    expect(state.updateOnboarding).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("Notifications asks the phone, then marks onboarding done and opens the front door", async () => {
    draw();
    await leaveRoom();
    await press.press(JOIN_WORDS.turnOnNotifications);
    expect(state.primer.turnOn).toHaveBeenCalled();
    expect(state.updateOnboarding).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
    expect(text()).toContain("You're in, Jordan.");
  });

  it("Not now finishes onboarding too", async () => {
    draw();
    await leaveRoom();
    await press.press(JOIN_WORDS.notNow);
    expect(state.primer.notNow).toHaveBeenCalled();
    expect(state.updateOnboarding).toHaveBeenCalledTimes(1);
  });

  it("a phone with nothing to ask passes the step by itself, and still finishes onboarding", async () => {
    state.primer.showPrimer = false;
    draw();
    await leaveRoom();
    await act(async () => undefined);
    expect(state.updateOnboarding).toHaveBeenCalledWith({
      has_completed_onboarding: true,
    });
    expect(text()).toContain("You're in, Jordan.");
  });

  it("the front door opens by itself after the beat, records the walk-through, then goes inside", async () => {
    draw();
    await leaveRoom();
    await press.press(JOIN_WORDS.notNow);
    expect(state.markSeen).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(timing.frontDoorBeat);
    });
    expect(state.markSeen).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(
        motion.context.duration + motion.signature.duration,
      );
    });
    expect(router.replace).toHaveBeenCalledWith("/chat");
  });

  it("Go inside skips the wait", async () => {
    draw();
    await leaveRoom();
    await press.press(JOIN_WORDS.notNow);
    await press.press(JOIN_WORDS.goInside);
    expect(state.markSeen).toHaveBeenCalledTimes(1);
  });

  it("Reduce Motion: the last frame, still, the light already in", async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    draw();
    await leaveRoom();
    await press.press(JOIN_WORDS.notNow);
    await press.press(JOIN_WORDS.goInside);
    const light = tree!.root.find(
      (node) => node.props.testID === "front-door-light",
    );
    expect(flatStyle(light.props.style).opacity).toBe(1);
    act(() => {
      vi.advanceTimersByTime(timing.frontDoorBeat);
    });
    expect(router.replace).toHaveBeenCalledWith("/chat");
  });

  it("a door already walked through, on any device, is never shown again", async () => {
    state.frontDoorPending = false;
    draw();
    await leaveRoom();
    await press.press(JOIN_WORDS.notNow);
    expect(text()).not.toContain("You're in");
    expect(router.replace).toHaveBeenCalledWith("/chat");
  });

  it("marks the account held on this phone, so Welcome back never follows (#6564)", () => {
    let held: readonly string[] | undefined;
    function Peek() {
      held = useWelcomeBackMemory().held;
      return null;
    }
    act(() => {
      tree = create(
        <FrappUi>
          <Peek />
          <WelcomeFlow />
        </FrappUi>,
      );
    });
    expect(held).toContain("u-jordan");
  });

  it("a name-only visit leaves Welcome back to come on a new phone (#8209)", () => {
    resetWelcomeBackMemoryForTests();
    let held: readonly string[] | undefined;
    function Peek() {
      held = useWelcomeBackMemory().held;
      return null;
    }
    act(() => {
      tree = create(
        <FrappUi>
          <Peek />
          <WelcomeFlow nameOnly />
        </FrappUi>,
      );
    });
    expect(held ?? []).not.toContain("u-jordan");
  });
});
