import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  chapters: {
    data: [] as unknown[] | undefined,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(async () => undefined),
  },
  select: vi.fn<
    (id: string, options?: { onRefused?: () => void }) => Promise<boolean>
  >(async () => true),
  signOut: vi.fn(async () => undefined),
  endJoinFlow: vi.fn(),
  chapterId: null as string | null,
  street: {} as Record<string, unknown>,
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useListChapters: () => state.chapters,
    useCurrentUser: () => ({ data: { id: "u1", display_name: "Jordan Reyes" } }),
    useChapterStreet: () => state.street,
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: "authenticated",
    chapterId: state.chapterId,
    signOut: state.signOut,
  }),
}));
vi.mock("../onboarding/join/join-preview", async () => {
  const actual = await vi.importActual<
    typeof import("../onboarding/join/join-preview")
  >("../onboarding/join/join-preview");
  return { ...actual, endJoinFlow: state.endJoinFlow };
});
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));

import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { CHAPTER_STREET_WORDS, CHOOSE_CHAPTER_WORDS } from "@repo/validation";
import { FrappUi } from "../ui/provider";
import { ChooseChapterScreen } from "./choose-chapter-screen";

/** Made up: a member of Northfield and Ridge State, neither open yet. */
const member = (id: string, name: string, university: string) => ({
  chapter_id: id,
  member_id: `m-${id}`,
  role_ids: [],
  has_completed_onboarding: true,
  chapter: { id, name, university },
});

describe("the phone's chapter list, Your chapters (#6562, #6564)", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    state.chapters.data = [
      member("c-north", "Northfield", "State University"),
      member("c-ridge", "Ridge", "Ridge State"),
    ];
    state.chapters.isError = false;
    state.chapterId = null;
    state.street = {
      "c-north": { house: undefined, members: 47, unread: 12 },
      "c-ridge": { house: undefined, members: 23, unread: 0 },
    };
    state.select.mockImplementation(async () => true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  function draw() {
    act(() => {
      tree = create(
        <FrappUi>
          <ChooseChapterScreen />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  }

  it("draws each chapter as a house on one street, with its counts", () => {
    const words = draw();
    expect(words).toContain(CHAPTER_STREET_WORDS.eyebrow);
    expect(words).toContain("Where to, Jordan?");
    expect(words).toContain("Northfield");
    expect(words).toContain("47 members");
    expect(words).toContain("12 new");
    expect(words).toContain("23 members");
    // A chapter with nothing unread shows no count.
    expect(words).not.toContain("0 new");
  });

  it("outlines the chapter this phone last had open, else the first", () => {
    draw();
    expect(screenText(tree!)).toContain("Open Northfield");
    act(() => tree?.unmount());
    state.chapterId = "c-ridge";
    draw();
    expect(screenText(tree!)).toContain("Open Ridge");
  });

  it("a press outlines another house; Open opens it through the chapter switch, then the app", async () => {
    draw();
    await press.press(/^Ridge/);
    expect(state.select).not.toHaveBeenCalled();
    await press.press("Open Ridge");
    expect(state.select).toHaveBeenCalledWith("c-ridge", expect.anything());
    expect(router.replace).toHaveBeenCalledWith("/x/chat");
  });

  it("ends the join layout's latch once the switch takes, before the app", async () => {
    state.chapterId = "c-ridge";
    draw();
    await press.press("Open Ridge");
    expect(state.endJoinFlow).toHaveBeenCalledTimes(1);
    expect(state.endJoinFlow.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(router.replace).mock.invocationCallOrder[0]!,
    );
  });

  it("keeps the latch when the switch fails", async () => {
    state.select.mockImplementation(async () => false);
    state.chapterId = "c-ridge";
    draw();
    await press.press("Open Ridge");
    expect(state.endJoinFlow).not.toHaveBeenCalled();
  });

  it("reads the list again when the server refuses the switch, and says so", async () => {
    state.select.mockImplementation(async (_id, options) => {
      options?.onRefused?.();
      return false;
    });
    draw();
    await press.press("Open Northfield");
    expect(router.replace).not.toHaveBeenCalled();
    expect(state.chapters.refetch).toHaveBeenCalledTimes(1);
    expect(screenText(tree!)).toContain(CHOOSE_CHAPTER_WORDS.refused);
    expect(screenText(tree!)).not.toContain(CHOOSE_CHAPTER_WORDS.failed);
  });

  it("signs out, even while a switch is still on its way", async () => {
    state.select.mockImplementation(() => new Promise<boolean>(() => {}));
    draw();
    await press.press("Open Northfield");
    const [signOut] = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === CHOOSE_CHAPTER_WORDS.signOut &&
        typeof node.props.onPress === "function",
    );
    expect(signOut!.props.accessibilityState?.disabled).toBeFalsy();
    await press.press(CHOOSE_CHAPTER_WORDS.signOut);
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("says so when the switch fails, and leaves the list up", async () => {
    state.select.mockImplementation(async () => false);
    draw();
    await press.press("Open Northfield");
    expect(router.replace).not.toHaveBeenCalled();
    expect(state.chapters.refetch).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(CHOOSE_CHAPTER_WORDS.failed);
  });

  it("Join another chapter opens joining", async () => {
    draw();
    await press.press(CHAPTER_STREET_WORDS.another);
    expect(router.push).toHaveBeenCalledWith("/x/join");
  });

  it("offers to look again when the list can't be read", () => {
    state.chapters.data = undefined;
    state.chapters.isError = true;
    state.chapters.error = new Error("offline");
    const words = draw();
    expect(words).not.toContain("Northfield");
  });
});
