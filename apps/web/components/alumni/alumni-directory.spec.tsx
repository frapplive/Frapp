import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { networkMock } from "@/tests/network";

/**
 * #2484 — alumni rows open the member detail sheet.
 *
 * The Actives tab used to list every alumnus as well, and its detail sheet is
 * where roles are assigned. Now that alumni are only here, a row that opened
 * nothing would leave an officer no way on web to correct a mistaken Alumni
 * role. The offline read path has its own file
 * (`alumni-directory-offline.spec.tsx`).
 */

const { mockOffline } = vi.hoisted(() => ({ mockOffline: { value: false } }));

const ALUMNI = [
  {
    id: "al-1",
    user_id: "u-1",
    display_name: "Charles Whitmore III",
    bio: "Still reads the minutes.",
    avatar_url: null,
    graduation_year: 2019,
    current_city: "Boston",
    current_company: "Acme",
    email: "charles@example.test",
    is_alumni: true,
  },
];

const alumniRead = {
  data: ALUMNI as unknown,
  isPending: false,
  isError: false,
  isSuccess: true,
  isPlaceholderData: false,
  refetch: vi.fn(),
};

vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
}));
beforeEach(() => window.history.replaceState(null, "", "/members?tab=alumni"));

vi.mock("@repo/hooks", () => ({
  useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  // The List/Grid pick is kept per viewer (#4175).
  useViewerUserId: () => "viewer-1",
  useAlumni: () => alumniRead,
}));

vi.mock("@/lib/providers/network-provider", () => networkMock(mockOffline));

vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (
    selector: (state: { activeChapterId: string }) => unknown,
  ) => selector({ activeChapterId: "chap-1" }),
}));

vi.mock("@/components/members/member-detail-sheet", () => ({
  MemberDetailSheet: ({
    open,
    userId,
    initialMember,
    points,
  }: {
    open: boolean;
    userId: string | null;
    initialMember?: { display_name?: string } | null;
    points?: number | null;
  }) =>
    open ? (
      <div
        data-testid="detail-sheet"
        data-user-id={userId ?? ""}
        data-points={String(points)}
      >
        {initialMember?.display_name ?? "none"}
      </div>
    ) : null,
}));

import { AlumniDirectory } from "./alumni-directory";
import { pushAddress } from "@/lib/address/address";

beforeEach(() => {
  vi.clearAllMocks();
  mockOffline.value = false;
  alumniRead.data = ALUMNI;
});

describe("AlumniDirectory rows (#2484)", () => {
  it("makes each row a control named for everything it shows", () => {
    render(<AlumniDirectory />);

    expect(
      screen.getByRole("button", {
        name: "Charles Whitmore III, Class of 2019 · Acme · Boston, Still reads the minutes.",
      }),
    ).toBeInTheDocument();
  });

  it("opens the member detail sheet, with no points line for an alumnus", async () => {
    const user = userEvent.setup();
    render(<AlumniDirectory />);

    expect(screen.queryByTestId("detail-sheet")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: /^Charles Whitmore III,/ }),
    );

    const sheet = screen.getByTestId("detail-sheet");
    expect(sheet).toHaveTextContent("Charles Whitmore III");
    // The sheet reads the profile by user id itself (#3726).
    expect(sheet).toHaveAttribute("data-user-id", "u-1");
    expect(sheet).toHaveAttribute("data-points", "undefined");
  });

  it("keeps the sheet on the member after they leave the alumni list", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AlumniDirectory />);
    await user.click(
      screen.getByRole("button", { name: /^Charles Whitmore III,/ }),
    );

    // An officer revoked the Alumni role from the sheet; the refetched list
    // no longer holds him, and the sheet he is being edited in stays his.
    alumniRead.data = [];
    rerender(<AlumniDirectory />);

    expect(screen.getByTestId("detail-sheet")).toHaveTextContent(
      "Charles Whitmore III",
    );
  });
});

