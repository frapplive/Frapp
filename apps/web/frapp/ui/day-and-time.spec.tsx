import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DayAndTime } from "@repo/ui/web/day-and-time";

function Closes({ date = "", time = "" }: { date?: string; time?: string }) {
  const [at, setAt] = useState({ date, time });
  return (
    <DayAndTime
      labels={{ date: "Date", time: "Time" }}
      date={at.date}
      time={at.time}
      days={{ first: "2026-12-23", last: "2026-12-30" }}
      onDate={(day) => setAt({ ...at, date: day })}
      onTime={(hour) => setAt({ ...at, time: hour })}
      problem="Pick a time in the future."
    />
  );
}

/** One moment from a day and a time: a scheduled message, a vote's close. */
describe("DayAndTime", () => {
  it("says what is wrong on the time, once both are picked", async () => {
    render(<Closes date="2026-12-23" />);
    expect(screen.queryByText("Pick a time in the future.")).toBeNull();
    const time = screen.getByLabelText("Time");
    await userEvent.click(time);
    await userEvent.click(screen.getByRole("option", { name: "6:30 PM" }));
    expect(screen.getByText("Pick a time in the future.")).toBeInTheDocument();
    expect(screen.getByLabelText("Time")).toHaveAccessibleDescription(
      "Pick a time in the future.",
    );
    expect(screen.getByLabelText("Date")).toHaveAccessibleDescription("");
  });

  it("keeps the day at the width its words need, and wraps the time under it", () => {
    render(<Closes date="2026-12-24" time="18:30" />);
    const [day, time] = ["Date", "Time"].map(
      (label) => screen.getByText(label).parentElement!,
    );
    expect(day!.parentElement).toBe(time!.parentElement!.parentElement);
    expect(day!.parentElement).toHaveClass("ui-day-and-time-frame");
    // No basis of its own to be cut to: only the time gives way.
    expect(day!.className).not.toMatch(/fr:(flex-1|w-|basis)/);
  });
});
