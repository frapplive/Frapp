import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { FixAnswer, PullsData, PullsRow, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";
import { withChip } from "./pulls.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 0, queue: 0, pulls: 1, incident: false, agents: [], moreAgents: 0 };

const row = (number: number, over: Partial<PullsRow> = {}): PullsRow => ({
  number,
  title: `Pull ${number}`,
  href: `/pulls/${number}`,
  githubHref: `https://github.com/frapplive/Frapp/pull/${number}`,
  symbol: "ok",
  word: "Ready to merge",
  why: null,
  checks: { words: "30 of 30", tone: "" },
  review: { words: "Approved", tone: "" },
  changes: { added: "+12", removed: "−3" },
  askedBy: "Paul",
  changed: "1h ago",
  fix: null,
  ...over,
});

const CONFLICT = row(41, { symbol: "bad", word: "Needs a fix", why: "Conflicts with main", review: { words: "Conflicts with main", tone: "bad" }, fix: { kind: "button", press: { label: "Fix conflicts", job: "fix_conflicts" } } });
const CHANGES = row(42, { symbol: "bad", word: "Needs a fix", why: "Changes asked for", review: { words: "Changes asked for", tone: "bad" } });

const DATA: PullsData = {
  copied: true,
  synced: "Copied from GitHub just now",
  githubHref: "https://github.com/frapplive/Frapp/pulls",
  tabs: [
    { tab: "ready", label: "Ready to merge", count: 1, empty: "None is ready to merge.", rows: [row(40)] },
    { tab: "merge_queue", label: "Merge queue", count: 0, empty: "None is in the merge queue.", rows: [] },
    { tab: "needs_fix", label: "Needs a fix", count: 2, empty: "None needs a fix.", rows: [CONFLICT, CHANGES] },
    { tab: "open", label: "Open", count: 1, empty: "No other pull request is open.", rows: [row(43, { symbol: "dr", word: "Draft", checks: { words: "Not started", tone: "fa" } })] },
  ],
};

const IN_LINE = { words: "In line: number 1. Every account is out of usage.", symbol: "wt" as const, href: "/queue?row=7", open: true };

/** The page at an address, with a console that answers a Fix press with `said`. */
async function opened(at = "/pulls", said: () => { status: number; body: FixAnswer } = () => ({ status: 200, body: { press: IN_LINE, already: false, href: "/queue?row=7" } })) {
  const reads: Record<string, unknown> = { "/shell.json": SHELL, "/pulls.json": DATA };
  // A fix that started changes the next read as the console's does: the row ends with the chip.
  const asked = answer(reads, 200, (path) => {
    if (!path.endsWith("/fix")) return undefined;
    const written = said();
    if ("press" in written.body && written.body.press) reads["/pulls.json"] = withChip(DATA, 41, written.body.press);
    return written;
  });
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Pull requests" });
  return { asked, reads, ...drawn };
}

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

describe("the Pull requests page (#7182)", () => {
  it("draws four tabs with their counts, no badge at zero, and opens on Ready to merge", async () => {
    await opened();
    const tabs = screen.getByRole("navigation", { name: "Pull requests views" });
    expect(within(tabs).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Ready to merge1", "/pulls"],
      ["Merge queue", "/pulls?tab=merge_queue"],
      ["Needs a fix2", "/pulls?tab=needs_fix"],
      ["Open1", "/pulls?tab=open"],
    ]);
    expect(within(tabs).getByRole("link", { name: /Ready to merge/ }).getAttribute("aria-current")).toBe("page");
    // Only that tab's rows.
    expect(screen.getByRole("link", { name: /Pull 40/ }).getAttribute("href")).toBe("/pulls/40");
    expect(screen.queryByText("Pull 41")).toBeNull();
    expect(screen.getByText("Copied from GitHub just now")).toBeTruthy();
  });

  it("opens a pull request on GitHub from its row, in a new tab, with the symbol that says so", async () => {
    await opened();
    const out = screen.getByRole("link", { name: "Open #40 on GitHub" });
    expect(out.getAttribute("href")).toBe("https://github.com/frapplive/Frapp/pull/40");
    expect(out.getAttribute("target")).toBe("_blank");
    expect(out.getAttribute("rel")).toContain("noreferrer");
    expect(out.querySelector("svg path")?.getAttribute("d")).toBe("M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5");
  });

  it("shows each tab's rows, and an empty tab says so", async () => {
    await opened("/pulls?tab=merge_queue");
    expect(screen.getByText("None is in the merge queue.")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: /Open1/ }));
    await screen.findByText("Pull 43");
    expect(screen.getByRole("img", { name: "Draft" })).toBeTruthy();
  });

  it("turns a Fix press into the chip that says what came of it, and a second press starts no second agent", async () => {
    const { asked } = await opened("/pulls?tab=needs_fix");
    // Changes asked for waits on a person: no button.
    const changes = document.getElementById("pull-42");
    expect(changes && within(changes).queryByRole("button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fix conflicts: #41" }));
    // The row's mark says it too; the chip is the link to its Queue row.
    const chip = async () => (await screen.findAllByRole("link", { name: /In line: number 1/ })).find((link) => link.classList.contains("press"));
    expect((await chip())?.getAttribute("href")).toBe("/queue?row=7");
    expect(posts(asked)).toEqual(["POST /pulls/41/fix back=%2Fpulls"]);
    // The button is gone while the chip stands, so there is nothing to press twice.
    const fixed = document.getElementById("pull-41");
    expect(fixed && within(fixed).queryByRole("button")).toBeNull();
    // The page reads itself again, and the chip stays: the next read says the same.
    await waitFor(() => expect(asked.filter((one) => one === "/pulls.json").length).toBeGreaterThan(1));
    expect(await chip()).toBeTruthy();
  });

  it("says why a press started nothing", async () => {
    await opened("/pulls?tab=needs_fix", () => ({ status: 409, body: { problem: "#41 is a draft." } }));
    fireEvent.click(screen.getByRole("button", { name: "Fix conflicts: #41" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Fix conflicts was not started. #41 is a draft.");
  });

  it("says a second press was handed the fix already under way", async () => {
    await opened("/pulls?tab=needs_fix", () => ({ status: 200, body: { press: IN_LINE, already: true, href: "/queue?row=7" } }));
    fireEvent.click(screen.getByRole("button", { name: "Fix conflicts: #41" }));
    expect((await screen.findByRole("status")).textContent).toBe("A fix of #41 was already under way, so no second agent was started.");
  });
});
