/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RELEASE_NOTES,
  releaseNoteGroups,
  releaseNoteVersion,
  whatsNewPreview,
} from "@repo/validation";
import { useRouter } from "expo-router";
import { FrappThemeProvider } from "@/lib/theme";
import { WELCOME_DUE_STORAGE_KEY } from "@/lib/onboarding/welcome-due";
import {
  WHATS_NEW_QUIET_STORAGE_KEY,
  WHATS_NEW_SEEN_STORAGE_KEY,
  resetWhatsNewBootReadForTests,
  resetWhatsNewQuietForTests,
} from "@/lib/whats-new";
import { ReleaseNoteChangeCard } from "./release-note-change-card";
import { WHATS_NEW_OPEN_DELAY_MS, WhatsNewHost } from "./whats-new-host";

vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({ accent: "#F4CB63" }),
}));

const USER = "11111111-1111-4111-8111-111111111111";

const account = vi.hoisted(() => ({
  state: { settled: true, seen: null } as {
    settled: boolean;
    seen: string | null | undefined;
  },
  record: vi.fn(),
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useCurrentUser: () => ({ data: { id: USER } }),
    useAccountWhatsNewSeen: () => account.state,
    useRecordWhatsNewSeen: () => ({ mutate: account.record }),
  };
});

const storage = vi.mocked(AsyncStorage);
let values: Map<string, string>;
let bootKeys: string[];
// `BottomSheetModal` is a host stand-in (`vitest.setup.ts`), so its ref is
// whatever `createNodeMock` hands back: the spy is the sheet opening.
let present: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  resetWhatsNewBootReadForTests();
  resetWhatsNewQuietForTests();
  account.state = { settled: true, seen: null };
  account.record.mockReset();
  values = new Map();
  bootKeys = [];
  present = vi.fn();
  storage.getItem.mockImplementation(async (key: string) => values.get(key) ?? null);
  storage.setItem.mockImplementation(async (key: string, value: string) => {
    values.set(key, value);
  });
  storage.getAllKeys.mockImplementation(async () => bootKeys);
});

afterEach(() => {
  vi.useRealTimers();
});

const NEWEST = RELEASE_NOTES[0]!;
const NEWEST_ID = releaseNoteVersion(NEWEST);

async function mount({ sheet = true } = {}): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <FrappThemeProvider>
        <WhatsNewHost />
      </FrappThemeProvider>,
      {
        // With `sheet: false` the modal's ref stays null: a sheet that never
        // got to present.
        createNodeMock: (element) =>
          (element.type as unknown) === "BottomSheetModal"
            ? sheet
              ? { present, dismiss: vi.fn() }
              : null
            : {},
      },
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(WHATS_NEW_OPEN_DELAY_MS + 10);
  });
  return tree;
}

// The entries the sheet's cards come from: it glances at their first changes
// (#5571), so an entry counts as shown when any of its lines is.
const shown = (tree: ReactTestRenderer) => {
  const lines = new Set(
    tree.root
      .findAllByType(ReleaseNoteChangeCard)
      .map((card) => card.props.line as string),
  );
  return RELEASE_NOTES.filter((note) =>
    releaseNoteGroups(note).some((group) =>
      group.lines.some((line) => lines.has(line)),
    ),
  );
};

