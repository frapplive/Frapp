import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberPopout, useMemberPopout } from "./member-popout";

/**
 * A member's card floating beside the name that opened it (Paul,
 * 2026-12-17). What the card holds is `MemberCard`, specified in
 * `directory/member-card.spec.tsx`; these pin how it opens,
 * closes and hands focus back.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: () => true,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useDirectory: () => ({}),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Winston Hewitt" : null),
  }),
}));
vi.mock("../directory/member-card", () => ({
  MemberCard: ({
    userId,
    onClose,
    stepBackRef,
  }: {
    userId: string;
    onClose: () => void;
    stepBackRef: { current: (() => void) | null };
  }) => (
    <div>
      <p>Card for {userId}</p>
      <button
        type="button"
        onClick={() => {
          stepBackRef.current = () => {
            stepBackRef.current = null;
          };
        }}
      >
        Points
      </button>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}));

vi.mock("./outside-card", () => ({
  OutsideCard: ({ of }: { of: { userId: string; chapterId: string } }) => (
    <p>
      {of.userId} of {of.chapterId}
    </p>
  ),
}));

function Harness({ chapterId }: { chapterId?: string } = {}) {
  const popout = useMemberPopout();
  return (
    <>
      <button
        type="button"
        onClick={(event) =>
          popout.open({
            userId: "u1",
            chapterId,
            anchor: event.currentTarget,
            side: "left",
          })
        }
      >
        Winston
      </button>
      <input aria-label="Message" />
      <MemberPopout target={popout.target} onClose={popout.close} />
    </>
  );
}

afterEach(cleanup);

/** The Directory's way in: the card hangs from a row, which takes no focus. */
function RowHarness() {
  const popout = useMemberPopout();
  return (
    <>
      <div role="listitem">
        <button
          type="button"
          onClick={(event) =>
            popout.open({
              userId: "u1",
              anchor: event.currentTarget.parentElement as HTMLElement,
              side: "bottom",
            })
          }
        >
          Winston Hewitt
        </button>
      </div>
      <MemberPopout target={popout.target} onClose={popout.close} />
    </>
  );
}

describe("a member's card", () => {
  it("gives focus back to a row's own button when it hangs from the row", async () => {
    render(<RowHarness />);
    const row = screen.getByRole("button", { name: "Winston Hewitt" });
    await userEvent.click(row);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await vi.waitFor(() => expect(row).toHaveFocus());
  });

  it("steps back inside the card on Escape before it closes (#8216)", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Winston" }));
    await userEvent.click(screen.getByRole("button", { name: "Points" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens beside the name, named for the member, and the same press closes it", async () => {
    render(<Harness />);
    const name = screen.getByRole("button", { name: "Winston" });
    await userEvent.click(name);
    expect(
      screen.getByRole("dialog", { name: "Winston Hewitt" }),
    ).toHaveTextContent("Card for u1");
    await userEvent.click(name);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("holds the other card for the same person where they speak for another chapter", async () => {
    render(<Harness chapterId="delta" />);
    const name = screen.getByRole("button", { name: "Winston" });
    await userEvent.click(name);
    expect(screen.getByRole("dialog")).toHaveTextContent("u1 of delta");
    await userEvent.click(name);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("tells leaving it for something outside from closing it (#8669)", async () => {
    const onClose = vi.fn();
    const onLeave = vi.fn();
    const anchor = document.createElement("button");
    document.body.append(anchor);
    render(
      <>
        <a href="#calendar">Calendar</a>
        <MemberPopout
          target={{ userId: "u1", anchor, side: "bottom" }}
          onClose={onClose}
          onLeave={onLeave}
        />
      </>,
    );
    await userEvent.click(screen.getByText("Calendar"));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onLeave).toHaveBeenCalledTimes(1);
    anchor.remove();
  });

  it("gives focus back to the name on Close, and leaves it where a press outside put it", async () => {
    render(<Harness />);
    const name = screen.getByRole("button", { name: "Winston" });
    await userEvent.click(name);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() => expect(name).toHaveFocus());
    await userEvent.click(name);
    const field = screen.getByRole("textbox", { name: "Message" });
    await userEvent.click(field);
    expect(screen.queryByRole("dialog")).toBeNull();
    await new Promise((done) => setTimeout(done, 10));
    expect(field).toHaveFocus();
  });
});
