import { useState } from "react";
import { AccessibilityInfo } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import type { NoteRow, useRecordingScreen } from "@repo/hooks/meeting-capture";
import { screenText } from "@/test/screen-text";
import { color } from "@repo/theme/phone";
import { FrappUi } from "../ui/provider";
import { RecordingNotes } from "./notes";

type Screen = ReturnType<typeof useRecordingScreen>;

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const add = vi.fn(() => true);
const onAdd = vi.fn();
const retry = vi.fn();
const remove = vi.fn();
const row = (
  time: string | null,
  text: string,
  state: NoteRow["state"] = "saved",
  why: string | null = null,
): NoteRow => ({ time, text, state, why, key: state === "saved" ? null : 7 });

/** The notes piece over a box that holds what is typed, as the screen's hook does. */
function Harness({ notes, canNote }: { notes: NoteRow[]; canNote: boolean }) {
  const [draft, write] = useState("");
  const screen: Screen = {
    notes,
    canNote,
    draft,
    write,
    unsaved: false,
    add: () => {
      add();
      write("");
      return true;
    },
    retry,
    remove,
  };
  return <RecordingNotes screen={screen} onAdd={onAdd} />;
}

function draw(notes: NoteRow[] = [], canNote = true) {
  add.mockClear();
  onAdd.mockClear();
  retry.mockClear();
  remove.mockClear();
  act(() => {
    tree = create(
      <FrappUi>
        <Harness notes={notes} canNote={canNote} />
      </FrappUi>,
    );
  });
}

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : style && typeof style === "object"
      ? (style as Record<string, unknown>)
      : {};
const addButton = () =>
  tree!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === "Add a note" &&
      typeof node.props.onPress === "function",
  )[0];

// Paul, 2026-12-15 (#8045): "the box doesn't expand", "when I hit enter,
// because there's no save button, it disappears". The box itself is the
// page's (`NoteComposer`, `recorder-bar.spec.tsx`); the list opens it.
describe("a recording's notes on the phone", () => {
  it("opens the page's note box from Add a note, and holds no box of its own", () => {
    draw();
    expect(
      tree!.root.findAll(
        (node) => typeof node.type === "string" && node.props.multiline,
      ),
    ).toHaveLength(0);
    act(() => addButton()!.props.onPress());
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
  });

  it("lists each note under its time, a note with no time too", () => {
    draw([
      row(null, "Opened with the roll call"),
      row("7:02 PM", "Budget passed 12 to 3"),
    ]);
    const words = screenText(tree!);
    expect(words).toContain("Opened with the roll call");
    expect(words).toContain("7:02 PM");
    expect(words).toContain("Budget passed 12 to 3");
    expect(words).not.toContain("Not saved");
  });

  it("greys a note the server doesn't hold yet, with nothing else said", () => {
    draw([row("7:02 PM", "Kitchen crews vote", "waiting")]);
    const time = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" && node.props.children === "7:02 PM",
    )[0]!;
    expect(flat(time.props.style).color).toBe(color.textMuted);
    expect(screenText(tree!)).not.toContain("Not saved");
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "Try again",
      ),
    ).toEqual([]);
  });

  it("marks a note that didn't save, in place, with a way to try again", () => {
    const said = vi
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => undefined);
    draw([
      row("7:02 PM", "Kitchen crews vote", "failed"),
      row("7:09 PM", "Formal moves"),
    ]);
    // A screen reader is told, once: nothing on the row would say it.
    expect(said.mock.calls).toEqual([["Not saved: Kitchen crews vote"]]);
    said.mockRestore();
    const words = screenText(tree!);
    expect(words).toContain("Kitchen crews vote");
    expect(words.match(/Not saved/g)).toHaveLength(1);
    const again = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === "Try again" &&
        typeof node.props.onPress === "function",
    );
    expect(again.length).toBeGreaterThan(0);
    act(() => again[0]!.props.onPress({}));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("says why on a note the server refused, with its words to copy and no Try again", () => {
    draw([
      row(
        "7:02 PM",
        "Kitchen crews vote",
        "refused",
        "These minutes are posted.",
      ),
    ]);
    const words = screenText(tree!);
    expect(words).toContain("These minutes are posted.");
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "Try again",
      ),
    ).toEqual([]);
    // Its menu: the row's own "..." (`moreLabel`).
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.props.accessibilityLabel === "string" &&
          node.props.accessibilityLabel.startsWith("More") &&
          typeof node.props.onPress === "function",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("keeps the list and drops Add a note where notes can no longer be taken", () => {
    draw(
      [
        row(
          "7:02 PM",
          "Kitchen crews vote",
          "refused",
          "These minutes are posted.",
        ),
      ],
      false,
    );
    expect(screenText(tree!)).toContain("Kitchen crews vote");
    expect(addButton()).toBeUndefined();
  });
});
