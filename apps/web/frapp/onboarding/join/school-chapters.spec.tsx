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
  },
}));

vi.mock("next/navigation", () => ({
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
  usePendingInvites: () => ({ data: [], isLoading: false }),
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

beforeEach(() => {
  state.schoolChapters = { data: [WESTBROOK], isError: false };
});
afterEach(cleanup);

describe("SchoolChapters", () => {
  it("lists each chapter with its member count, under the ask", () => {
    render(<SchoolChapters onAsk={vi.fn()} />);

    expect(
      screen.getByRole("region", { name: JOIN_WORDS.schoolChapters }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Westbrook" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(JOIN_WORDS.schoolChapterLine(38)),
    ).toBeInTheDocument();
    expect(screen.getByText(JOIN_WORDS.askForInvite)).toBeInTheDocument();
  });

  it("a row asks for an invite", async () => {
    const onAsk = vi.fn();
    render(<SchoolChapters onAsk={onAsk} />);

    await userEvent.click(screen.getByRole("button", { name: "Westbrook" }));

    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["finds none", { data: [], isError: false }],
    ["is still loading", { data: undefined, isError: false }],
    ["fails", { data: undefined, isError: true }],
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

    const row = screen.getByRole("button", { name: "Westbrook" });
    const paste = screen.getByRole("button", { name: JOIN_WORDS.pasteLink });
    expect(
      row.compareDocumentPosition(paste) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await userEvent.click(row);

    expect(
      screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
    ).toBeInTheDocument();
  });
});
