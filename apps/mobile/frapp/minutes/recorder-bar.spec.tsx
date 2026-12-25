import { useState } from "react";
import { Keyboard } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import type { useRecordingScreen } from "@repo/hooks/meeting-capture";
import { MEETING_NOTES_MAX_LENGTH } from "@repo/validation";
import type { RecorderBarView } from "@repo/hooks/recorder-bar-view";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { color, composerAnatomy } from "@repo/theme/phone";
import { BarInPlace } from "../ui/bar-in-place";
import { FrappUi } from "../ui/provider";
import { NoteComposer, recorderBar } from "./recorder-bar";

/**
 * The recorder as the bar at the foot of a meeting's page, and the note box
 * that opens over it, on the keyboard (#8045; Paul, 2026-12-15: the
 * recorder in the header "takes too much space", "it's not telling me
 * anything", the note box "doesn't expand" and "when I hit enter, because
 * there's no save button, it disappears"). Which kind shows when is
 * `bar-view.spec.ts`'s; these pin what each kind puts on the bar.
 */
type Screen = ReturnType<typeof useRecordingScreen>;

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.restoreAllMocks();
});

const on = {
  note: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  end: vi.fn(),
  settings: vi.fn(),
  dismiss: vi.fn(),
};

/** What the recorder asks of the bar: what it holds, and its main button. */
const asked = (view: RecorderBarView, { notes = true } = {}) =>
  recorderBar({
    view,
    levels: [0, 0.5, 1],
    onNote: notes ? on.note : undefined,
    onPause: on.pause,
    onResume: on.resume,
    onEnd: on.end,
    onSettings: on.settings,
    onDismiss: on.dismiss,
  });

function drawBar(view: RecorderBarView, options?: { notes?: boolean }) {
  Object.values(on).forEach((fn) => fn.mockClear());
  act(() => {
    tree = create(
      <FrappUi>
        <BarInPlace asks={asked(view, options)} leave={null} />
      </FrappUi>,
    );
  });
}

/** Every control a finger or a screen reader can press, by its name. */
const buttons = () => [
  ...new Set(
    tree!.root
      .findAll(
        (node) =>
          typeof node.props.onPress === "function" &&
          typeof node.props.accessibilityLabel === "string",
      )
      .map((node) => String(node.props.accessibilityLabel)),
  ),
];
const press = (label: string) =>
  act(() =>
    tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityLabel === label &&
          typeof node.props.onPress === "function",
      )[0]!
      .props.onPress({ nativeEvent: {} }),
  );
const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : style && typeof style === "object"
      ? (style as Record<string, unknown>)
      : {};
/** The problem mark in the warning color: something is wrong. */
const warned = () =>
  drawnSymbols(tree!.root).some(
    (drawn) => drawn.name === "problem" && drawn.color === color.warn,
  );
const held = () =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" && node.props.pointerEvents === "none",
  );

