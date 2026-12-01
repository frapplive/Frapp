/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Platform } from "react-native";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

/**
 * The New Find a time sheet (#6335), rendered: the times it opens with, what
 * it posts, the checks Post runs, adding and removing times, and what a failed
 * queue leaves behind. Outside iOS a picker is a chip that opens the system
 * dialog, so a picked time is the dialog's `onValueChange`.
 */

vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({ accent: "#DDB844" }),
}));

const successHaptic = vi.fn();
vi.mock("@/lib/haptics", () => ({
  successHaptic: () => successHaptic(),
}));

import {
  NewFindTimeSheet,
  type NewFindTimeSheetProps,
} from "./new-find-time-sheet";

const NOW = new Date(2026, 10, 9, 12, 0, 0, 0);

function render(onPost: NewFindTimeSheetProps["onPost"]): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <NewFindTimeSheet onPost={onPost} now={() => NOW} />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

const field = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onChangeText === "function",
  );

const controls = (tree: ReactTestRenderer, label: string | RegExp) =>
  tree.root.findAll(
    (node) =>
      typeof node.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? node.props.accessibilityLabel === label
        : label.test(node.props.accessibilityLabel)) &&
      typeof node.props.onPress === "function" &&
      typeof node.type === "string",
  );

const chips = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onSelect === "function",
  );

const postButton = (tree: ReactTestRenderer) =>
  tree.root.find(
    (node) =>
      node.props.label !== undefined &&
      /Post/.test(String(node.props.label)) &&
      typeof node.type === "function",
  );

function type(tree: ReactTestRenderer, label: string, text: string) {
  act(() => field(tree, label).props.onChangeText(text));
}

/** Opens a time's day picker and picks `day`, as the Android dialog would. */
function pickDay(tree: ReactTestRenderer, index: number, day: Date) {
  const open = vi.mocked(DateTimePickerAndroid.open);
  open.mockClear();
  act(() =>
    controls(tree, new RegExp(`^Time ${index} day, `))[0]!.props.onPress(),
  );
  const args = open.mock.calls[0]![0] as {
    onValueChange: (event: unknown, picked: Date) => void;
  };
  act(() => args.onValueChange({ type: "set" }, day));
}

const queued = () =>
  vi.fn<NewFindTimeSheetProps["onPost"]>(async () => ({ ok: true as const }));

// The Android chips, which a test can press; iOS draws the native pill.
const originalOS = Platform.OS;
beforeAll(() => {
  Object.defineProperty(Platform, "OS", { value: "android" });
});
afterAll(() => {
  Object.defineProperty(Platform, "OS", { value: originalOS });
});

beforeEach(() => {
  successHaptic.mockReset();
});

describe("New Find a time sheet (#6335)", () => {
  it("opens on three evenings from tomorrow, an hour long, closing in three days", async () => {
    const onPost = queued();
    const tree = render(onPost);
    expect(controls(tree, /^Time \d day, /)).toHaveLength(3);
    // At the minimum, a time can't be taken away.
    expect(controls(tree, /^Remove time/)).toHaveLength(0);
    expect(
      controls(tree, "More options: Answers close in 3 days"),
    ).toHaveLength(1);

    type(tree, "Title", "  Formal planning ");
    type(tree, "Details", "Pick what works.");
    await act(async () => postButton(tree).props.onPress());

    expect(onPost).toHaveBeenCalledTimes(1);
    const card = onPost.mock.calls[0]![0];
    expect(card.content).toBe("Formal planning");
    expect(card.payload.title).toBe("Formal planning");
    expect(card.payload.note).toBe("Pick what works.");
    expect(card.payload.duration_minutes).toBe(60);
    expect(card.payload.options.map((o) => o.starts_at)).toEqual([
      new Date(2026, 10, 10, 19).toISOString(),
      new Date(2026, 10, 11, 19).toISOString(),
      new Date(2026, 10, 12, 19).toISOString(),
    ]);
    expect(card.payload.closes_at).toBe(
      new Date(NOW.getTime() + 3 * 24 * 60 * 60_000).toISOString(),
    );
    expect(successHaptic).toHaveBeenCalledTimes(1);
    // Posted, the draft goes.
    expect(field(tree, "Title").props.value).toBe("");
    act(() => tree.unmount());
  });

  it("says what stops Post only once it is pressed, then follows the draft", async () => {
    const onPost = queued();
    const tree = render(onPost);
    expect(screenText(tree)).not.toContain("Add a title.");
    await act(async () => postButton(tree).props.onPress());
    expect(onPost).not.toHaveBeenCalled();
    expect(screenText(tree)).toContain("Add a title.");
    type(tree, "Title", "Formal");
    expect(screenText(tree)).not.toContain("Add a title.");

    // Two times on the same day and hour, and one already gone.
    pickDay(tree, 2, new Date(2026, 10, 10));
    pickDay(tree, 3, new Date(2026, 10, 8));
    const shown = screenText(tree);
    expect(shown).toContain("This time is already listed.");
    expect(shown).toContain("Pick a time that hasn't passed.");
    await act(async () => postButton(tree).props.onPress());
    expect(onPost).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it("adds times up to eight and takes them away down to three", () => {
    const tree = render(queued());
    for (let i = 0; i < 5; i += 1) {
      act(() => controls(tree, "Add time")[0]!.props.onPress());
    }
    expect(controls(tree, /^Time \d day, /)).toHaveLength(8);
    expect(controls(tree, "Add time")).toHaveLength(0);
    expect(screenText(tree)).toContain("Find a time can offer up to 8 times.");
    expect(controls(tree, /^Remove time/)).toHaveLength(8);
    act(() => controls(tree, "Remove time 8")[0]!.props.onPress());
    expect(controls(tree, /^Time \d day, /)).toHaveLength(7);
    expect(controls(tree, "Add time")).toHaveLength(1);
    act(() => tree.unmount());
  });

  it("posts the length and the close the member picked", async () => {
    const onPost = queued();
    const tree = render(onPost);
    type(tree, "Title", "Formal");
    act(() => chips(tree, "Length").props.onSelect("90"));
    act(() =>
      controls(
        tree,
        "More options: Answers close in 3 days",
      )[0]!.props.onPress(),
    );
    act(() => chips(tree, "Answers close in").props.onSelect("never"));
    await act(async () => postButton(tree).props.onPress());
    const card = onPost.mock.calls[0]![0];
    expect(card.payload.duration_minutes).toBe(90);
    expect(card.payload.closes_at).toBeUndefined();
    act(() => tree.unmount());
  });

  it("keeps the draft and says why when the outbox refuses it", async () => {
    const onPost = vi.fn<NewFindTimeSheetProps["onPost"]>(async () => ({
      ok: false as const,
      error: "Couldn't post Find a time. Try again.",
    }));
    const tree = render(onPost);
    type(tree, "Title", "Formal");
    await act(async () => postButton(tree).props.onPress());
    expect(screenText(tree)).toContain("Couldn't post Find a time. Try again.");
    expect(field(tree, "Title").props.value).toBe("Formal");
    expect(successHaptic).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });
});
