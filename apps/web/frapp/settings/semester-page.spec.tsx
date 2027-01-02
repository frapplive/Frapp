import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inSettings } from "@/tests/in-settings";
import { EMPTY_PLACES } from "@repo/validation";
import type { SemesterArchive as Archive } from "@repo/hooks/use-semesters";

const state = vi.hoisted(() => ({
  data: undefined as Archive[] | undefined,
  isError: false,
  fetchStatus: "idle" as "idle" | "fetching" | "paused",
  refetch: vi.fn(),
  rollover: vi.fn(),
  rolloverPending: false,
  hold: null as string | null,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
// The draft rule reads these at their own paths, past the barrel.
vi.mock("@repo/hooks/use-semesters", async () =>
  (await import("@repo/hooks/semester-fixtures")).semestersModuleMock(state),
);
vi.mock("@repo/hooks/use-chapters", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/use-chapters")
  >("@repo/hooks/use-chapters");
  return {
    ...actual,
    useCurrentChapter: () => ({
      data: { org_archetype: "nphc", vocabulary: {} },
    }),
  };
});

import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import {
  FALL_2025 as FALL,
  SEMESTER_OFFICER as OFFICER,
  SPRING_2026 as SPRING,
} from "@repo/hooks/semester-fixtures";
import { SemesterPage } from "./semester-page";

function renderPage(permissions: string[] = OFFICER, view?: "new-semester") {
  return inSettings(
    `/settings/chapter/semester${view ? `?view=${view}` : ""}`,
    (level) => <SemesterPage context={{ permissions }} {...level} />,
  );
}

const newButton = () => screen.getByRole("button", { name: "New semester" });
const startButton = () => screen.getByRole("button", { name: "Start" });

/** Settings › Semester in the new look (3F4, #7446; R15Settings). */
describe("Semester", () => {
  beforeEach(() => {
    dropAllKeptDrafts();
    state.data = [FALL, SPRING];
    state.isError = false;
    state.fetchStatus = "idle";
    state.rolloverPending = false;
    state.hold = null;
    for (const fn of [state.refetch, state.rollover, toast]) fn.mockReset();
    state.rollover.mockResolvedValue({});
  });

  it("says since when this semester runs and lists the archives, newest first", () => {
    renderPage();
    expect(screen.getByText(/^Since Sunday, May 10/)).toBeInTheDocument();
    const names = screen
      .getAllByText(/^(Spring 2026|Fall 2025)$/)
      .map((node) => node.textContent);
    expect(names).toEqual(["Spring 2026", "Fall 2025"]);
    expect(screen.getByText(/^January 12.* to May 9/)).toBeInTheDocument();
  });

  it("draws the archive in its loaded shape while it loads", () => {
    state.data = undefined;
    state.fetchStatus = "fetching";
    renderPage();
    expect(screen.getByLabelText("Loading archives")).toBeInTheDocument();
    expect(screen.queryByText(/^Since/)).toBeNull();
  });

  it("says a failed read, and tries again", async () => {
    state.data = undefined;
    state.isError = true;
    renderPage();
    expect(
      screen.getByText("Couldn't load past semesters"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("says when no semester has ended yet", () => {
    state.data = [];
    renderPage();
    expect(screen.getByText("Since the chapter joined")).toBeInTheDocument();
    expect(screen.getByText(EMPTY_PLACES.records.line)).toBeInTheDocument();
  });

  it("offers New semester only to who can start one", () => {
    renderPage(["members:view"]);
    expect(screen.queryByRole("button", { name: "New semester" })).toBeNull();
  });

  it("opens the form from its button, and from a link", async () => {
    const { unmount } = renderPage();
    await userEvent.click(newButton());
    expect(screen.getByLabelText("Name of the semester ending")).toBeVisible();
    unmount();
    renderPage(OFFICER, "new-semester");
    expect(screen.getByLabelText("Name of the semester ending")).toBeVisible();
  });

  it("lands a viewer who can't start one on the Semester page", () => {
    renderPage(["members:view"], "new-semester");
    expect(screen.queryByLabelText("Name of the semester ending")).toBeNull();
    expect(screen.getByText("Archived semesters")).toBeInTheDocument();
  });

  it("keeps the draft on Back, and the button opens it", async () => {
    renderPage(OFFICER, "new-semester");
    await userEvent.type(
      screen.getByLabelText("Name of the semester ending"),
      "Fall 2026",
    );
    await userEvent.click(screen.getByRole("button", { name: "Semester" }));
    expect(screen.queryByRole("button", { name: "New semester" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Open draft" }));
    expect(screen.getByLabelText("Name of the semester ending")).toHaveValue(
      "Fall 2026",
    );
  });

  it("fills the days the archives imply", () => {
    renderPage(OFFICER, "new-semester");
    expect(
      screen.getByRole("button", { name: /First day.*May 10/ }),
    ).toBeInTheDocument();
  });

  it("holds Start until the semester has a name", async () => {
    renderPage(OFFICER, "new-semester");
    expect(startButton()).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(
      screen.getByLabelText("Name of the semester ending"),
      "Fall 2026",
    );
    expect(startButton()).not.toHaveAttribute("aria-disabled");
  });

  it("starts the semester after asking, clears the draft and goes back", async () => {
    renderPage(OFFICER, "new-semester");
    await userEvent.type(
      screen.getByLabelText("Name of the semester ending"),
      "Fall 2026",
    );
    await userEvent.click(
      screen.getByRole("switch", {
        name: "Make every Aspirant a full member",
      }),
    );
    await userEvent.click(startButton());
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("End Fall 2026 and start a new semester?"),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Start new semester" }),
    );
    expect(state.rollover).toHaveBeenCalledWith(
      expect.objectContaining({
        label: "Fall 2026",
        start_date: "2026-05-10",
        promote_new_members: true,
      }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "New semester started. Fall 2026 is archived, and every Aspirant is now a full member.",
      }),
    );
    expect(
      await screen.findByRole("button", { name: "New semester" }),
    ).toBeInTheDocument();
  });

  it("keeps the draft when starting fails, and says so", async () => {
    state.rollover.mockRejectedValue(new Error("boom"));
    renderPage(OFFICER, "new-semester");
    await userEvent.type(
      screen.getByLabelText("Name of the semester ending"),
      "Fall 2026",
    );
    await userEvent.click(startButton());
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Start new semester",
      }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't start a new semester\./),
      }),
    );
    expect(screen.getByLabelText("Name of the semester ending")).toHaveValue(
      "Fall 2026",
    );
  });

  it("holds Start and the switch offline or on a lapsed plan, but keeps typing", async () => {
    state.hold = "You're offline";
    renderPage(OFFICER, "new-semester");
    await userEvent.type(
      screen.getByLabelText("Name of the semester ending"),
      "Fall 2026",
    );
    expect(startButton()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("switch", { name: /full member/ })).toBeDisabled();
  });

  it("holds Start until next month once this month's is spent", () => {
    const now = new Date();
    state.data = [{ ...SPRING, created_at: now.toISOString() }];
    renderPage();
    expect(newButton()).toHaveAttribute("aria-disabled", "true");
    expect(newButton()).toHaveAccessibleDescription(/^From /);
  });

  it("leaves the promotion switch to who can change roles", () => {
    renderPage(["members:view", "semester:rollover"], "new-semester");
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("never promotes for a role that can't see the switch, even from a kept draft", async () => {
    const officer = renderPage(OFFICER, "new-semester");
    await userEvent.type(
      screen.getByLabelText("Name of the semester ending"),
      "Fall 2026",
    );
    await userEvent.click(
      screen.getByRole("switch", {
        name: "Make every Aspirant a full member",
      }),
    );
    officer.unmount();
    renderPage(["members:view", "semester:rollover"], "new-semester");
    expect(screen.getByLabelText("Name of the semester ending")).toHaveValue(
      "Fall 2026",
    );
    expect(screen.queryByRole("switch")).toBeNull();
    await userEvent.click(startButton());
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toMatch(/full member/);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Start new semester" }),
    );
    expect(state.rollover).toHaveBeenCalledWith(
      expect.objectContaining({ promote_new_members: false }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.not.stringMatching(/full member/),
      }),
    );
  });

  it("asks before Discard draft throws it away", async () => {
    renderPage(OFFICER, "new-semester");
    expect(screen.queryByRole("button", { name: "Discard draft" })).toBeNull();
    const name = screen.getByLabelText("Name of the semester ending");
    await userEvent.type(name, "Fall 2026");
    await userEvent.click(
      screen.getByRole("button", { name: "Discard draft" }),
    );
    let dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(
        "The name and dates you entered for the new semester are cleared.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Keep editing" }),
    );
    expect(name).toHaveValue("Fall 2026");
    await userEvent.click(
      screen.getByRole("button", { name: "Discard draft" }),
    );
    dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Discard" }),
    );
    expect(name).toHaveValue("");
  });
});