describe("AlumniDirectory's filters (#6265)", () => {
  type User = ReturnType<typeof userEvent.setup>;
  const filterButton = () =>
    screen.getByRole("button", { name: /^Filter alumni/ });

  /** Picks one of a Filter menu row's options, by keyboard as jsdom needs. */
  async function pick(user: User, row: string, option: string) {
    if (screen.queryAllByRole("menu").length === 0) {
      await user.click(filterButton());
    }
    screen.getByRole("menuitem", { name: new RegExp(`^${row}`) }).focus();
    await user.keyboard("{ArrowRight}");
    await user.click(
      await screen.findByRole("menuitemradio", { name: option }),
    );
    for (let i = 0; i < 3 && screen.queryAllByRole("menu").length > 0; i++) {
      await user.keyboard("{Escape}");
    }
  }

  beforeEach(() => {
    alumniRead.data = [
      ...ALUMNI,
      {
        ...ALUMNI[0]!,
        id: "al-2",
        user_id: "u-2",
        display_name: "Dana Ortiz",
        bio: null,
        graduation_year: 2021,
        current_city: "boston",
        current_company: "Globex",
      },
      {
        ...ALUMNI[0]!,
        id: "al-3",
        user_id: "u-3",
        display_name: "Eli Park",
        bio: null,
        graduation_year: 2021,
        current_city: "Denver",
        current_company: null,
      },
    ];
  });

  it("draws nothing over the rows at rest: one Filter menu in the header", async () => {
    const user = userEvent.setup();
    render(<AlumniDirectory />);

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
    await user.click(filterButton());
    expect(
      screen
        .getAllByRole("menuitem")
        .map((item) => item.querySelector("span")?.textContent),
    ).toEqual(["Graduation year", "City", "Company"]);
  });

  it("offers what the alumni have, one option per place", async () => {
    const user = userEvent.setup();
    render(<AlumniDirectory />);
    await user.click(filterButton());
    screen.getByRole("menuitem", { name: /^City/ }).focus();
    await user.keyboard("{ArrowRight}");

    expect(
      (await screen.findAllByRole("menuitemradio")).map((o) => o.textContent),
    ).toEqual(["Any city", "Boston", "Denver"]);
  });

  it("narrows the list on a pick, shows it as a chip, and clears", async () => {
    const user = userEvent.setup();
    render(<AlumniDirectory />);

    await pick(user, "City", "Boston");
    await pick(user, "Graduation year", "2021");

    expect(filterButton()).toHaveAccessibleName("Filter alumni, 2 on");
    expect(screen.getByText("Dana Ortiz")).toBeInTheDocument();
    expect(screen.queryByText("Charles Whitmore III")).toBeNull();
    expect(screen.queryByText("Eli Park")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Remove filter City: Boston" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Clear all/ }));
    expect(filterButton()).toHaveAccessibleName("Filter alumni");
    expect(screen.getByText("Eli Park")).toBeInTheDocument();
  });

  it("says when nothing matches, with the way back out", async () => {
    const user = userEvent.setup();
    render(<AlumniDirectory />);

    await pick(user, "City", "Denver");
    await pick(user, "Company", "Acme");

    expect(screen.queryByText("Eli Park")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Eli Park")).toBeInTheDocument();
  });

  it("opens an alumnus the filters hide, rather than calling them gone", async () => {
    const user = userEvent.setup();
    render(<AlumniDirectory />);
    await pick(user, "City", "Boston");
    expect(screen.queryByText("Eli Park")).toBeNull();

    act(() => pushAddress({ member: "u-3" }));

    expect(screen.queryByText(/isn.t in the directory/)).toBeNull();
    expect(screen.getByTestId("detail-sheet")).toHaveAttribute(
      "data-user-id",
      "u-3",
    );
  });

  it("leaves the Filter button out while no alumnus has a year, city or company", () => {
    alumniRead.data = [
      {
        ...ALUMNI[0]!,
        graduation_year: null,
        current_city: null,
        current_company: null,
      },
    ];
    render(<AlumniDirectory />);

    expect(screen.queryByRole("button", { name: /^Filter alumni/ })).toBeNull();
  });
});
