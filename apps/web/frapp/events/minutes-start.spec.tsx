import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventPage } from "@repo/hooks/event-page";

/**
 * Start minutes at the head's right while a meeting is on (Paul,
 * 2026-12-15: "one Start that then offers Record or Write by hand"), the
 * phone's `minutes-bar.tsx`. When it shows is `useMinutesBar`'s, specified
 * where it lives; these pin the button, its menu and what each row does.
 */
const state = vi.hoisted(() => ({
  bar: null as { line: string | null; draftId: string | null } | null,
  start: vi.fn(),
  openEditor: vi.fn(),
  openUpload: vi.fn(),
  offered: true,
}));

vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  useMinutesBar: () => state.bar,
}));
vi.mock("@repo/hooks/start-minutes", () => ({
  MinutesStartError: class extends Error {},
  useStartMinutes: () => ({ start: state.start, isPending: false }),
}));
vi.mock("./minutes-not-yet", () => ({
  openMinutesEditor: state.openEditor,
}));
vi.mock("./recording-upload", () => ({
  useRecordingUpload: () => ({
    offered: state.offered,
    button: null,
    open: state.openUpload,
    line: null,
    dialogs: null,
  }),
}));

import { useMinutesStartButton } from "./minutes-start";

type Ready = Extract<EventPage, { status: "ready" }>;
const PAGE = {
  status: "ready",
  phase: "live",
  event: { id: "e1", name: "Chapter" },
} as unknown as Ready;

function Host() {
  return <>{useMinutesStartButton(PAGE).node}</>;
}

beforeEach(() => {
  state.bar = null;
  state.offered = true;
  state.start.mockReset();
  state.openEditor.mockReset();
  state.openUpload.mockReset();
});
afterEach(cleanup);

describe("Start minutes on the web", () => {
  it("draws nothing when it doesn't show", () => {
    render(<Host />);
    expect(screen.queryByRole("button", { name: "Start minutes" })).toBeNull();
  });

  it("asks Write by hand or Upload a recording, and starts the minutes for Write by hand", async () => {
    state.bar = { line: null, draftId: null };
    state.start.mockResolvedValue({ id: "m9", eventName: "Chapter", existing: false });
    const user = userEvent.setup();
    render(<Host />);
    expect(screen.queryByText("Nobody yet")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Start minutes" }));
    expect(await screen.findAllByRole("menuitem")).toHaveLength(2);
    screen.getByRole("menuitem", { name: "Upload a recording" });
    await user.click(screen.getByRole("menuitem", { name: "Write by hand" }));
    expect(state.start).toHaveBeenCalledWith({
      kind: "event",
      event: { id: "e1", name: "Chapter" },
    });
    expect(state.openEditor).toHaveBeenCalledWith("m9");
  });

  it("reads Minutes on the officer's own draft and opens it without starting another", async () => {
    state.bar = { line: "You're writing them", draftId: "m1" };
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Minutes" }));
    await user.click(await screen.findByRole("menuitem", { name: "Write by hand" }));
    expect(state.start).not.toHaveBeenCalled();
    expect(state.openEditor).toHaveBeenCalledWith("m1");
  });

  it("hands Upload a recording to the upload's own steps, and leaves it out where uploads aren't offered", async () => {
    state.bar = { line: null, draftId: "m1" };
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Minutes" }));
    await user.click(await screen.findByRole("menuitem", { name: "Upload a recording" }));
    expect(state.openUpload).toHaveBeenCalled();
    cleanup();
    state.offered = false;
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Minutes" }));
    expect(await screen.findAllByRole("menuitem")).toHaveLength(1);
    screen.getByRole("menuitem", { name: "Write by hand" });
  });
});
