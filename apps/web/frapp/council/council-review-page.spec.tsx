import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COUNCIL_REVIEW_NO_EMAIL_CODE,
  COUNCIL_REVIEW_OWN_COUNCIL_CODE,
  COUNCIL_REVIEW_WORDS as WORDS,
} from "@repo/validation";

const state = vi.hoisted(() => ({
  session: "signed-in",
  review: undefined as Record<string, unknown> | undefined,
  error: null as unknown,
  tokens: [] as (string | null)[],
  mutate: vi.fn(),
  toast: vi.fn(),
  ways: null as null | { onStart?: () => void; path: string },
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  errorToast: state.toast,
}));
vi.mock("../start/use-start-session", () => ({
  useStartSession: () => ({
    state: state.session,
    userId: null,
    email: null,
    recheck: vi.fn(),
  }),
}));
vi.mock("../start/sign-in-here", () => ({
  SignInHere: (props: { onStart?: () => void; path: string }) => {
    state.ways = props;
    return <button type="button">Ways in</button>;
  },
}));
vi.mock("@repo/hooks/use-council-review", () => ({
  useCouncilReview: (token: string) => {
    state.tokens.push(token);
    return {
      data: state.review,
      error: state.error,
      isPending: !state.review && !state.error,
      isFetching: false,
      refetch: vi.fn(),
    };
  },
  useDecideCouncilReview: () => ({ mutate: state.mutate, isPending: false }),
}));

import { CouncilReviewPage } from "./council-review-page";

const waiting = {
  council_name: "Interfraternity Council",
  council_type: "ifc",
  school_name: "Northfield University",
  status: "waiting",
  started_at: "2026-12-22T18:40:00Z",
  started_by_name: "Jordan Reyes",
  started_by_email: "jreyes@northfield.edu",
  adds_domain: null,
  started_title: "President",
  reference: "@northfieldifc",
  proof: null,
  decided_at: null,
  decided_by_name: null,
  chapters_on_frapp: 9,
  invites_waiting: 21,
  other_councils: [{ name: "Panhellenic Council", approved: true }],
};

beforeEach(() => {
  state.session = "signed-in";
  state.review = waiting;
  state.error = null;
  state.tokens = [];
  state.mutate.mockReset();
  state.toast.mockReset();
  state.ways = null;
  window.sessionStorage.clear();
  window.location.hash = "#the-token";
});
afterEach(cleanup);

describe("the Frapp team's check of a council (#8756)", () => {
  it("shows what to check it by, and both answers", async () => {
    render(<CouncilReviewPage />);
    await screen.findByText("Interfraternity Council");
    expect(state.tokens).toContain("the-token");
    expect(screen.getByText("Jordan Reyes, President")).toBeInTheDocument();
    // Our own link, to exactly the address shown (#9091).
    expect(
      screen.getByRole("link", { name: "jreyes@northfield.edu" }),
    ).toHaveAttribute("href", "mailto:jreyes@northfield.edu");
    expect(
      screen.getByRole("link", { name: "@northfieldifc" }),
    ).toHaveAttribute("href", "https://www.instagram.com/northfieldifc");
    expect(screen.getByText("21 chapter invites")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: WORDS.approve }));
    expect(state.mutate.mock.calls[0]?.[0]).toBe("approve");
    fireEvent.click(screen.getByRole("button", { name: WORDS.ask }));
    expect(state.mutate.mock.calls[1]?.[0]).toBe("ask");
  });

  it("says which address approving adds, for a school with none (#8915)", async () => {
    state.review = { ...waiting, adds_domain: "northfield.edu" };
    render(<CouncilReviewPage />);
    expect(await screen.findByText(WORDS.addsDomain)).toBeInTheDocument();
    expect(screen.getByText("northfield.edu")).toBeInTheDocument();
  });

  it("says why a council with no school email isn't approved (#8915)", async () => {
    render(<CouncilReviewPage />);
    await screen.findByText("Interfraternity Council");
    fireEvent.click(screen.getByRole("button", { name: WORDS.approve }));
    const { onError } = state.mutate.mock.calls[0]![1];
    onError({ status: 409, code: COUNCIL_REVIEW_NO_EMAIL_CODE });
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: WORDS.noEmail }),
    );
  });

  it("says who approved it, with nothing left to press", async () => {
    state.review = {
      ...waiting,
      status: "approved",
      decided_at: "2026-12-22T21:12:00Z",
      decided_by_name: "Sam Staff",
    };
    render(<CouncilReviewPage />);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Approved by Sam Staff",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("can still approve a council it asked for more", async () => {
    state.review = { ...waiting, status: "asked" };
    render(<CouncilReviewPage />);
    await screen.findByRole("button", { name: WORDS.approve });
    expect(screen.queryByRole("button", { name: WORDS.ask })).toBeNull();
  });

  it("says so when a newer email replaced the link", async () => {
    state.review = undefined;
    state.error = Object.assign(new Error("gone"), { status: 404 });
    render(<CouncilReviewPage />);
    expect(await screen.findByText(WORDS.goneTitle)).toBeInTheDocument();
  });

  it("tells someone in the council it isn't theirs to approve", async () => {
    state.review = undefined;
    state.error = Object.assign(new Error("no"), {
      status: 403,
      code: COUNCIL_REVIEW_OWN_COUNCIL_CODE,
    });
    render(<CouncilReviewPage />);
    expect(await screen.findByText(WORDS.ownTitle)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("signed out, asks for the sign-in and keeps the link through it", async () => {
    state.session = "signed-out";
    const { unmount } = render(<CouncilReviewPage />);
    await screen.findByText("Ways in");
    expect(state.tokens).toEqual([]);
    state.ways!.onStart?.();
    unmount();

    // Back from Apple or Google, whose return keeps no fragment.
    window.history.replaceState(null, "", state.ways!.path);
    state.session = "signed-in";
    render(<CouncilReviewPage />);
    await waitFor(() => expect(state.tokens).toContain("the-token"));
    expect(window.location.hash).toBe("#the-token");
  });
});
