import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Your chapters" on the web (Cutover 4.4 #6562, restyled in 4.6 #6564):
 * the member's chapters as houses on one street. People are made up.
 */
const state = vi.hoisted(() => ({
  select: vi.fn<(id: string) => Promise<boolean>>(async () => true),
  street: {} as Record<string, unknown>,
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentUser: () => ({ data: { id: "u1", display_name: "Jordan Reyes" } }),
  useChapterStreet: () => state.street,
  useChapterAccent: () => null,
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));

const { CHAPTER_STREET_WORDS, CHOOSE_CHAPTER_WORDS } = await import(
  "@repo/validation"
);
const { ChooseChapterPage } = await import("./choose-chapter-page");

const member = (id: string, name: string) =>
  ({
    chapter_id: id,
    member_id: `m-${id}`,
    role_ids: [],
    has_completed_onboarding: true,
    chapter: { id, name, university: "State University" },
  }) as never;
const memberships = [
  member("c-north", "Northfield"),
  member("c-ifc", "Interfraternity Council"),
];

beforeEach(() => {
  vi.clearAllMocks();
  state.select.mockImplementation(async () => true);
  state.street = {
    "c-north": { house: undefined, members: 47, unread: 12 },
    "c-ifc": { house: undefined, members: 23, unread: 0 },
  };
});
afterEach(cleanup);

describe("Your chapters on the web (#6564)", () => {
  it("asks where to, with each chapter's counts", () => {
    render(<ChooseChapterPage memberships={memberships} />);
    expect(screen.getByText(CHAPTER_STREET_WORDS.eyebrow)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Where to, Jordan?" }),
    ).toBeInTheDocument();
    expect(screen.getByText("47 members")).toBeInTheDocument();
    expect(screen.getByText("12 new")).toBeInTheDocument();
    expect(screen.getByText("23 members")).toBeInTheDocument();
    expect(screen.queryByText("0 new")).toBeNull();
  });

  it("outlines the first, a press outlines another, and Open opens it", async () => {
    render(<ChooseChapterPage memberships={memberships} />);
    expect(
      screen.getByRole("button", { name: "Open Northfield" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /^Interfraternity Council/ }),
    );
    expect(state.select).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Open Interfraternity Council" }),
    );
    expect(state.select).toHaveBeenCalledWith("c-ifc");
  });

  it("says so when opening fails", async () => {
    state.select.mockImplementation(async () => false);
    render(<ChooseChapterPage memberships={memberships} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Open Northfield" }),
    );
    await vi.waitFor(() =>
      expect(said.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: CHOOSE_CHAPTER_WORDS.failed,
        }),
      ),
    );
  });

  it("offers joining another chapter", () => {
    render(<ChooseChapterPage memberships={memberships} />);
    expect(
      screen.getByRole("button", { name: CHAPTER_STREET_WORDS.another }),
    ).toBeInTheDocument();
  });
});
