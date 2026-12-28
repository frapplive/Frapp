import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COUNCIL_NOTICE_WORDS as WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({
  kind: "council",
  permissions: ["council:chapters_manage"],
  review: null as Record<string, unknown> | null,
  enabled: [] as (boolean | undefined)[],
  post: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { kind: state.kind, permissions: state.permissions },
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { id: "council-1" } }),
  useCouncil: (_id: string, options?: { enabled?: boolean }) => {
    state.enabled.push(options?.enabled);
    return { data: options?.enabled ? { review: state.review } : undefined };
  },
}));
vi.mock("@repo/hooks/use-council-review", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAnswerCouncilReview: () => ({ mutate: state.post, isPending: false }),
}));

import { CouncilNoticeBar } from "./council-notice-bar";

const draw = () => render(<CouncilNoticeBar className="" />);
const review = (status: string, over = {}) => ({
  status,
  decided_at: null,
  notify_email: null,
  ...over,
});

beforeEach(() => {
  state.kind = "council";
  state.permissions = ["council:chapters_manage"];
  state.review = review("waiting", { notify_email: "jreyes@northfield.edu" });
  state.enabled = [];
  state.post.mockReset();
  state.toast.mockReset();
});
afterEach(cleanup);

describe("the notice over a council's pages (#8756)", () => {
  it("says pending and where the answer goes, with nothing to dismiss", () => {
    draw();
    const bar = screen.getByRole("region", { name: WORDS.label });
    expect(bar).toHaveTextContent(WORDS.pending);
    expect(bar).toHaveTextContent("jreyes@northfield.edu");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("draws nothing in a chapter, and asks the API nothing", () => {
    state.kind = "chapter";
    draw();
    expect(screen.queryByRole("region")).toBeNull();
    expect(state.enabled).toEqual([false]);
  });

  it("sends the page or the advisor's email once there is one", async () => {
    state.review = review("asked");
    state.post.mockImplementation(
      (_proof: string, on: { onSuccess: () => void }) => on.onSuccess(),
    );
    draw();
    fireEvent.click(screen.getByRole("button", { name: WORDS.answer }));
    fireEvent.click(screen.getByRole("button", { name: WORDS.send }));
    expect(state.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(WORDS.answerLabel), {
      target: { value: " advisor@northfield.edu " },
    });
    fireEvent.click(screen.getByRole("button", { name: WORDS.send }));
    expect(state.post.mock.calls[0]?.[0]).toBe("advisor@northfield.edu");
    await waitFor(() =>
      expect(screen.queryByLabelText(WORDS.answerLabel)).toBeNull(),
    );
    expect(state.toast).toHaveBeenCalled();
  });
});
