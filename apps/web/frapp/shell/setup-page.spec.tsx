import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupChecklist, SetupRow as Line } from "@repo/hooks";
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
}));

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));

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

import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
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
];
const list = { rows, done: 1, total: 4, progress: WORDS.progress(1, 4) };
const setup = (changes: Partial<SetupChecklist> = {}): SetupChecklist => ({
  offered: true,
  state: "in",
  title: WORDS.title,
  list,
  finished: false,
  failed: false,
  retrying: false,
  retry: vi.fn(),
  ...changes,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.row = { title: WORDS.title, list };
  h.setup = setup();
});

describe("the setup row over the channels", () => {
  const openRow = (at = "/chat") =>
    inShell({
      at,
      draw: ({ address }) => <h1>{address}</h1>,
      sidebar: () => <SetupRow />,
    });

  it("says how far along it is, and goes to its page, whole", async () => {
    openRow("/events?event=e1");
    expect(h.asked).toHaveBeenLastCalledWith({ pageOpen: false });
    await userEvent.click(
      screen.getByRole("button", { name: /First steps.*1 of 4 done/ }),
    );
    expect(await screen.findByText("/setup")).toBeInTheDocument();
    expect(shown()).toMatchObject({ address: "/setup", over: null });
  });

  it("is lit while its page is open, which holds a finished list", () => {
    openRow("/setup");
    expect(screen.getByRole("button")).toHaveAttribute("aria-current", "page");
    expect(h.asked).toHaveBeenLastCalledWith({ pageOpen: true });
  });

  it("hides from its right click", async () => {
    openRow();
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
    openRow();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the setup page", () => {
  const openPage = () =>
    inShell({
      at: "/setup",
      draw: ({ address }) =>
        address === "/setup" ? <SetupPage /> : <h1>{address}</h1>,
    });

  it("draws a part of the bar for each line, the done ones lit", () => {
    const { container } = openPage();
    const bar = container.querySelector(".ui-progress-steps")!;
    expect(bar.children).toHaveLength(4);
    expect(bar.querySelectorAll(".ui-progress-step--step-done")).toHaveLength(
      1,
    );
  });

  it("opens the page each line's work is done on, and says its state", () => {
    openPage();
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
      [
        "Upload the bylaws, not done, Nothing in Resources",
        "/documents?panel=upload",
      ],
    ]);
  });

  it("opens its work over it: an event in the middle, a document at the side", async () => {
    openPage();
    const page = () => screen.getByRole("heading", { name: WORDS.title });
    await userEvent.click(screen.getByRole("link", { name: /^Schedule/ }));
    await waitFor(() =>
      expect(spotOf(screen.getByText("/events?new=1"))).toBe("middle"),
    );
    expect(spotOf(page())).toBe("side");
    // Its header says its name there, so the page doesn't say it again.
    expect(screen.getAllByText(WORDS.title)).toHaveLength(1);
    await goBack();
    expect(spotOf(page())).toBe("middle");
    await userEvent.click(screen.getByRole("link", { name: /^Upload/ }));
    await waitFor(() =>
      expect(spotOf(screen.getByText("/documents?panel=upload"))).toBe("side"),
    );
    expect(spotOf(page())).toBe("middle");
  });

  it("offers a retry when its read fails", async () => {
    const retry = vi.fn();
    h.setup = setup({ list: null, failed: true, retry });
    openPage();
    expect(screen.getByText(WORDS.failed)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalled();
  });

  it.each([
    ["stays until it knows whom it is for", null, "/setup"],
    ["goes to chat once hidden", false, CHAT_PATH],
  ])("%s", async (_what, offered, address) => {
    h.setup = setup({ offered, list: null });
    openPage();
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(shown().address).toBe(address);
  });
});
