import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberPopout, useMemberPopout } from "./member-popout";

/**
 * A member's card floating beside the name that opened it (Paul,
 * 2026-12-17). What the card holds is `MemberPane`'s `card` layout,
 * specified in `directory/member-pane.spec.tsx`; these pin how it opens,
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
vi.mock("../directory/member-pane", () => ({
  MemberPane: ({
    userId,
    onClose,
  }: {
    userId: string;
    onClose: () => void;
  }) => (
    <div>
      <p>Card for {userId}</p>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}));

function Harness() {
  const popout = useMemberPopout();
  return (
    <>
      <button
        type="button"
        onClick={(event) =>
          popout.open({
            userId: "u1",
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

describe("a member's card", () => {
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
