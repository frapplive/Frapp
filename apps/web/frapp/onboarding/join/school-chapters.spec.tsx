import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JOIN_WORDS } from "@repo/validation";

/**
 * Your school's chapters on the no-chapter page (#7767): the chapters
 * already on Frapp at the person's school, each opening Paste a link.
 * Chapters and people are made up.
 */
const state = vi.hoisted(() => ({
  schoolChapters: {
    data: [] as unknown[] | undefined,
    isError: false,
    isPending: false,
  },
  offers: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMySchoolChapters: () => state.schoolChapters,
  useCurrentUser: () => ({ data: { display_name: "Jordan Reyes" } }),
  useAccessibleChapters: () => ({ data: [], isLoading: false }),
  useMyPermissions: () => ({
    data: { permissions: ["chat:view"] },
    isLoading: false,
  }),
  usePendingInvites: () => ({ data: state.offers, isLoading: false }),
}));
vi.mock("./join-session", () => ({
  useJoinSession: () => ({
    state: "signed-in",
    user: { id: "u1" },
    recheck: vi.fn(),
  }),
}));
vi.mock("../../gate/use-leave-account", () => ({
  useLeaveAccount: () => ({
    signOut: vi.fn(),
    askToDelete: vi.fn(),
    leaving: null,
    confirmDialog: null,
  }),
}));

const { SchoolChapters } = await import("./school-chapters");
const { NoChapter } = await import("./no-chapter");

const WESTBROOK = {
  id: "ch-west",
  name: "Westbrook",
  org_letters: null,
  member_count: 38,
};

/** The row's name: what it is, and that pressing it asks for an invite. */
const WESTBROOK_ROW = `Westbrook, ${JOIN_WORDS.schoolChapterLine(38)}. ${JOIN_WORDS.askForInvite}`;

beforeEach(() => {
  state.schoolChapters = {
    data: [WESTBROOK],
    isError: false,
    isPending: false,
  };
  state.offers = [];
});
afterEach(cleanup);

describe("SchoolChapters", () => {
  it("lists each chapter with its member count, under the ask", () => {
    render(<SchoolChapters onAsk={vi.fn()} />);

    expect(
      screen.getByRole("region", { name: JOIN_WORDS.schoolChapters }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: WESTBROOK_ROW }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(JOIN_WORDS.schoolChapterLine(38)),
    ).toBeInTheDocument();
    expect(screen.getByText(JOIN_WORDS.askForInvite)).toBeInTheDocument();
  });

  it("a row asks for an invite", async () => {
    const onAsk = vi.fn();
    render(<SchoolChapters onAsk={onAsk} />);

    await userEvent.click(screen.getByRole("button", { name: WESTBROOK_ROW }));

    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["finds none", { data: [], isError: false, isPending: false }],
    ["is still loading", { data: undefined, isError: false, isPending: true }],
    ["fails", { data: undefined, isError: true, isPending: false }],
  ])("draws nothing when the read %s", (_, read) => {
    state.schoolChapters = read;
    const { container } = render(<SchoolChapters onAsk={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing when turned off", () => {
    const { container } = render(
      <SchoolChapters enabled={false} onAsk={vi.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("on the no-chapter page, sits before Paste a link and a row opens the paste field", async () => {
    render(<NoChapter />);

    const row = screen.getByRole("button", { name: WESTBROOK_ROW });
    const paste = screen.getByRole("button", { name: JOIN_WORDS.pasteLink });
    expect(
      row.compareDocumentPosition(paste) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await userEvent.click(row);

    expect(
      screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
    ).toBeInTheDocument();
  });

  it("leaves out a chapter whose invite is already waiting", () => {
    state.schoolChapters = {
      data: [WESTBROOK, { ...WESTBROOK, id: "ch-east", name: "Eastgate" }],
      isError: false,
      isPending: false,
    };
    render(<SchoolChapters invitedChapterIds={["ch-west"]} onAsk={vi.fn()} />);

    expect(
      screen.queryByRole("button", { name: WESTBROOK_ROW }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Eastgate,/ })).toBeVisible();
  });

  it("on the no-chapter page, shows a chapter with an invite waiting once, as its Join", () => {
    state.offers = [
      {
        token: "tok-9",
        chapter_id: "ch-west",
        chapter_name: "Westbrook",
        invited_by: "Marcus Hale",
      },
    ];
    render(<NoChapter />);

    expect(
      screen.getByRole("button", { name: JOIN_WORDS.joinInvite }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: JOIN_WORDS.schoolChapters }),
    ).not.toBeInTheDocument();
  });

  it("on the no-chapter page, holds until the chapters are in, so the buttons never move down", () => {
    state.schoolChapters = { data: undefined, isError: false, isPending: true };
    const { rerender } = render(<NoChapter />);

    expect(
      screen.queryByRole("button", { name: JOIN_WORDS.pasteLink }),
    ).not.toBeInTheDocument();

    state.schoolChapters = {
      data: [WESTBROOK],
      isError: false,
      isPending: false,
    };
    rerender(<NoChapter />);
    expect(
      screen.getByRole("button", { name: WESTBROOK_ROW }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: JOIN_WORDS.pasteLink }),
    ).toBeInTheDocument();
  });

  it("on the no-chapter page, a failed read still lets the page draw", () => {
    state.schoolChapters = { data: undefined, isError: true, isPending: false };
    render(<NoChapter />);

    expect(
      screen.getByRole("button", { name: JOIN_WORDS.pasteLink }),
    ).toBeInTheDocument();
  });

  it("on the no-chapter page, a row puts the cursor back in an open paste field", async () => {
    render(<NoChapter />);
    const row = screen.getByRole("button", { name: WESTBROOK_ROW });
    await userEvent.click(row);
    const field = screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel });
    expect(field).toHaveFocus();

    await userEvent.click(row);
    expect(row).not.toHaveFocus();
    expect(field).toHaveFocus();
  });
});
