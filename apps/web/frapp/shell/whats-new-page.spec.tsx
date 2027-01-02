import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FRESH_RELEASE_NOTE_CAPTION,
  RELEASE_NOTES,
  freshReleaseLinesIn,
  allReleaseNoteChanges,
  formatReleaseNoteDate,
  releaseNoteVersion,
} from "@repo/validation";

// Notes of this spec's own: CI doesn't run it when only the real list changes (#8814).
const notes = vi.hoisted(() => [
  {
    date: "2026-12-03",
    title: "Newest",
    changes: ["Chat: a deleted message now disappears when you come back."],
    web: ["Members: the roster now sorts by last name."],
  },
  {
    date: "2026-12-02",
    title: "Before it",
    changes: ["Calendar: events now show who is going."],
    phone: ["Chat: long press a message to copy it."],
  },
]);
vi.mock("@repo/validation", async () => ({
  ...(await vi.importActual<typeof import("@repo/validation")>(
    "@repo/validation",
  )),
  RELEASE_NOTES: Object.freeze(notes),
}));

const state = vi.hoisted(() => ({
  record: vi.fn(),
  fresh: [] as readonly string[],
  pageSeen: true,
}));

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../new-version/use-page-seen", () => ({
  usePageSeen: () => state.pageSeen,
}));

vi.mock("@/lib/whats-new-fresh", () => ({
  useFreshReleaseLines: () => state.fresh,
}));

vi.mock("@repo/hooks", () => ({
  useRecordWhatsNewSeen: () => ({ mutate: state.record }),
}));

import { Link } from "@repo/ui/web/page-move";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { readWhatsNewSeen, resetWhatsNewForTests } from "@/lib/whats-new";
import { WhatsNewPage } from "./whats-new-page";

/** What's new as a page in the new Frapp (3H, #7693; board P3HWhatsNew). */
describe("WhatsNewPage", () => {
  it("records nothing as seen until the page is on screen", () => {
    window.localStorage.clear();
    resetWhatsNewForTests();
    state.pageSeen = false;
    const { rerender } = render(<WhatsNewPage />);
    expect(state.record).not.toHaveBeenCalled();
    state.pageSeen = true;
    rerender(<WhatsNewPage />);
    expect(state.record).toHaveBeenCalledTimes(1);
  });

  beforeEach(() => {
    window.localStorage.clear();
    resetWhatsNewForTests();
    state.record.mockReset();
    state.fresh = [];
  });

  const total = allReleaseNoteChanges(RELEASE_NOTES).length;
  const search = () => screen.getByPlaceholderText(`Search ${total} changes`);

  it("lists every change under its day, newest day first", () => {
    render(<WhatsNewPage />);
    const newest = RELEASE_NOTES[0]!;
    const day = screen.getByRole("region", {
      name: formatReleaseNoteDate(newest.date),
    });
    expect(within(day).getByText(newest.changes[0]!)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(total);
  });

  it("records the newest entry as seen, here and on the account", () => {
    render(<WhatsNewPage />);
    const version = releaseNoteVersion(RELEASE_NOTES[0]!);
    expect(readWhatsNewSeen()).toBe(version);
    expect(state.record).toHaveBeenCalledWith(version);
  });

  it("narrows to the changes a search names, and says so when none match", () => {
    render(<WhatsNewPage />);
    const line = allReleaseNoteChanges(RELEASE_NOTES)[0]!.line;
    fireEvent.change(search(), { target: { value: line } });
    expect(screen.getAllByRole("listitem").length).toBeLessThan(total);
    expect(screen.getAllByText(line).length).toBeGreaterThan(0);

    fireEvent.change(search(), { target: { value: "zzqx no such change" } });
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(
      screen.getByText('Nothing for "zzqx no such change"'),
    ).toBeInTheDocument();
  });

  it("takes the middle alone, and its arrow goes back to the page it was opened over", async () => {
    inShell({
      at: "/documents",
      draw: ({ address }) =>
        address === "/whats-new" ? (
          <WhatsNewPage />
        ) : (
          <Link href="/whats-new">What&apos;s new</Link>
        ),
    });
    await userEvent.click(screen.getByText("What's new"));
    await waitFor(() => expect(spotOf(search())).toBe("middle"));
    expect(
      spotOf(screen.getByText("What's new", { selector: "a" })),
    ).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Back to/ }));
    await waitFor(() => expect(shown().address).toBe("/documents"));
  });

  it("sets the lines the latest update brought in semibold, under one caption", () => {
    // One line of an entry that holds others reads as fresh; an entry
    // that is all fresh marks nothing (`freshReleaseNoteLines`).
    const newest = allReleaseNoteChanges(RELEASE_NOTES)[0]!.line;
    state.fresh = [newest];
    const marked = freshReleaseLinesIn(RELEASE_NOTES, state.fresh);
    expect(marked.has(newest)).toBe(true);
    render(<WhatsNewPage />);
    expect(screen.getByText(FRESH_RELEASE_NOTE_CAPTION)).toBeInTheDocument();
    const line = screen.getAllByText(newest)[0]!;
    expect(line).toHaveClass("ui-release-line-says--ink-fresh");
    expect(line.textContent).toContain("New: ");
  });
});