describe("the recorder's bar on the phone", () => {
  it("records: the clock, a note and Pause, and no End meeting to press by mistake", () => {
    drawBar({ kind: "recording", clock: "4:12" });
    expect(screenText(tree!)).toContain("4:12");
    expect(buttons()).toEqual(["Add a note", "Pause"]);
    expect(warned()).toBe(false);
    press("Pause");
    expect(on.pause).toHaveBeenCalledTimes(1);
    press("Add a note");
    expect(on.note).toHaveBeenCalledTimes(1);
  });

  it("leaves the note off where notes can't be taken", () => {
    drawBar({ kind: "recording", clock: "4:12" }, { notes: false });
    expect(buttons()).toEqual(["Pause"]);
  });

  // Paul, 2026-12-15: five to ten seconds with nothing on screen after
  // Record.
  it("is the same bar from the press, its controls grey and held until the microphone opens (#8045)", () => {
    drawBar({ kind: "starting", clock: "0:00" });
    expect(screenText(tree!)).toContain("0:00");
    // The controls are drawn where they will be, and can't be pressed.
    expect(buttons()).toEqual(["Add a note", "Pause"]);
    const group = held().find(
      (node) =>
        node.findAll((inner) => inner.props.accessibilityLabel === "Pause")
          .length,
    );
    expect(group).toBeDefined();
    expect(group!.props.accessibilityElementsHidden).toBe(true);
    // A screen reader hears what is happening, not "Paused".
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === "Getting the microphone ready",
      ),
    ).not.toHaveLength(0);
  });

  it("paused: Resume and End meeting, two taps from recording to ended", () => {
    drawBar({ kind: "paused", clock: "4:12" });
    expect(screenText(tree!)).toContain("4:12");
    // Resume is where Pause was, at the bar's end: a second press in the
    // same place resumes, and never ends the meeting.
    expect(buttons()).toEqual(["End meeting", "Resume"]);
    expect(warned()).toBe(false);
    press("Resume");
    expect(on.resume).toHaveBeenCalledTimes(1);
    press("End meeting");
    expect(on.end).toHaveBeenCalledTimes(1);
  });

  // Paul, 2026-12-15: "it would lag out ... it's not telling me anything".
  it("says the microphone is in use elsewhere, in the warning colour, with Resume and a way to end (#8045)", () => {
    drawBar({ kind: "taken", clock: "4:12" });
    const text = screenText(tree!);
    expect(text).toContain("Mic in use");
    expect(text).toContain("4:12");
    expect(warned()).toBe(true);
    expect(drawnSymbols(tree!.root).map((drawn) => drawn.name)).toContain(
      "problem",
    );
    // Resume can't succeed while the other app holds it: what was recorded
    // must still be savable.
    expect(buttons()).toEqual(["End meeting", "Resume"]);
    // Said when it appears.
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLiveRegion === "polite",
      ),
    ).not.toHaveLength(0);
  });

  it("says the microphone never started, with the way out (#7990)", () => {
    drawBar({ kind: "stalled", clock: "0:00" });
    expect(screenText(tree!)).toContain("Mic hasn't started");
    expect(warned()).toBe(true);
    expect(buttons()).toEqual(["End meeting"]);
  });

  // A second press where Pause just was must never end the meeting, and the
  // bar's main button is right there.
  it("makes End meeting the bar's main button only where nothing was paused", () => {
    expect(asked({ kind: "recording", clock: "4:12" }).main).toBeUndefined();
    expect(asked({ kind: "paused", clock: "4:12" }).main).toBeUndefined();
    expect(asked({ kind: "taken", clock: "4:12" }).main).toBeUndefined();
    expect(asked({ kind: "stalled", clock: "0:00" }).main?.label).toBe(
      "End meeting",
    );
    drawBar({ kind: "stalled", clock: "0:00" });
    press("End meeting");
    expect(on.end).toHaveBeenCalledTimes(1);
  });

  it("says the phone refuses the microphone, and opens Settings", () => {
    drawBar({ kind: "mic_off" });
    expect(screenText(tree!)).toContain("Microphone is off");
    expect(warned()).toBe(true);
    // Dismiss gives the page its own bar back without a trip to Settings.
    expect(buttons()).toEqual(["Dismiss", "Settings"]);
    press("Settings");
    expect(on.settings).toHaveBeenCalledTimes(1);
    press("Dismiss");
    expect(on.dismiss).toHaveBeenCalledTimes(1);
  });
});

const add = vi.fn(() => true);
const onAdded = vi.fn();
const onClose = vi.fn();

function Composer({ view }: { view: RecorderBarView | null }) {
  const [draft, write] = useState("");
  const screen: Screen = {
    notes: [],
    canNote: true,
    draft,
    write,
    unsaved: false,
    add: () => {
      if (!draft.trim()) return false;
      add();
      write("");
      return true;
    },
    retry: vi.fn(),
    remove: vi.fn(),
  };
  return (
    <NoteComposer
      screen={screen}
      view={view}
      levels={[0, 0.5]}
      onAdded={onAdded}
      onClose={onClose}
    />
  );
}

