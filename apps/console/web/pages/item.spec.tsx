import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { movedRoute, type CommentsData, type ItemData, type ItemRow, type ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const row = (key: string, title: string, over: Partial<ItemRow> = {}): ItemRow => ({ key, mark: { symbol: "idle", word: title }, until: null, title, detail: null, number: null, href: null, id: null, presses: [], ...over });

const ISSUE: ItemData = {
  number: 11,
  pull: false,
  title: "Sign-in <page>",
  kind: "Issue",
  href: "/issues/11",
  githubHref: "https://github.com/frapplive/Frapp/issues/11",
  home: "/roadmap?tab=issues",
  byline: { author: "pdcarlson", words: "opened this, 2d ago" },
  now: { mark: { symbol: "wt", word: "Plan 12 waits for a yes" }, until: null, words: "Plan 12 waits for a yes", who: "The owner acts next", presses: [{ kind: "link", label: "Answer plan 12", href: "/work#issue-11" }] },
  pulls: { title: "Pull request", count: null, rows: [row("pull-40", "#40 · open · checks failed: lint", { mark: { symbol: "bad", word: "#40 · open · checks failed: lint" }, href: "https://github.com/frapplive/Frapp/pull/40", presses: [{ kind: "fix", fix: { pull: 40, label: "Fix checks", job: "fix_ci" } }] })] },
  children: null,
  description: { title: "Description", html: "<p>What it is.</p>", empty: "Nothing was written." },
  notes: [{ key: "1", by: "Account A", agent: true, chip: "Finding", issue: null, when: "1h ago", at: "Dec 10, 2026", html: "<p>Found it.</p>" }],
  comments: 1,
  state: [row("board", "On the board: Triage, changed 2h ago", { mark: { symbol: "dr", word: "Triage" }, presses: [{ kind: "backlog", can: false, why: "Give it a priority first" }] })],
  merge: null,
  agents: {
    count: 1,
    control: {
      kind: "menu",
      label: "Build the plan",
      choices: [
        { label: "Build the plan, any free account", fields: { kind: "build", account: "", plan: "12" }, disabled: false },
        { label: "Build the plan in Account A (at its limit)", fields: { kind: "build", account: "1:Account A", plan: "12" }, disabled: true },
      ],
    },
    warnings: [{ words: "Needs the Mobbin connector, by its words. Account A did not list it.", href: "/settings/accounts" }],
    rows: [row("queue-3", "Build", { id: "queue-3", mark: { symbol: "wt", word: "2nd in line" }, detail: "2nd in line · Paul · 5m ago", presses: [{ kind: "cancel", row: 3 }] })],
    empty: "None started.",
  },
  linked: { title: "Pull requests", count: 1, rows: [row("pull-40", "The sign-in page", { number: 40, href: "/pulls/40", mark: { symbol: "wt", word: "Open" } })], empty: "None yet." },
  details: [
    { label: "Priority", kind: "priority" },
    { label: "Asked by", kind: "people", people: [{ name: "pdcarlson", agent: false }], none: "" },
    { label: "On it", kind: "people", people: [], none: "No one yet" },
    { label: "Labels", kind: "chips", values: ["area:console"] },
  ],
  priority: {
    word: "None",
    label: "Priority: none. Change it",
    choices: [
      { value: "P1", word: "Urgent", on: false },
      { value: "P2", word: "High", on: false },
      { value: "none", word: "None", on: true },
    ],
  },
  ending: { close: true, reopen: false },
  write: { can: true, why: "" },
  textMost: 65_536,
};

const COMMENTS: CommentsData = { rows: [{ key: "0", author: "Shawn", when: "1h ago", at: "Dec 10, 2026", html: "<p>Looks <i>good</i>.</p>" }], more: null, problem: null };

type Write = (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined;

async function opened(at = "/issues/11", { data = ISSUE, write, reads: more = {} }: { data?: ItemData; write?: Write; reads?: Record<string, unknown> } = {}) {
  const reads: Record<string, unknown> = { "/shell.json": SHELL, [`${data.href}.json`]: data, [`/issues/${data.number}/comments.json`]: COMMENTS, ...more };
  const asked = answer(reads, 200, write);
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: data.title });
  return { asked, reads, ...drawn };
}

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

