import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RELEASE_NOTES,
  allReleaseNoteChanges,
  formatReleaseNoteDate,
  releaseNoteVersion,
} from "@repo/validation";

const state = vi.hoisted(() => ({ record: vi.fn(), push: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/x/whats-new",
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@repo/hooks", () => ({
  useRecordWhatsNewSeen: () => ({ mutate: state.record }),
}));

import { readWhatsNewSeen, resetWhatsNewForTests } from "@/lib/whats-new";
import { WhatsNewPage } from "./whats-new-page";

/** What's new as a page in the new Frapp (3H, #7693; board P3HWhatsNew). */
describe("WhatsNewPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetWhatsNewForTests();
    state.record.mockReset();
    state.push.mockReset();
  });

  const total = allReleaseNoteChanges().length;
  const search = () =>
    screen.getByPlaceholderText(`Search ${total} changes`);

  it("lists every change under its day, newest day first", () => {
    render(<WhatsNewPage />);
    const newest = RELEASE_NOTES[0]!;
    const day = screen.getByRole("region", {
      name: formatReleaseNoteDate(newest.date),
    });
    expect(within(day).getByText(newest.changes[0] ?? newest.web![0]!)).toBeInTheDocument();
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
    const line = allReleaseNoteChanges()[0]!.line;
    fireEvent.change(search(), { target: { value: line } });
    expect(screen.getAllByRole("listitem").length).toBeLessThan(total);
    expect(screen.getAllByText(line).length).toBeGreaterThan(0);

    fireEvent.change(search(), { target: { value: "zzqx no such change" } });
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.getByText('Nothing for "zzqx no such change"')).toBeInTheDocument();
  });

  it("closes to chat, as every page that closes does", () => {
    render(<WhatsNewPage />);
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(state.push).toHaveBeenCalledWith("/chat");
  });
});
