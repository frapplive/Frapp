import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RELEASE_NOTES, releaseNoteVersion } from "@repo/validation";

// Notes of this spec's own: CI doesn't run it when only the real list changes (#8814).
const notes = vi.hoisted(() => [
  {
    date: "2026-12-03",
    title: "Newest",
    changes: ["Chat: a deleted message now disappears."],
  },
  {
    date: "2026-12-02",
    title: "Before it",
    changes: ["Calendar: events now show who is going."],
  },
]);
vi.mock("@repo/validation", async () => ({
  ...(await vi.importActual<typeof import("@repo/validation")>(
    "@repo/validation",
  )),
  RELEASE_NOTES: Object.freeze(notes),
}));

const state = vi.hoisted(() => ({
  pathname: "/messages",
  record: vi.fn(),
  accountSeen: undefined as string | null | undefined,
  house: false,
  pageSeen: true,
}));

vi.mock("../new-version/use-page-seen", () => ({
  usePageSeen: () => state.pageSeen,
}));

vi.mock("../house/house", () => ({ useHouseOverApp: () => state.house }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
  }: {
    href: string;
    children: string;
    onClick?: () => void;
  }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (pick: (s: { activeChapterId: string }) => unknown) =>
    pick({ activeChapterId: "c1" }),
}));
vi.mock("@repo/hooks", () => ({
  useAccessibleChapters: () => ({ data: [{ chapter_id: "c1" }] }),
  useAccountWhatsNewSeen: () => ({ settled: true, seen: state.accountSeen }),
  // An account from long before any entry: an existing install.
  useCurrentUser: () => ({
    data: { id: "u1", created_at: "2020-01-01T00:00:00Z" },
  }),
  useRecordWhatsNewSeen: () => ({ mutate: state.record }),
}));

import {
  WHATS_NEW_SEEN_STORAGE_KEY,
  readWhatsNewSeen,
  resetWhatsNewForTests,
} from "@/lib/whats-new";
import { useWhatsNewUnread } from "@/lib/whats-new-unread";
import { WhatsNewHost, WHATS_NEW_OPEN_DELAY_MS } from "./whats-new-host";

function UnreadProbe() {
  return <span>{useWhatsNewUnread() ? "unread" : "read"}</span>;
}

/** What's new opening by itself in the new Frapp (#6447), on today's rule. */
describe("WhatsNewHost", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    resetWhatsNewForTests();
    state.pathname = "/messages";
    state.accountSeen = undefined;
    state.house = false;
    state.pageSeen = true;
    state.record.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const wait = () =>
    act(() => {
      vi.advanceTimersByTime(WHATS_NEW_OPEN_DELAY_MS);
    });

  it("opens the newest entry after its beat, and records it here and on the account", async () => {
    render(<WhatsNewHost />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await wait();
    expect(
      screen.getByRole("dialog", { name: "What's new" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "See all updates" }),
    ).toHaveAttribute("href", "/whats-new");
    const newest = releaseNoteVersion(RELEASE_NOTES[0]!);
    expect(readWhatsNewSeen()).toBe(newest);
    expect(state.record).toHaveBeenCalledWith(newest);
  });

  it("waits for a page that loaded while hidden to be looked at", async () => {
    state.pageSeen = false;
    const { rerender } = render(<WhatsNewHost />);
    await wait();
    expect(state.record).not.toHaveBeenCalled();
    state.pageSeen = true;
    rerender(<WhatsNewHost />);
    await wait();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("waits for the house to be off the app before its beat begins", async () => {
    state.house = true;
    const { rerender } = render(<WhatsNewHost />);
    await wait();
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
    state.house = false;
    rerender(<WhatsNewHost />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await wait();
    expect(screen.getByRole("dialog", { name: "What's new" })).toBeTruthy();
  });

  it("stands down on the notes themselves, and leaves What's new marked", async () => {
    state.pathname = "/whats-new";
    render(
      <>
        <WhatsNewHost />
        <UnreadProbe />
      </>,
    );
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("unread")).toBeInTheDocument();
  });

  it("stands down while another dialog is up", async () => {
    render(
      <>
        <div role="dialog" aria-label="Something the member opened" />
        <WhatsNewHost />
      </>,
    );
    await wait();
    expect(screen.queryByRole("dialog", { name: "What's new" })).toBeNull();
  });

  it("opens nothing a second time once this browser has shown the newest", async () => {
    window.localStorage.setItem(
      WHATS_NEW_SEEN_STORAGE_KEY,
      releaseNoteVersion(RELEASE_NOTES[0]!),
    );
    render(<WhatsNewHost />);
    await wait();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
