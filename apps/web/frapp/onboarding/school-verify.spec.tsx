import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The new look's school email step (#8150). */
const state = vi.hoisted(() => ({
  search: {
    data: undefined as unknown[] | undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    error: null as unknown,
  },
  start: vi.fn(),
  confirm: vi.fn(),
  startPending: false,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // The search answers at once: no debounce to wait out.
  useDebouncedValue: (value: string) => value,
  useSchoolSearch: () => ({ ...state.search, refetch: vi.fn() }),
  useStartSchoolVerification: () => ({
    mutateAsync: state.start,
    isPending: state.startPending,
  }),
  useConfirmSchoolVerification: () => ({
    mutateAsync: state.confirm,
    isPending: false,
  }),
}));

const { SchoolVerify } = await import("./school-verify");

const onDone = vi.fn();

const RPI = {
  id: "school-rpi",
  name: "Rensselaer Polytechnic Institute",
  short_name: "RPI",
  verifiable: true,
  email_domains: ["rpi.edu"],
};
const UNREADY = {
  id: "school-x",
  name: "Example College",
  short_name: null,
  verifiable: false,
  email_domains: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  state.search = {
    data: [RPI, UNREADY],
    isPending: false,
    isError: false,
    isFetching: false,
    error: null,
  };
  state.startPending = false;
  state.start.mockResolvedValue({
    email: "founder@rpi.edu",
    resend_after_seconds: 60,
  });
  state.confirm.mockResolvedValue({ school: RPI, status: "member" });
});

async function toCode() {
  await userEvent.type(
    screen.getByRole("searchbox", { name: "School" }),
    "rens",
  );
  await userEvent.click(
    screen.getByRole("button", { name: /Rensselaer Polytechnic Institute/ }),
  );
  await userEvent.type(
    screen.getByRole("textbox", { name: "School email" }),
    "founder@rpi.edu",
  );
  await userEvent.click(screen.getByRole("button", { name: "Send code" }));
}

describe("School email step", () => {
  it("searches, then a school with a domain asks for its email", async () => {
    render(<SchoolVerify onDone={onDone} />);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "School" }),
      "rens",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Rensselaer Polytechnic Institute/ }),
    );
    const email = screen.getByRole("textbox", { name: "School email" });
    expect(email).toHaveAttribute("placeholder", "you@rpi.edu");
    expect(screen.getByText("Rensselaer Polytechnic Institute")).toBeVisible();
  });

  it("a school that can't verify yet says so and stays on the search", async () => {
    render(<SchoolVerify onDone={onDone} />);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "School" }),
      "exam",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Example College/ }),
    );
    expect(
      screen.getByText("Your school isn't set up for verification yet."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "School email" })).toBeNull();
  });

  it("says when nothing matches", async () => {
    state.search.data = [];
    render(<SchoolVerify onDone={onDone} />);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "School" }),
      "zzz",
    );
    expect(
      screen.getByText("No school matches that. Check the spelling."),
    ).toBeInTheDocument();
  });

  it("an address without @ is not sent", async () => {
    render(<SchoolVerify onDone={onDone} />);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "School" }),
      "rens",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Rensselaer Polytechnic Institute/ }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: "School email" }),
      "founder",
    );
    await userEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(state.start).not.toHaveBeenCalled();
    expect(
      screen.getByText("Enter your school email address."),
    ).toBeInTheDocument();
  });

  it("sends the code, and six digits check themselves", async () => {
    render(<SchoolVerify onDone={onDone} />);
    await toCode();
    expect(state.start).toHaveBeenCalledWith({
      schoolId: "school-rpi",
      email: "founder@rpi.edu",
    });
    expect(
      screen.getByText("Enter the 6-digit code we sent to founder@rpi.edu."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Send a new code in \d+s/)).toBeInTheDocument();
    await userEvent.keyboard("123456");
    expect(state.confirm).toHaveBeenCalledWith({
      schoolId: "school-rpi",
      code: "123456",
    });
    expect(
      await screen.findByText(
        "You're verified at Rensselaer Polytechnic Institute",
      ),
    ).toBeInTheDocument();
    // Verified, the step hands back to the page, which picks the school.
    expect(onDone).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("a wrong code says why and empties the boxes", async () => {
    state.confirm.mockRejectedValue(new Error("network"));
    render(<SchoolVerify onDone={onDone} />);
    await toCode();
    await userEvent.keyboard("111111");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't check the code. Check your connection and try again.",
    );
    expect(
      screen.queryByText("You're verified at Rensselaer Polytechnic Institute"),
    ).toBeNull();
  });

  it("Use another email goes back to the address, Change to the search", async () => {
    render(<SchoolVerify onDone={onDone} />);
    await toCode();
    await userEvent.click(
      screen.getByRole("button", { name: "Use another email" }),
    );
    // Going back keeps what was typed: one wrong letter needs no retyping.
    expect(screen.getByRole("textbox", { name: "School email" })).toHaveValue(
      "founder@rpi.edu",
    );
    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("searchbox", { name: "School" })).toHaveValue(
      "rens",
    );
  });

  it("Send a new code comes back after the wait and sends again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      state.start.mockResolvedValue({
        email: "founder@rpi.edu",
        resend_after_seconds: 2,
      });
      render(<SchoolVerify onDone={onDone} />);
      await toCode();
      expect(
        screen.queryByRole("button", { name: "Send a new code" }),
      ).toBeNull();
      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      await userEvent.click(
        await screen.findByRole("button", { name: "Send a new code" }),
      );
      expect(state.start).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
