import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { networkMock } from "@/tests/network";

/**
 * #1621 — the alumni surface must keep cached rows on screen when it goes
 * OFFLINE, per `spec/ui/resilience/connection-state.md` (OFFLINE ⇒ Read Actions "Enabled
 * (from cache)").
 *
 * Since #6265 the surface reads one list, keyed by the chapter alone, and
 * filters it on the device, so going offline keeps the cached rows and the
 * filters keep narrowing them. The card replaces the list only when nothing
 * was ever read for this chapter.
 */

const { mockOffline } = vi.hoisted(() => ({ mockOffline: { value: false } }));

type AlumniQuery = {
  data: unknown;
  // `isPending`, not `isLoading`: `alumni-directory.tsx` branches on the
  // former, so a fixture declaring the latter leaves the loading rung
  // permanently `undefined` and unreachable in every case in this file.
  isPending: boolean;
  isError: boolean;
  isPlaceholderData: boolean;
  refetch: () => void;
};

function read(): AlumniQuery {
  return {
    data: [],
    isPending: false,
    isError: false,
    isPlaceholderData: false,
    refetch: vi.fn(),
  };
}

const baseRead = read();

const ALUMNI = [
  {
    id: "al-1",
    user_id: "u-1",
    display_name: "Ada Lovelace",
    bio: null,
    avatar_url: null,
    graduation_year: 2018,
    current_city: "Austin",
    current_company: "Analytical Engines",
    email: null,
  },
];

vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
}));
beforeEach(() => window.history.replaceState(null, "", "/members?tab=alumni"));

vi.mock("@repo/hooks", () => ({
  useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  // The List/Grid pick is kept per viewer (#4175).
  useViewerUserId: () => "viewer-1",
  useAlumni: () => baseRead,
}));

vi.mock("@/lib/providers/network-provider", () => networkMock(mockOffline));

// Rows open the actives' detail sheet (#2484), which reads a dozen hooks this
// file's `@repo/hooks` mock has no business knowing about. Nothing here opens
// it; `alumni-directory.spec.tsx` covers the rows.
vi.mock("@/components/members/member-detail-sheet", () => ({
  MemberDetailSheet: () => null,
}));

vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (
    selector: (state: { activeChapterId: string }) => unknown,
  ) => selector({ activeChapterId: "chap-1" }),
}));

import { AlumniDirectory } from "./alumni-directory";

beforeEach(() => {
  vi.clearAllMocks();
  mockOffline.value = false;
  Object.assign(baseRead, read());
});

// Shortened by the greenfield Directory lane (#2146) from "Alumni directory
// unavailable offline". The board budgets a state line at six words and this
// screen is already titled Alumni by the tab above it; `writing.md` §7 carries
// the approved string. The cases below are about the reset behaviour, not the
// wording, so the constant moves and nothing else in the suite does.
const OFFLINE_COPY = "Alumni unavailable offline";

// `/^retry/i`, not `/retry now/i`: the same lane moved this screen off the
// whole-screen `OfflineState` (which paints `--card`, the fill the lane just
// deleted from this route) onto `NestedOffline`, whose button reads "Retry".
// The cases care that the control exists and what it resets, not its label.

describe("AlumniDirectory offline read path (#1621)", () => {
  it("keeps rendering cached alumni when it goes offline", () => {
    mockOffline.value = true;
    baseRead.data = ALUMNI;

    render(<AlumniDirectory />);

    expect(screen.queryByText(OFFLINE_COPY)).not.toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
  });

  it("withholds the directory when the read holds nothing", () => {
    mockOffline.value = true;
    baseRead.data = undefined;

    render(<AlumniDirectory />);

    expect(screen.getByText(OFFLINE_COPY)).toBeInTheDocument();
  });

  it("keeps filtering the cached alumni offline (#6265)", async () => {
    const user = userEvent.setup();
    mockOffline.value = true;
    baseRead.data = [
      ...ALUMNI,
      {
        ...ALUMNI[0]!,
        id: "al-2",
        user_id: "u-2",
        display_name: "Grace Hopper",
        current_city: "Arlington",
      },
    ];

    render(<AlumniDirectory />);
    await user.click(screen.getByRole("button", { name: /^Filter alumni/ }));
    screen.getByRole("menuitem", { name: /^City/ }).focus();
    await user.keyboard("{ArrowRight}");
    await user.click(
      await screen.findByRole("menuitemradio", { name: "Austin" }),
    );

    expect(screen.queryByText(OFFLINE_COPY)).not.toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.queryByText("Grace Hopper")).not.toBeInTheDocument();
  });
});
