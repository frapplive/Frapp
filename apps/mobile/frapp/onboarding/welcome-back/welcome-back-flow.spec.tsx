import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";
import type { WelcomeBackData } from "@repo/hooks";

const state = vi.hoisted(() => ({
  data: null as unknown as WelcomeBackData,
  updateOnboarding: vi.fn(async () => undefined),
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
    useWelcomeBackData: () => state.data,
    useUpdateOnboarding: () => ({ mutateAsync: state.updateOnboarding }),
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useHouse: () => ({ data: undefined }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: "authenticated" }),
}));
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushPrimer: () => state.primer,
}));

import { JOIN_WORDS, WELCOME_BACK_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { WelcomeBackFlow } from "./welcome-back-flow";
import {
  resetWelcomeBackMemoryForTests,
  useWelcomeBackMemory,
} from "./welcome-back-memory";

const base: WelcomeBackData = {
  ready: true,
  userId: "u-jordan",
  name: "Jordan Reyes",
  chapter: { name: "Northfield", university: "State University" },
  houseInput: null,
  chips: ["profile", "channels"],
  away: null,
  rows: [],
  announcementsId: "ch-announce",
};

/**
 * Back on a new phone (#6564): Welcome back, then 4.2's Notifications (it
 * finishes nothing), then the chapter; leaving marks the account held and
 * owes the first channel its signed-in card. People are made up.
 */
describe("the phone's Welcome back flow (#6564)", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);
  let memory: ReturnType<typeof useWelcomeBackMemory> | null = null;
  function Peek() {
    memory = useWelcomeBackMemory();
    return null;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    resetWelcomeBackMemoryForTests();
    vi.mocked(useReducedMotion).mockReturnValue(true);
    state.data = { ...base };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <Peek />
          <WelcomeBackFlow />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };

  it("draws the still shape until the account and chapter are read", () => {
    state.data = { ...base, ready: false };
    const words = draw();
    expect(words).not.toContain("Welcome back, Jordan.");
  });

  it("Continue asks for notifications on this phone, then opens the chapter", async () => {
    draw();
    await press.press(WELCOME_BACK_WORDS.next);
    expect(screenText(tree!)).toContain(JOIN_WORDS.turnOnNotifications);
    await press.press(JOIN_WORDS.notNow);
    expect(router.replace).toHaveBeenCalledWith("/x/chat");
    // Joining was finished long ago: Notifications finishes nothing.
    expect(state.updateOnboarding).not.toHaveBeenCalled();
    expect(memory?.held).toContain("u-jordan");
    expect(memory?.cardFor).toBe("u-jordan");
  });

  it("Catch me up opens Announcements after the same question", async () => {
    state.data = {
      ...base,
      away: { days: 41, newFaces: 4 },
      rows: [{ kind: "announcements", count: 6, latest: "Formal tickets" }],
    };
    draw();
    await press.press(WELCOME_BACK_WORDS.catchUp);
    await press.press(JOIN_WORDS.notNow);
    expect(router.replace).toHaveBeenCalledWith(
      expect.stringContaining("channel=ch-announce"),
    );
  });

  it("Go to Messages skips to the chapter", async () => {
    state.data = { ...base, away: { days: 41, newFaces: 0 } };
    draw();
    await press.press(WELCOME_BACK_WORDS.skip);
    await press.press(JOIN_WORDS.notNow);
    expect(router.replace).toHaveBeenCalledWith("/x/chat");
  });
});
