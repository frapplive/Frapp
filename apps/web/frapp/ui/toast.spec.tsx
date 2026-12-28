import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS, ERROR_CARD_WORDS } from "@repo/validation";
import {
  clearFailure,
  dismissToast,
  errorToast,
  toast,
  Toaster,
} from "@repo/ui/web/toast";

const route = vi.hoisted(() => ({ path: "/chat/c1" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

afterEach(() => {
  act(() => {
    dismissToast();
  });
  cleanup();
  route.path = "/chat/c1";
});

describe("an error toast (#8544)", () => {
  it("stays with Try again and a Dismiss until one is pressed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Toaster />);
    const retry = vi.fn();
    act(() => {
      errorToast({ line: "2 photos didn't upload", retry });
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("2 photos didn't upload")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: CONTROL_WORDS.dismiss }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
    );
    expect(retry).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("offers no Try again without a retry, and comes down when its caller says the failure cleared", () => {
    render(<Toaster />);
    let id = 0;
    act(() => {
      id = errorToast({ line: "Couldn't forward" });
    });
    expect(
      screen.queryByRole("button", { name: ERROR_CARD_WORDS.retry }),
    ).toBeNull();
    expect(dismissToast(id + 1)).toBe(false);
    act(() => {
      expect(dismissToast(id)).toBe(true);
    });
    expect(screen.queryByText("Couldn't forward")).toBeNull();
  });

  it("comes down once the same thing is done again, and only then", () => {
    render(<Toaster />);
    act(() => {
      errorToast({ line: "That file is too big", track: "a pick: refused" });
    });
    act(() => clearFailure("another pick: refused"));
    expect(screen.getByText("That file is too big")).toBeInTheDocument();
    act(() => clearFailure("a pick: refused"));
    expect(screen.queryByText("That file is too big")).toBeNull();
    // A plain toast said under the same name isn't a failure.
    act(() => {
      toast({ line: "Photo added", track: "a pick: refused" });
    });
    act(() => clearFailure("a pick: refused"));
    expect(screen.getByText("Photo added")).toBeInTheDocument();
  });

  it("leaves focus in a field it is pressed beside, so ✕ never saves the field again", () => {
    const saved = vi.fn();
    render(
      <>
        <input aria-label="Change where" onBlur={saved} />
        <Toaster />
      </>,
    );
    screen.getByRole("textbox").focus();
    act(() => {
      errorToast({ line: "That change wasn't saved" });
    });
    const dismiss = screen.getByRole("button", { name: CONTROL_WORDS.dismiss });
    // A browser moves focus on the press unless it is prevented.
    expect(fireEvent.mouseDown(dismiss)).toBe(false);
    expect(saved).not.toHaveBeenCalled();
  });

  it("comes down on the second move to another page", () => {
    const { rerender } = render(<Toaster />);
    act(() => {
      errorToast({ line: "Couldn't forward" });
    });
    route.path = "/chat";
    rerender(<Toaster />);
    expect(screen.getByText("Couldn't forward")).toBeInTheDocument();
    route.path = "/calendar";
    rerender(<Toaster />);
    expect(screen.queryByText("Couldn't forward")).toBeNull();
  });

  it("sits above the tallest box marked to stay clear, and at the foot where there is none", () => {
    const box = (top: number, height: number) => {
      const node = document.createElement("div");
      node.setAttribute("data-toast-clears", "");
      node.getBoundingClientRect = () => new DOMRect(0, top, 400, height);
      document.body.append(node);
      return node;
    };
    const holder = () =>
      screen
        .getByText("Couldn't forward")
        .closest("ol")!
        .closest<HTMLElement>("[class*='fr:fixed']")!;
    const channel = box(window.innerHeight - 60, 60);
    const thread = box(window.innerHeight - 140, 140);
    // Mounted but not drawn: a composer behind another page.
    const hidden = box(0, 0);
    render(<Toaster />);
    act(() => {
      errorToast({ line: "Couldn't forward" });
    });
    expect(holder().style.bottom).toBe("140px");

    for (const node of [channel, thread, hidden]) node.remove();
    act(() => {
      errorToast({ line: "Couldn't forward" });
    });
    expect(holder().style.bottom).toBe("");
  });
});
