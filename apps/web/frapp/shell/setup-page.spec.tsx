import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupChecklist, SetupRow as Line } from "@repo/hooks";
import { studyZonesAddress } from "@repo/hooks/points-tools";
import { SETUP_CHECKLIST_WORDS as WORDS } from "@repo/validation";

/**
 * The officer setup checklist on web (#6563): its row over the sidebar's
 * channels, and the page it opens. Who has one, and each line's words and
 * when it's done, are `use-setup-checklist.spec.tsx`'s and the API's.
 */
const h = vi.hoisted(() => ({
  row: null as unknown,
  asked: vi.fn(),
  setup: {} as unknown,
  hide: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  pathname: "/chat",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: h.replace }),
  usePathname: () => h.pathname,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useSetupRow: (options: unknown) => {
    h.asked(options);
    return h.row;
  },
  useSetupRowState: () => "in",
  useSetupChecklist: () => h.setup,
  useHideSetup: () => h.hide,
}));

import { CHAT_PATH } from "./pages";
import { SetupPage } from "./setup-page";
import { SetupRow } from "./setup-row";

const line = (key: Line["key"], done: boolean, meta: string): Line => ({
  key,
  title: WORDS.lines[key],
  meta,
  done,
});
const rows = [
  line("members", true, "12 here"),
  line("roles", false, WORDS.onlyYouHaveOne),
  line("event", false, WORDS.noEvent),
  line("document", false, WORDS.noDocument),
  line("study-zone", false, WORDS.noZone),
];
const list = { rows, done: 1, total: 5, progress: WORDS.progress(1, 5) };
const setup = (changes: Partial<SetupChecklist> = {}): SetupChecklist => ({
  offered: true,
  state: "in",
  title: "Set up Northfield",
  list,
  finished: false,
  failed: false,
  retrying: false,
  retry: vi.fn(),
  ...changes,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.row = { title: "Set up Northfield", list };
  h.setup = setup();
  h.pathname = "/chat";
});

describe("the setup row over the channels", () => {
  it("says how far along it is, and opens the page", async () => {
    render(<SetupRow />);
    await userEvent.click(
      screen.getByRole("button", { name: /Set up Northfield.*1 of 5 done/ }),
    );
    expect(h.push).toHaveBeenCalledWith("/setup");
    expect(h.asked).toHaveBeenLastCalledWith({ pageOpen: false });
  });

  it("is lit while its page is open, which holds a finished list", () => {
    h.pathname = "/setup";
    render(<SetupRow />);
    expect(screen.getByRole("button")).toHaveAttribute("aria-current", "page");
    expect(h.asked).toHaveBeenLastCalledWith({ pageOpen: true });
  });

  it("hides from its right click", async () => {
    render(<SetupRow />);
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("button"),
    });
    await userEvent.click(
      await screen.findByRole("menuitem", { name: WORDS.hide }),
    );
    expect(h.hide).toHaveBeenCalled();
  });

  it("isn't there for an officer who has none", () => {
    h.row = null;
    const { container } = render(<SetupRow />);
    expect(container).toHaveTextContent("");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the setup page", () => {
  it("draws a part of the bar for each line, the done ones lit", () => {
    const { container } = render(<SetupPage />);
    const bar = container.querySelector('[data-part="progress-parts"]')!;
    expect(bar.children).toHaveLength(5);
    expect(bar.querySelectorAll("[data-done]")).toHaveLength(1);
  });

  it("opens the page each line's work is done on, and says its state", () => {
    render(<SetupPage />);
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(
      links.map((link) => [
        link.getAttribute("aria-label"),
        link.getAttribute("href"),
      ]),
    ).toEqual([
      ["Bring them in, done, 12 here", "/members?new=1"],
      [
        "Give your exec their roles, not done, Only you have one",
        expect.stringContaining("/settings"),
      ],
      [
        "Schedule the first event, not done, Nothing on the calendar",
        "/events?new=1",
      ],
      ["Upload the bylaws, not done, Nothing in Resources", "/documents?new=1"],
      ["Add a study zone, not done, No zones yet", studyZonesAddress()],
    ]);
  });

  it("closes to chat", async () => {
    render(<SetupPage />);
    await userEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(h.push).toHaveBeenCalledWith(CHAT_PATH);
  });

  it("offers a retry when its read fails", async () => {
    const retry = vi.fn();
    h.setup = setup({ list: null, failed: true, retry });
    render(<SetupPage />);
    expect(screen.getByText(WORDS.failed)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalled();
  });

  it("goes back to chat once hidden, and waits until it knows", () => {
    h.setup = setup({ offered: null, list: null });
    const { rerender } = render(<SetupPage />);
    expect(h.replace).not.toHaveBeenCalled();
    h.setup = setup({ offered: false, list: null });
    rerender(<SetupPage />);
    expect(h.replace).toHaveBeenCalledWith(CHAT_PATH);
  });
});
