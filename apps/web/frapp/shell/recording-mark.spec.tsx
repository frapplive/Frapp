import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecorderState } from "@repo/hooks/recorder-machine";

const state = vi.hoisted(() => ({
  recorder: { phase: "idle", refusal: null } as unknown,
}));
vi.mock("@repo/hooks/recorder-session", () => ({
  useMeetingRecorder: () => ({ state: state.recorder, recorder: null }),
}));

import { useShowsRecorder } from "@/frapp/recorder/recorder-on-page";
import RecordingMark from "./recording-mark";

/**
 * A recording under way, seen from every page but the meeting's own (#8011):
 * the sidebar's row, which leads back to it.
 */
const subject = {
  meetingId: "m1",
  eventId: "e1",
  eventName: "Chapter",
  maxSeconds: 7200,
};
const recording: RecorderState = {
  phase: "recording",
  subject,
  seconds: 1120,
  paused: null,
} as RecorderState;

function MeetingPage() {
  useShowsRecorder();
  return null;
}

beforeEach(() => {
  state.recorder = { phase: "idle", refusal: null };
});
afterEach(cleanup);

describe("the sidebar's row for a recording", () => {
  it("draws nothing while nothing is being recorded", () => {
    const { container } = render(
      <RecordingMark form="full" onOpen={vi.fn()} />,
    );
    expect(container.textContent).toBe("");
  });

  it("counts, and leads to the meeting", async () => {
    state.recorder = recording;
    const onOpen = vi.fn();
    render(<RecordingMark form="full" onOpen={onOpen} />);
    const row = screen.getByRole("button");
    expect(row.textContent).toContain("18:40");
    await userEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith("/events?event=e1");
  });

  it("leads to the minutes where there is no event", async () => {
    state.recorder = { ...recording, subject: { ...subject, eventId: null } };
    const onOpen = vi.fn();
    render(<RecordingMark form="rail" onOpen={onOpen} />);
    await userEvent.click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledWith("/events?minutes=m1");
  });

  it("steps aside while the meeting's page shows the recorder itself", () => {
    state.recorder = recording;
    const mark = <RecordingMark form="full" onOpen={vi.fn()} />;
    const { rerender } = render(
      <>
        {mark}
        <MeetingPage />
      </>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    act(() => rerender(<>{mark}</>));
    expect(screen.getByRole("button")).toBeTruthy();
  });
});
