import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { WEB_MEETING_RECORDER_COPY } from "@repo/validation";
import { RecordAsk, RecorderCapsule, StatusRow } from "./recorder-parts";

/**
 * The recorder as the web draws it (#8011). Which of these it is, and when,
 * is `recorder-bar-view.spec.ts`'s in `@repo/hooks`; these pin what each
 * holds and what its buttons do.
 */
afterEach(cleanup);

const WORDS = RECORDING_SCREEN_WORDS;
const button = (name: string) => screen.queryByRole("button", { name });
type View = Parameters<typeof RecorderCapsule>[0]["view"];

function show(
  view: View,
  { row = false, levels = null as readonly number[] | null } = {},
) {
  const does = { onPause: vi.fn(), onResume: vi.fn(), onEnd: vi.fn() };
  render(<RecorderCapsule view={view} levels={levels} row={row} {...does} />);
  return does;
}

describe("the recorder in the page's top bar", () => {
  it("counts and pauses while it records, and doesn't end the meeting from there", async () => {
    const does = show({ kind: "recording", clock: "18:40" });
    expect(screen.getByRole("timer").textContent).toBe("18:40");
    expect(screen.getByRole("img", { name: WORDS.recording })).toBeTruthy();
    expect(button(WORDS.endMeeting)).toBeNull();
    await userEvent.click(button(WORDS.pause)!);
    expect(does.onPause).toHaveBeenCalledTimes(1);
  });

  it("holds Pause's place, grey, until the microphone is open", async () => {
    const does = show({ kind: "starting", clock: "0:00" });
    expect(button(WORDS.pause)!.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(button(WORDS.pause)!);
    expect(does.onPause).not.toHaveBeenCalled();
  });

  it("resumes or ends the meeting once paused, Resume last, where Pause was", async () => {
    const does = show({ kind: "paused", clock: "18:40" });
    expect(
      screen
        .getAllByRole("button")
        .map((one) => one.getAttribute("aria-label") ?? one.textContent),
    ).toEqual([WORDS.endMeeting, WORDS.resume]);
    await userEvent.click(button(WORDS.resume)!);
    expect(does.onResume).toHaveBeenCalledTimes(1);
    await userEvent.click(button(WORDS.endMeeting)!);
    expect(does.onEnd).toHaveBeenCalledTimes(1);
  });

  it("says when nothing is being recorded though nobody paused it", () => {
    show({ kind: "taken", clock: "18:40" });
    expect(screen.getByRole("status").textContent).toBe(WORDS.micInUse);
    expect(button(WORDS.resume)).not.toBeNull();
    cleanup();
    show({ kind: "stalled", clock: "0:00" });
    expect(screen.getByRole("status").textContent).toBe(WORDS.micNotStarted);
    // The clock never moved, so there is nothing to resume.
    expect(button(WORDS.resume)).toBeNull();
    expect(button(WORDS.endMeeting)).not.toBeNull();
  });

  it("draws the room's last readings as bars, twice as many across the pane", () => {
    const levels = Array.from({ length: 18 }, (_, index) => index / 18);
    const bars = () =>
      [
        ...screen
          .getByRole("timer")
          .nextElementSibling!.querySelectorAll<HTMLElement>("span"),
      ].map((bar) => bar.style.height);
    show({ kind: "recording", clock: "0:09" }, { levels });
    expect(bars()).toHaveLength(9);
    expect(bars().at(-1)).toBe("94%");
    cleanup();
    show({ kind: "recording", clock: "0:09" }, { levels, row: true });
    expect(bars()).toHaveLength(18);
  });
});

describe("the recording notice", () => {
  it("asks one question, its Record waiting until the meeting can be recorded", async () => {
    const onClose = vi.fn();
    const start = vi.fn();
    const { rerender } = render(
      <RecordAsk open onClose={onClose} start={null} />,
    );
    expect(screen.getByRole("dialog", { name: WORDS.askTitle })).toBeTruthy();
    expect(screen.getByText(WORDS.askLine)).toBeTruthy();
    const record = screen.getByRole("button", { name: WORDS.record });
    await userEvent.click(record);
    expect(onClose).not.toHaveBeenCalled();
    rerender(<RecordAsk open onClose={onClose} start={start} />);
    await userEvent.click(screen.getByRole("button", { name: WORDS.record }));
    expect(start).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("starts nothing at Not now", async () => {
    const onClose = vi.fn();
    const start = vi.fn();
    render(<RecordAsk open onClose={onClose} start={start} />);
    await userEvent.click(screen.getByRole("button", { name: WORDS.notNow }));
    expect(onClose).toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });
});

describe("where a stopped recording stands", () => {
  const words = WEB_MEETING_RECORDER_COPY.status;

  it("counts the sending, and says it once to a screen reader", () => {
    const { rerender } = render(
      <StatusRow label="Minutes" status={{ kind: "sending", percent: 12 }} />,
    );
    const said = screen.getByRole("status").textContent;
    expect(screen.getByText(words.sending(12))).toBeTruthy();
    rerender(
      <StatusRow label="Minutes" status={{ kind: "sending", percent: 52 }} />,
    );
    expect(screen.getByText(words.sending(52))).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(said);
  });

  it("says a notification comes once the minutes are being drafted", () => {
    render(<StatusRow label="Minutes" status={{ kind: "drafting" }} />);
    expect(screen.getByText(words.drafting)).toBeTruthy();
    expect(screen.getByText(words.draftingNote)).toBeTruthy();
  });

  it("draws the no-connection symbol while there is none", () => {
    render(<StatusRow label="Minutes" status={{ kind: "offline" }} />);
    const row = screen.getByRole("region", { name: "Minutes" });
    expect(row.querySelector("[data-symbol=cloudOff]")).not.toBeNull();
  });
});
