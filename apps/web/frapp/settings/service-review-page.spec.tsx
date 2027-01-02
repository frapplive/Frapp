import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { goBack, inShell, spotOf } from "@/tests/in-shell";

const state = vi.hoisted(() => ({ canReview: true }));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePermissionList: () => ["service:approve"],
  useGetServiceProofUrl: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/card-service-entry", () => ({
  useCardServiceEntry: () => ({ status: "PENDING" }),
}));
vi.mock("@repo/hooks/points-tools", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServiceReviewQueue: () => ({
    canReview: state.canReview,
    canDecide: true,
    ready: true,
    query: { data: [], isError: false },
    pending: [
      {
        id: "e1",
        userId: "u2",
        description: "Food bank",
        status: "PENDING",
        proofPath: null,
        date: "2026-11-14",
        durationMinutes: 120,
      },
    ],
    nameOf: () => "Sam Rivera",
  }),
}));

import { HoursCard } from "../chat/hours-card";
import type { RowKit } from "../chat/row-kit";
import { ServiceReviewPage } from "./service-review-page";

/** A conversation an hours card is posted in, and what it opens beside it. */
const conversation = () =>
  inShell({
    at: "/chat?channel=c1",
    draw: ({ address }) =>
      address === "/service-review" ? (
        <ServiceReviewPage />
      ) : (
        <main>
          <HoursCard
            kit={{ viewerId: "u-me" } as RowKit}
            payload={{
              entry_id: "e1",
              user_id: "u2",
              user_name: "Sam Rivera",
              description: "Food bank",
              duration_minutes: 120,
              date: "2026-11-14",
              status: "PENDING",
              created_at: "2026-11-14T12:00:00Z",
            }}
          />
        </main>
      ),
  });

const waiting = () =>
  screen.queryByRole("list", { name: "Waiting for review" });

/** The hours waiting, beside the page they were pressed on (#7897). */
describe("the service hours waiting, beside a conversation", () => {
  beforeEach(() => {
    state.canReview = true;
  });

  it("opens at the side from Review on a card, the conversation still in view", async () => {
    conversation();
    await userEvent.click(screen.getByRole("link", { name: "Review" }));
    expect(spotOf(waiting())).toBe("side");
    expect(within(waiting()!).getByText("Sam Rivera")).toBeInTheDocument();
    expect(spotOf(screen.getByRole("main"))).toBe("middle");
  });

  it("closes to the conversation by its X, and by the browser's Back", async () => {
    conversation();
    await userEvent.click(screen.getByRole("link", { name: "Review" }));
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await waitFor(() => expect(waiting()).toBeNull());
    expect(window.location.search).toBe("?channel=c1");
    await userEvent.click(screen.getByRole("link", { name: "Review" }));
    await goBack();
    expect(waiting()).toBeNull();
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("says so to someone a link brought who can't review them", () => {
    state.canReview = false;
    inShell({ at: "/service-review", draw: () => <ServiceReviewPage /> });
    expect(waiting()).toBeNull();
    expect(
      screen.getAllByText("Your role can't see the chapter's service hours.")
        .length,
    ).toBeGreaterThan(0);
  });
});
