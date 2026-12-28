import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RushSignupsCardView } from "@repo/hooks/rush-signups-card";
import { STATUS_WORDS } from "@repo/validation";
import { RushSignupsCard } from "./rush-signups-card";

/**
 * The day's sign-ups in the recruitment channel (#5985), drawn from what
 * `useRushSignupsCard` answers (its own spec holds the rules).
 */
const data = vi.hoisted(() => ({
  view: undefined as unknown,
  options: undefined as
    { recruitmentOff: boolean; onRefused: (line: string) => void } | undefined,
  moduleStatus: "ready",
  rushOn: true,
  hold: null as string | null,
  errorToast: vi.fn(),
  scrollWithin: vi.fn(),
}));
vi.mock("@repo/ui/web/scroll-within", () => ({
  scrollWithin: data.scrollWithin,
}));
vi.mock("@repo/hooks/rush-signups-card", () => ({
  useRushSignupsCard: (_payload: unknown, options: typeof data.options) => {
    data.options = options;
    return data.view;
  },
}));
vi.mock("./chapter-modules", () => ({
  useChapterModules: () => ({
    status: data.moduleStatus,
    isEnabled: () => data.rushOn,
  }),
  usePaidWriteHold: () => ({ hold: data.hold, loading: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/toast")>()),
  errorToast: data.errorToast,
}));

const PAYLOAD = {
  day: "2026-12-21",
  starts_at: "2026-12-21T05:00:00.000Z",
  ends_at: "2026-12-22T05:00:00.000Z",
  newest_at: "2026-12-21T18:00:00.000Z",
};
const claim = vi.fn();
const toggle = vi.fn();
const VIEW: RushSignupsCardView = {
  title: "Sign-ups today",
  state: "ready",
  count: 7,
  rows: [
    {
      id: "p1",
      name: "Owen Bradley",
      line: "2029 · Referred by Trevor Nakamura",
      duplicate: true,
      owner: null,
      claim,
    },
    {
      id: "p2",
      name: "Sam Petrov",
      line: "2029",
      duplicate: false,
      owner: { name: "Cole Bennett", src: null, tint: null },
      claim: null,
    },
    {
      id: "p3",
      name: "Aiden Cho",
      line: "",
      duplicate: false,
      owner: null,
      claim: null,
    },
  ],
  more: { label: "Show all 7", open: false, toggle },
};
const draw = (view: RushSignupsCardView = VIEW) => {
  data.view = view;
  return render(<RushSignupsCard payload={PAYLOAD} />);
};
const row = (name: string) =>
  within(
    screen.getByRole("link", { name }).closest<HTMLElement>("[role=listitem]")!,
  );

beforeEach(() => {
  vi.clearAllMocks();
  data.moduleStatus = "ready";
  data.rushOn = true;
  data.hold = null;
});
afterEach(cleanup);

describe("the day's sign-ups card", () => {
  it("lists each prospect, who opens in Recruitment", () => {
    draw();
    expect(screen.getByText("Sign-ups today")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(
      row("Owen Bradley").getByText("2029 · Referred by Trevor Nakamura"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Owen Bradley" })).toHaveAttribute(
      "href",
      "/rush?prospect=p1",
    );
  });

  it("ends a row with who has them, a claim, or neither", async () => {
    draw();
    const owen = row("Owen Bradley");
    expect(
      owen.getByRole("button", { name: STATUS_WORDS.duplicate }),
    ).toBeInTheDocument();
    await userEvent.click(
      owen.getByRole("button", { name: "Claim Owen Bradley" }),
    );
    expect(claim).toHaveBeenCalledOnce();

    expect(
      row("Sam Petrov").getByRole("img", { name: "Cole Bennett" }),
    ).toBeInTheDocument();
    expect(row("Sam Petrov").queryByRole("button")).toBeNull();
    expect(row("Aiden Cho").queryByRole("button")).toBeNull();
  });

  it("greys Claim with the reason while the chapter can't write", async () => {
    data.hold = "Offline";
    draw();
    const button = screen.getByRole("button", { name: "Claim Owen Bradley" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button);
    expect(claim).not.toHaveBeenCalled();
  });

  it("opens to all of them", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(toggle).toHaveBeenCalledOnce();
  });

  it("is shown from its top once open, where the conversation follows its end", () => {
    const { rerender } = draw();
    expect(data.scrollWithin).not.toHaveBeenCalled();
    data.view = {
      ...VIEW,
      more: { label: "Show fewer", open: true, toggle },
    };
    rerender(<RushSignupsCard payload={PAYLOAD} />);
    expect(data.scrollWithin).toHaveBeenCalledExactlyOnceWith(
      screen.getByText("Sign-ups today").parentElement,
      { block: "start" },
    );
  });

  it("is its title alone when the viewer can't see prospects", () => {
    draw({ title: "Sign-ups today", state: "hidden" });
    expect(screen.getByText("Sign-ups today")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("counts none once everyone has withdrawn", () => {
    draw({ ...VIEW, state: "ready", count: 0, rows: [], more: null });
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("offers another try when the list didn't load", async () => {
    const retry = vi.fn();
    draw({ title: "Sign-ups today", state: "failed", retry, retrying: false });
    expect(screen.getByText("Couldn't load sign-ups")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("calls Recruitment off only once that is known", () => {
    data.rushOn = false;
    data.moduleStatus = "loading";
    draw();
    expect(data.options?.recruitmentOff).toBe(false);
    cleanup();
    data.moduleStatus = "ready";
    draw();
    expect(data.options?.recruitmentOff).toBe(true);
  });

  it("says a refused claim in a toast", () => {
    draw();
    data.options?.onRefused("Someone else claimed them first.");
    expect(data.errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Someone else claimed them first." }),
    );
  });
});
