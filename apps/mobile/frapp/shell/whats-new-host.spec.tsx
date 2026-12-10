import { act, create, type ReactTestRenderer } from "react-test-renderer";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";
import { useRouter } from "expo-router";

const USER = "11111111-1111-4111-8111-111111111111";

// Notes of this spec's own, as today's host's spec keeps (#6904): the newest
// entry has one line, the one before it a line in every place.
const notes = vi.hoisted(() => [
  {
    date: "2026-12-03",
    title: "Newest",
    changes: ["Chat: a deleted message now disappears when you come back."],
  },
  {
    date: "2026-12-02",
    title: "Before it",
    changes: ["Calendar: events now show who is going."],
    web: ["Members: the roster now sorts by last name."],
    phone: ["Chat: long press a message to copy it."],
  },
]);

vi.mock("@repo/validation", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/validation")>(
      "@repo/validation",
    );
  return { ...actual, RELEASE_NOTES: Object.freeze(notes) };
});

const account = vi.hoisted(() => ({
  state: { settled: true, seen: null } as {
    settled: boolean;
    seen: string | null | undefined;
  },
  record: vi.fn(),
  /** The new Frapp's first-time notice is up (#6484). */
  noticeDue: false,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentUser: () => ({ data: { id: USER } }),
  useAccountWhatsNewSeen: () => account.state,
  useRecordWhatsNewSeen: () => ({ mutate: account.record }),
  useNewFrappNotice: () => ({ due: account.noticeDue, close: vi.fn() }),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/whats-new-fresh", () => ({
  useFreshReleaseLines: () => [],
}));

import {
  RELEASE_NOTES,
  WHATS_NEW_HOST_WORDS,
  formatReleaseNoteDate,
  releaseNoteVersion,
} from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import {
  WHATS_NEW_QUIET_STORAGE_KEY,
  WHATS_NEW_SEEN_STORAGE_KEY,
  resetWhatsNewBootReadForTests,
  resetWhatsNewQuietForTests,
} from "@/lib/whats-new";
import { resetWhatsNewClaimForTests } from "@/lib/whats-new-decision";
import { SHELL_PATHS } from "./places";
import { WHATS_NEW_OPEN_DELAY_MS, WhatsNewHost } from "./whats-new-host";

const storage = vi.mocked(AsyncStorage);
let values: Map<string, string>;
const NEWEST_ID = releaseNoteVersion(RELEASE_NOTES[0]!);

/**
 * What's new opening by itself in the phone's new Frapp (#6697): the same
 * decision as today's host, drawn as the new tree's sheet with web's words.
 */
describe("the new Frapp's What's new host on the phone", () => {
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    resetWhatsNewBootReadForTests();
    resetWhatsNewQuietForTests();
    resetWhatsNewClaimForTests();
    account.state = { settled: true, seen: null };
    account.record.mockReset();
    account.noticeDue = false;
    values = new Map();
    storage.getItem.mockImplementation(
      async (key: string) => values.get(key) ?? null,
    );
    storage.setItem.mockImplementation(async (key: string, value: string) => {
      values.set(key, value);
    });
    storage.getAllKeys.mockImplementation(async () => []);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  const ui = () => (
    <FrappUi>
      <WhatsNewHost />
    </FrappUi>
  );
  const mount = async ({ wait = WHATS_NEW_OPEN_DELAY_MS + 10 } = {}) => {
    await act(async () => {
      tree = create(ui());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(wait);
    });
    return tree!;
  };
  const words = () =>
    tree!.root.findAllByType(Text).map((node) => {
      const children = node.props.children as unknown;
      return Array.isArray(children) ? children.join("") : String(children);
    });
  const sheetOpen = () => words().includes(WHATS_NEW_HOST_WORDS.title);

  it("opens a new entry once, after the delay, with web's words, the changes under their dates", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    await mount({ wait: WHATS_NEW_OPEN_DELAY_MS - 50 });
    expect(sheetOpen()).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(sheetOpen()).toBe(true);
    const drawn = words();
    expect(drawn).toEqual(
      expect.arrayContaining([
        WHATS_NEW_HOST_WORDS.title,
        WHATS_NEW_HOST_WORDS.seeAll,
        formatReleaseNoteDate("2026-12-03"),
        formatReleaseNoteDate("2026-12-02"),
        "Chat: a deleted message now disappears when you come back.",
        "Calendar: events now show who is going.",
        "Chat: long press a message to copy it.",
      ]),
    );
    // Each change names the part of the app it touched, and where it is
    // when that's only one app, in web's words.
    expect(drawn).toEqual(
      expect.arrayContaining(["Chat", "Events", "Chat, Mobile"]),
    );
    // The phone's own line ranks ahead of the web-only one, which is out.
    expect(drawn).not.toContain("Members: the roster now sorts by last name.");
    // The newest date heads the list.
    expect(drawn.indexOf(formatReleaseNoteDate("2026-12-03"))).toBeLessThan(
      drawn.indexOf(formatReleaseNoteDate("2026-12-02")),
    );
  });

  it("waits while the new Frapp's first-time notice is up, then opens (#6484)", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    account.noticeDue = true;
    await mount();
    expect(sheetOpen()).toBe(false);
    account.noticeDue = false;
    await act(async () => {
      tree!.update(ui());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WHATS_NEW_OPEN_DELAY_MS + 10);
    });
    expect(sheetOpen()).toBe(true);
  });

  it("records it as seen on the phone and on the account once shown", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    await mount();
    expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe(NEWEST_ID);
    expect(account.record).toHaveBeenCalledWith(NEWEST_ID);
    expect(account.record).toHaveBeenCalledTimes(1);
  });

  it("doesn't open again once shown, on a later mount", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    await mount();
    act(() => tree?.unmount());
    tree = undefined;
    account.record.mockReset();
    await mount();
    expect(sheetOpen()).toBe(false);
    expect(account.record).not.toHaveBeenCalled();
  });

  it("stays shut when the account already saw the entry, and marks it quietly", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    account.state = { settled: true, seen: NEWEST_ID };
    await mount();
    expect(sheetOpen()).toBe(false);
    expect(values.get(WHATS_NEW_QUIET_STORAGE_KEY)).toBe("quiet");
    expect(account.record).not.toHaveBeenCalled();
  });

  it("decides nothing until the account has answered", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    account.state = { settled: false, seen: undefined };
    await mount();
    expect(sheetOpen()).toBe(false);
    expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe("2000-01-01#1");
  });

  it("opens once when two hosts decide at the same moment", async () => {
    // A legacy screen pushed over the new Frapp turns today's host on while
    // this one is still mounted: both may check before either records.
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    await act(async () => {
      tree = create(
        <FrappUi>
          <WhatsNewHost />
          <WhatsNewHost />
        </FrappUi>,
      );
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WHATS_NEW_OPEN_DELAY_MS + 10);
    });
    expect(
      words().filter((word) => word === WHATS_NEW_HOST_WORDS.title),
    ).toHaveLength(1);
    expect(account.record).toHaveBeenCalledTimes(1);
  });

  it("See all updates closes the sheet and opens the new Frapp's What's new", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    const push = vi.mocked(vi.mocked(useRouter)().push);
    push.mockClear();
    await mount();
    const link = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === WHATS_NEW_HOST_WORDS.seeAll,
    );
    await act(async () => link.props.onPress());
    expect(push).toHaveBeenCalledWith(SHELL_PATHS.whatsNew);
    expect(sheetOpen()).toBe(false);
  });
});
