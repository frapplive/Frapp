import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Notes of this spec's own: the newest entry has a line for both apps and a
// phone-only one, the one before it a web-only one.
const notes = vi.hoisted(() => [
  {
    date: "2026-12-03",
    title: "Newest",
    changes: ["Chat: a deleted message now disappears when you come back."],
    phone: ["Calendar: long press an event to copy it."],
  },
  {
    date: "2026-12-02",
    title: "Before it",
    changes: [],
    web: ["Members: the roster now sorts by last name."],
  },
]);

const state = vi.hoisted(() => ({
  record: vi.fn(),
  markRead: vi.fn(async () => undefined),
  fresh: [] as string[],
}));

vi.mock("@repo/validation", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/validation")>("@repo/validation");
  return { ...actual, RELEASE_NOTES: Object.freeze(notes) };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useRecordWhatsNewSeen: () => ({ mutate: state.record }),
}));
vi.mock("@/lib/whats-new", () => ({ markWhatsNewRead: state.markRead }));
vi.mock("@/lib/whats-new-fresh", () => ({
  useFreshReleaseLines: () => state.fresh,
}));

import {
  FRESH_RELEASE_NOTE_CAPTION,
  WHATS_NEW_PAGE_WORDS,
  formatReleaseNoteDate,
  nothingMatchesLine,
} from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { WhatsNewScreen } from "./whats-new-screen";

/**
 * What's new on the phone (3H, #7693; board P3HPhoneWhatsNew): every change
 * under its day, one search, and opening it marks the newest entry read.
 */
describe("the phone's What's new screen", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.record.mockReset();
    state.markRead.mockClear();
    state.fresh = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const mount = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <WhatsNewScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const type = async (words: string) => {
    const field = tree!.root.find(
      (node) => (node.type as unknown) === "TextInput",
    );
    await act(async () => field.props.onChangeText(words));
  };

  it("draws every change under its day, newest first, with where it is over it", async () => {
    const drawn = screenText(await mount());
    expect(drawn).toContain(WHATS_NEW_PAGE_WORDS.title);
    expect(drawn).toContain("Chat: a deleted message now disappears when you come back.");
    expect(drawn).toContain("Calendar: long press an event to copy it.");
    expect(drawn).toContain("Members: the roster now sorts by last name.");
    expect(drawn).toContain("Events, Mobile");
    expect(drawn.indexOf(formatReleaseNoteDate("2026-12-03"))).toBeLessThan(
      drawn.indexOf(formatReleaseNoteDate("2026-12-02")),
    );
    const field = tree!.root.find((node) => (node.type as unknown) === "TextInput");
    expect(field.props.placeholder).toBe(WHATS_NEW_PAGE_WORDS.search(3));
    expect(drawn).not.toContain(FRESH_RELEASE_NOTE_CAPTION);
  });

  it("narrows to the changes a search names, the words over a change included", async () => {
    await mount();
    await type("mobile");
    const drawn = screenText(tree!);
    expect(drawn).toContain("Calendar: long press an event to copy it.");
    expect(drawn).not.toContain("Members: the roster now sorts by last name.");
    expect(drawn).not.toContain(formatReleaseNoteDate("2026-12-02"));
  });

  it("says so in one line when nothing matches", async () => {
    await mount();
    await type("zebra");
    expect(screenText(tree!)).toContain(nothingMatchesLine("zebra"));
  });

  it("marks the newest entry read on the phone and on the account when it opens", async () => {
    await mount();
    expect(state.markRead).toHaveBeenCalledWith("2026-12-03#2");
    expect(state.record).toHaveBeenCalledWith("2026-12-03#2");
    expect(state.record).toHaveBeenCalledTimes(1);
  });

  it("sets the latest update's lines apart under one caption", async () => {
    state.fresh = ["Calendar: long press an event to copy it."];
    const drawn = screenText(await mount());
    expect(drawn).toContain(FRESH_RELEASE_NOTE_CAPTION);
  });
});
