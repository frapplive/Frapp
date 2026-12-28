import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type NoteRow,
  RECORDING_SCREEN_WORDS as WORDS,
  type useRecordingScreen,
} from "@repo/hooks/meeting-capture";

const copy = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/copy", () => ({ copyText: copy }));

import { RecordingNotes } from "./notes";

/**
 * Notes taken while the web records a meeting (#8011). How a note is kept,
 * sent and tried again is `useRecordingScreen`'s; these pin the list and the
 * line that adds one.
 */
const note = (text: string, over: Partial<NoteRow> = {}): NoteRow => ({
  time: "7:02 PM",
  text,
  state: "saved",
  why: null,
  key: null,
  ...over,
});
const screenOf = (
  over: Partial<ReturnType<typeof useRecordingScreen>> = {},
) => ({
  notes: [] as NoteRow[],
  canNote: true,
  draft: "",
  write: vi.fn(),
  unsaved: false,
  add: vi.fn(() => true),
  retry: vi.fn(),
  remove: vi.fn(),
  ...over,
});
const show = (over: Parameters<typeof screenOf>[0]) => {
  const kept = screenOf(over);
  const onAdded = vi.fn();
  render(
    <RecordingNotes screen={kept} canAdd={kept.canNote} onAdded={onAdded} />,
  );
  return { ...kept, onAdded };
};
const field = () => screen.getByRole("textbox", { name: WORDS.addNoteLabel });

beforeEach(() => copy.mockReset());
afterEach(cleanup);

describe("the notes of a recording", () => {
  it("lists each under its time, the line that adds one last", () => {
    show({ notes: [note("Kitchen crews vote: 31 to 5"), note("Dues at 9")] });
    const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
    expect(rows[0]).toContain("7:02 PM");
    expect(rows[0]).toContain("Kitchen crews vote: 31 to 5");
    expect(
      screen.getByText("Dues at 9").compareDocumentPosition(field()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("is the list alone once a note can't be added", () => {
    show({ canNote: false, notes: [note("Dues at 9")] });
    expect(screen.getByText("Dues at 9")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("saves at Enter or the arrow, and leaves the caret for the next one", async () => {
    const taking = show({ draft: "Dues at 9" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(taking.add).toHaveBeenCalledTimes(1);
    expect(taking.onAdded).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: WORDS.saveNote }));
    expect(taking.add).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(field());
  });

  it("keeps Shift Enter, and an Enter that picks a character, in the note", () => {
    const taking = show({ draft: "Dues" });
    fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
    expect(taking.add).not.toHaveBeenCalled();
  });

  it("has nothing to save, and says nothing was, until there are words", () => {
    const taking = show({ add: vi.fn(() => false) });
    expect(screen.queryByRole("button", { name: WORDS.saveNote })).toBeNull();
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(taking.onAdded).not.toHaveBeenCalled();
  });

  it("tries a note that didn't save again", async () => {
    const taking = show({
      notes: [note("Dues at 9", { state: "failed", key: 1 })],
    });
    expect(screen.getByText(WORDS.noteNotSaved)).toBeTruthy();
    expect(screen.getByText(WORDS.noteNotSavedSaid("Dues at 9"))).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: WORDS.retryNote }),
    );
    expect(taking.retry).toHaveBeenCalledTimes(1);
  });

  it("gives a refused note's words back, or takes it off the list", async () => {
    const taking = show({
      notes: [
        note("Dues at 9", { state: "refused", key: 4, why: "It is too long." }),
      ],
    });
    expect(screen.getByText("It is too long.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: WORDS.retryNote })).toBeNull();
    const menu = () =>
      userEvent.click(screen.getByRole("button", { name: /Dues at 9/ }));
    await menu();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: WORDS.copyNote }),
    );
    expect(copy.mock.calls[0]?.[0]).toBe("Dues at 9");
    await menu();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: WORDS.removeNote }),
    );
    expect(taking.remove).toHaveBeenCalledWith(4);
  });
});