describe("WhatsNewHost", () => {
  it("shows the new entry once to a phone that saw an older one, and records it once presented", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    // The marker is still the old one when the sheet is asked to present.
    present.mockImplementation(() => {
      expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe("2000-01-01#1");
    });
    const tree = await mount();
    expect(present).toHaveBeenCalledTimes(1);
    expect(shown(tree)[0]).toEqual(NEWEST);
    expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe(NEWEST_ID);
  });

  it("glances at the first few changes and opens the full list from See all updates", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    vi.mocked(vi.mocked(useRouter)().push).mockClear();
    const tree = await mount();
    // The phone's own changes before web-only ones, each card naming where
    // it is when that's only one app.
    expect(
      tree.root.findAllByType(ReleaseNoteChangeCard).map((card) => ({
        line: card.props.line,
        place: card.props.place,
        showPlace: card.props.showPlace,
      })),
    ).toEqual(
      whatsNewPreview([NEWEST], "phone").changes.map((change) => ({
        line: change.line,
        place: change.place,
        showPlace: true,
      })),
    );
    const link = tree.root.find(
      (node) =>
        node.props.accessibilityRole === "link" &&
        typeof node.props.onPress === "function",
    );
    act(() => link.props.onPress());
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith("/whats-new");
  });

  it("stays shut once the newest entry is recorded", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, NEWEST_ID);
    const tree = await mount();
    expect(present).not.toHaveBeenCalled();
    expect(shown(tree)).toEqual([]);
  });

  it("shows the newest entry to an install from before the marker existed", async () => {
    bootKeys = ["chat:lastSeen:channel-1"];
    const tree = await mount();
    expect(present).toHaveBeenCalledTimes(1);
    expect(shown(tree)).toEqual([NEWEST]);
  });

  it("never shows on a fresh install's first launch, and records the newest", async () => {
    const tree = await mount();
    expect(present).not.toHaveBeenCalled();
    expect(shown(tree)).toEqual([]);
    expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe(NEWEST_ID);
  });

  it("never shows on a launch the welcome card is due", async () => {
    bootKeys = ["chat:lastSeen:channel-1"];
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    values.set(WELCOME_DUE_STORAGE_KEY, `${USER}:chapter-1:${Date.now()}`);
    const tree = await mount();
    expect(present).not.toHaveBeenCalled();
    expect(shown(tree)).toEqual([]);
    expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe(NEWEST_ID);
  });

  it("records nothing when the sheet never got to open", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    await mount({ sheet: false });
    expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe("2000-01-01#1");
  });

  it("records nothing when unmounted before the open delay ran out", async () => {
    values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <FrappThemeProvider>
          <WhatsNewHost />
        </FrappThemeProvider>,
      );
    });
    // A sign-out, say.
    await act(async () => tree.unmount());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WHATS_NEW_OPEN_DELAY_MS + 10);
    });
    expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe("2000-01-01#1");
  });

  describe("across devices (#4043)", () => {
    it("tells the account when the sheet opens", async () => {
      values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
      await mount();
      expect(present).toHaveBeenCalledTimes(1);
      expect(account.record).toHaveBeenCalledWith(NEWEST_ID);
    });

    it("doesn't open what another device already showed: it records it and marks Settings", async () => {
      values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
      account.state = { settled: true, seen: NEWEST_ID };
      const tree = await mount();
      expect(present).not.toHaveBeenCalled();
      expect(shown(tree)).toEqual([]);
      expect(values.get(WHATS_NEW_SEEN_STORAGE_KEY)).toBe(NEWEST_ID);
      expect(values.get(WHATS_NEW_QUIET_STORAGE_KEY)).toBe("quiet");
      expect(account.record).not.toHaveBeenCalled();
    });

    it("still opens when the account saw only an older entry", async () => {
      values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
      account.state = { settled: true, seen: "2000-01-02#1" };
      await mount();
      expect(present).toHaveBeenCalledTimes(1);
    });

    it("waits for the account, then goes by the phone's marker when it can't be read", async () => {
      values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
      account.state = { settled: false, seen: undefined };
      const tree = await mount();
      expect(present).not.toHaveBeenCalled();

      account.state = { settled: true, seen: undefined };
      await act(async () => {
        tree.update(
          <FrappThemeProvider>
            <WhatsNewHost />
          </FrappThemeProvider>,
        );
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(WHATS_NEW_OPEN_DELAY_MS + 10);
      });
      expect(present).toHaveBeenCalledTimes(1);
    });

    it("drops an earlier quiet mark once its own sheet shows the notes", async () => {
      values.set(WHATS_NEW_SEEN_STORAGE_KEY, "2000-01-01#1");
      values.set(WHATS_NEW_QUIET_STORAGE_KEY, "quiet");
      await mount();
      expect(present).toHaveBeenCalledTimes(1);
      expect(values.get(WHATS_NEW_QUIET_STORAGE_KEY)).toBe("none");
    });

    it("drops a quiet mark the signed-in account doesn't back (another account's)", async () => {
      values.set(WHATS_NEW_SEEN_STORAGE_KEY, NEWEST_ID);
      values.set(WHATS_NEW_QUIET_STORAGE_KEY, "quiet");
      account.state = { settled: true, seen: null };
      await mount();
      expect(values.get(WHATS_NEW_QUIET_STORAGE_KEY)).toBe("none");
    });

    it("keeps a fresh install's first launch quiet, with no mark", async () => {
      account.state = { settled: true, seen: NEWEST_ID };
      await mount();
      expect(present).not.toHaveBeenCalled();
      expect(values.get(WHATS_NEW_QUIET_STORAGE_KEY)).toBeUndefined();
    });
  });
});

/**
 * The first-launch rule needs the phone's keys read before any screen can
 * write chat state, so the root layout starts the read at module load.
 * Started later, a fresh install's first chat would read as an old install.
 */
describe("the boot read", () => {
  it("starts at module load in the root layout", () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../app/_layout.tsx"),
      "utf8",
    );
    expect(source).toMatch(/^void startWhatsNewBootRead\(\);$/m);
  });
});
