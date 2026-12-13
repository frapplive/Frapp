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
  select: vi.fn<(id: string) => Promise<boolean>>(async () => true),
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useListChapters: () => state.chapters,
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: "authenticated", chapterId: null }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));

import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import {
  CHOOSE_CHAPTER_WORDS,
  ChooseChapterScreen,
} from "./choose-chapter-screen";

/** Made up: a member of Northfield and Ridge State, neither open yet. */
const member = (id: string, name: string, university: string) => ({
  chapter_id: id,
  member_id: `m-${id}`,
  role_ids: [],
  has_completed_onboarding: true,
  chapter: { id, name, university },
});

describe("the phone's new chapter list (#6562)", () => {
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

  it("lists the account's chapters", () => {
    const words = draw();
    expect(words).toContain(CHOOSE_CHAPTER_WORDS.title);
    expect(words).toContain("Northfield");
    expect(words).toContain("Ridge State");
  });

  it("opens the pressed chapter through the chapter switch, then the app", async () => {
    draw();
    await press.press(/Ridge/);
    expect(state.select).toHaveBeenCalledWith("c-ridge");
    expect(router.replace).toHaveBeenCalledWith("/x/chat");
  });

  it("says so when the switch fails, and leaves the list up", async () => {
    state.select.mockImplementation(async () => false);
    draw();
    await press.press(/Northfield/);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(CHOOSE_CHAPTER_WORDS.failed);
  });

  it("Join or start another opens joining", async () => {
    draw();
    await press.press(CHOOSE_CHAPTER_WORDS.another);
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