function drawComposer(view: RecorderBarView | null = null) {
  add.mockClear();
  onAdded.mockClear();
  onClose.mockClear();
  act(() => {
    tree = create(
      <FrappUi>
        <Composer view={view} />
      </FrappUi>,
    );
  });
}
const box = () =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      node.props.accessibilityLabel === "Add a note to the recording",
  )[0]!;
const arrow = () =>
  tree!.root.findAll(
    (node) =>
      node.props.testID === "save-note" &&
      typeof node.props.accessibilityLabel === "string",
  )[0]!;

describe("the note box over the keyboard", () => {
  it("opens ready to type, takes a note of any length, and Return is a new line (#8045)", () => {
    drawComposer();
    expect(box().props.autoFocus).toBe(true);
    expect(box().props.multiline).toBe(true);
    // Return adds nothing by itself: only the arrow saves.
    expect(box().props.onSubmitEditing).toBeUndefined();
    // The whole notes' limit, not an agenda item's 200 characters.
    expect(box().props.maxLength).toBe(MEETING_NOTES_MAX_LENGTH);
    // It grows with its words up to a message box's tallest, then scrolls.
    expect(flat(box().props.style).maxHeight).toBe(composerAnatomy.fieldMax);
  });

  it("saves with the arrow, which is grey and still while the box is empty, and stays open for the next note", () => {
    drawComposer();
    expect(arrow().props.accessibilityLabel).toBe("Save note");
    expect(arrow().props.accessibilityState).toEqual({ disabled: true });
    expect(arrow().props.disabled).toBe(true);
    act(() => box().props.onChangeText("Budget\npassed 12 to 3"));
    expect(box().props.value).toBe("Budget\npassed 12 to 3");
    expect(arrow().props.accessibilityState).toEqual({ disabled: false });
    act(() => arrow().props.onPress());
    expect(add).toHaveBeenCalledTimes(1);
    expect(onAdded).toHaveBeenCalledTimes(1);
    expect(box().props.value).toBe("");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves with the keyboard: on blur, and on Android's back, which hides it without a blur", () => {
    const hide: (() => void)[] = [];
    const remove = vi.fn();
    vi.spyOn(Keyboard, "addListener").mockImplementation(((
      name: string,
      listener: () => void,
    ) => {
      if (name === "keyboardDidHide") hide.push(listener);
      return { remove };
    }) as unknown as typeof Keyboard.addListener);
    drawComposer();
    act(() => box().props.onBlur());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(hide).not.toHaveLength(0);
    act(() => hide.forEach((listener) => listener()));
    expect(onClose).toHaveBeenCalledTimes(2);
    act(() => tree!.unmount());
    tree = undefined;
    expect(remove).toHaveBeenCalled();
  });

  it("leads with Back, which closes it", () => {
    drawComposer();
    const [back] = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Back",
    );
    act(() => back!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("still says the recording is on, since the box covers the bar", () => {
    drawComposer({ kind: "recording", clock: "4:12" });
    expect(screenText(tree!)).toContain("4:12");
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "Recording",
      ),
    ).not.toHaveLength(0);
  });

  it("says so in the box when the microphone is taken while a note is typed (#8045)", () => {
    drawComposer({ kind: "taken", clock: "4:12" });
    expect(screenText(tree!)).toContain("Mic in use");
    expect(drawnSymbols(tree!.root).map((drawn) => drawn.name)).toContain(
      "problem",
    );
  });

  it("says nothing about a recorder when nothing records", () => {
    drawComposer(null);
    expect(screenText(tree!)).not.toContain("0:00");
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === "Recording" ||
          node.props.accessibilityLabel === "Paused",
      ),
    ).toHaveLength(0);
  });
});