describe("an issue's page in React (#7400)", () => {
  it("is a React route at a numbered address only, beside New issue and the related read", () => {
    expect(movedRoute("/issues/7")?.id).toBe("issue");
    expect(movedRoute("/pulls/7")?.id).toBe("pull");
    expect(movedRoute("/issues/new")?.id).toBe("issue-new");
    expect(movedRoute("/issues/related.json")).toBeNull();
    expect(movedRoute("/issues/7.json")).toBeNull();
    expect(movedRoute("/issues/abc")).toBeNull();
    expect(movedRoute("/issues/1234567890")).toBeNull();
    expect(movedRoute("/issues/7/edit")).toBeNull();
    expect(movedRoute("/pulls")).toBeNull();
  });

  it("leads with what is happening now and its pull request, draws the title as text, and reads its comments on their own", async () => {
    const { asked } = await opened();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign-in <page>");
    expect(screen.getByRole("status", { name: "" }).textContent).toContain("Plan 12 waits for a yes The owner acts next");
    expect(screen.getByRole("link", { name: "Answer plan 12" }).getAttribute("href")).toBe("/work#issue-11");
    expect(screen.getByRole("button", { name: "Fix checks: #40" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /#40 · open · checks failed: lint/ }).getAttribute("href")).toBe("https://github.com/frapplive/Frapp/pull/40");
    // Greyed with its reason until it has a priority.
    expect((screen.getByRole("button", { name: "Move to Backlog: Give it a priority first" }) as HTMLButtonElement).disabled).toBe(true);
    expect(await screen.findByText("Shawn")).toBeTruthy();
    expect(screen.getByText("Found it.")).toBeTruthy();
    expect(asked).toContain("/issues/11/comments.json");
    // The Agents section: its rows, the warning before a press leading to Starting agents, and the linked pull request.
    const agents = screen.getByRole("region", { name: "Agents" });
    expect(within(agents).getByText("2nd in line · Paul · 5m ago")).toBeTruthy();
    expect(within(agents).getByRole("link", { name: /Needs the Mobbin connector/ }).getAttribute("href")).toBe("/settings/accounts");
    expect(screen.getByRole("link", { name: /The sign-in page\s*#40/ }).getAttribute("href")).toBe("/pulls/40");
    expect(document.title).toBe("#11 Sign-in <page> · Frapp Console");
    // An issue's page is the Roadmap's, whose All issues lists it.
    const sidebar = screen.getByRole("navigation", { name: "Console" });
    expect(within(sidebar).getByRole("link", { name: "Roadmap" }).getAttribute("aria-current")).toBe("page");
    expect(within(sidebar).getByRole("link", { name: "Work" }).getAttribute("aria-current")).toBeNull();
  });

  it("posts a comment, clears the box, and keeps what was typed when it is refused", async () => {
    let refuse = true;
    const { asked } = await opened("/issues/11", {
      write: (path) =>
        path === "/issues/11/comment" ? (refuse ? { status: 502, body: { problem: "GitHub did not answer.", draft: "Ship it" } } : { status: 201, body: { href: "/issues/11#comments", notice: "Comment added to #11" } }) : undefined,
    });
    const box = (await screen.findByRole("textbox", { name: "Comment" })) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Ship it" } });
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The comment was not added. GitHub did not answer.");
    expect(box.value).toBe("Ship it");
    refuse = false;
    // Ctrl+Enter sends too.
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    expect(await screen.findByText("Comment added to #11")).toBeTruthy();
    expect(box.value).toBe("");
    expect(posts(asked).filter((one) => one.includes("/comment"))).toEqual(["POST /issues/11/comment text=Ship+it", "POST /issues/11/comment text=Ship+it"]);
  });

  it("asks first before a second start while an agent is live, and sends the same start again with again", async () => {
    let live = true;
    const { asked } = await opened("/issues/11", {
      write: (path, form) => {
        if (path !== "/issues/11/start") return undefined;
        if (live && form.get("again") !== "1") return { status: 409, body: { confirm: { words: "Account B is on it", fields: { kind: "build", account: "", plan: "12" } } } };
        live = false;
        return { status: 201, body: { notice: "Started a build agent on #11", href: "/work#row-9" } };
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Build the plan" }));
    const menu = await screen.findByRole("menu", { name: "Build the plan" });
    expect((within(menu).getByRole("menuitem", { name: "Build the plan in Account A (at its limit)" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Build the plan, any free account" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Account B is on it. Start another?");
    fireEvent.click(screen.getByRole("button", { name: "Start another" }));
    expect(await screen.findByText("Started a build agent on #11")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open its row on Work" }).getAttribute("href")).toBe("/work#row-9");
    expect(posts(asked)).toEqual(["POST /issues/11/start kind=build&account=&plan=12&ask=1", "POST /issues/11/start kind=build&account=&plan=12&again=1&ask=1"]);
  });

  it("sets its priority from the chip, closes it from the menu, cancels a start in line, and starts a fix", async () => {
    const { asked } = await opened("/issues/11", {
      write: (path) =>
        path.startsWith("/pulls/40/fix")
          ? { status: 201, body: { press: { words: "Fixing checks in Account A", symbol: "run", href: "/work#row-4", open: true }, already: false, href: "/work#row-4" } }
          : path.startsWith("/queue/")
            ? { status: 200, body: { ok: true } }
            : { status: 201, body: { href: "/issues/11", notice: "Done on #11" } },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Priority: none. Change it" }), { target: { value: "P2" } });
    await screen.findByText("Done on #11");
    fireEvent.click(screen.getByRole("button", { name: "More for this issue" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Close as not planned" }));
    await waitFor(() => expect(posts(asked)).toContain("POST /issues/11/close reason=not_planned"));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel this start in line" }));
    expect(await screen.findByText("Taken out of the line")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fix checks: #40" }));
    expect(await screen.findByText("Fixing checks in Account A")).toBeTruthy();
    expect(posts(asked)).toEqual(["POST /issues/11/priority priority=P2", "POST /issues/11/close reason=not_planned", "POST /queue/3/cancel back=%2Fissues%2F11", "POST /pulls/40/fix back=%2Fissues%2F11"]);
  });

  it("opens on GitHub from its menu, in a new tab", async () => {
    const opens: string[] = [];
    const before = window.open;
    window.open = ((href: string) => {
      opens.push(href);
      return null;
    }) as typeof window.open;
    try {
      await opened();
      fireEvent.click(screen.getByRole("button", { name: "More for this issue" }));
      const item = await screen.findByRole("menuitem", { name: "Open on GitHub" });
      fireEvent.click(item);
      expect(opens).toEqual(["https://github.com/frapplive/Frapp/issues/11"]);
    } finally {
      window.open = before;
    }
  });

  it("puts a pull request named at an issue's address at its own", async () => {
    const pull: ItemData = { ...ISSUE, number: 40, pull: true, kind: "Pull request", href: "/pulls/40", title: "The sign-in page", now: null, agents: null, priority: null, ending: { close: false, reopen: false } };
    const { router } = await opened("/issues/40", { data: pull, reads: { "/issues/40.json": pull } });
    await waitFor(() => expect(router.state.location.pathname).toBe("/pulls/40"));
  });

  it("goes Back to All issues when nothing of the app is before it", async () => {
    const back = await opened("/issues/11");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(back.router.state.location.pathname + back.router.state.location.search).toBe("/roadmap?tab=issues"));
  });

  it("says when the copy has no such issue, and leads back to All issues", async () => {
    answer({ "/shell.json": SHELL });
    liveStream();
    drawApp("/issues/999");
    expect((await screen.findByText(/has no such issue or pull request/)).textContent).toContain("The console's copy of GitHub has no such issue or pull request.");
    expect(screen.getByRole("link", { name: "Open All issues" }).getAttribute("href")).toBe("/roadmap?tab=issues");
  });

  it("reads itself again when a running mark lapses", async () => {
    const soon = new Date(Date.now() + 1_500).toISOString();
    const data: ItemData = { ...ISSUE, now: { ...(ISSUE.now as NonNullable<ItemData["now"]>), until: soon } };
    const { asked } = await opened("/issues/11", { data });
    const reads = () => asked.filter((one) => one === "/issues/11.json").length;
    const first = reads();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 3_200));
    });
    expect(reads()).toBeGreaterThan(first);
  });
});
