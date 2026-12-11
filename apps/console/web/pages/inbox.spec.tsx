import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AnsweredData, InboxCard, InboxData, ShellData, WorkData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 3, work: 0, incident: false, agents: [], moreAgents: 0 };
const WORDS: InboxData["words"] = { decisions: "Decisions", hands: "Only you can do", answered: "Answered" };

const card = (id: number, over: Partial<InboxCard> = {}): InboxCard => ({
  id,
  issue: 7000 + id,
  title: `Issue ${id}`,
  issueHref: `/issues/${7000 + id}`,
  headline: `Outcome ${id}`,
  question: `Build the plan for #${7000 + id}?`,
  by: "Frapp Devs Admin",
  askedAt: "2026-12-08T01:38:36.840Z",
  reason: "It is the whole job.",
  returned: null,
  carryOn: null,
  pull: null,
  changes: [{ what: "Inbox", now: { label: "Server page", mark: null }, after: { label: "React page", mark: { symbol: "ok", word: "Green" } } }],
  youWillSee: ["Three sections"],
  size: [{ value: "12", word: "Files" }],
  options: [
    { value: 1, label: "Build it", effect: "Starts the build.", recommended: true, builds: true, leads: "Lines up its build on Work" },
    { value: 2, label: "Hold", effect: "Starts nothing.", recommended: false, builds: false, leads: "Starts nothing" },
  ],
  planHtml: "<h3>Steps</h3><p>Change the one line.</p>",
  answeredBy: null,
  ...over,
});

const INBOX: InboxData = {
  words: WORDS,
  // A card whose answer builds: an agent's page draws one too, so the kit is proven on it here (#7420 moved plans to Work).
  decisions: [card(1), card(2, { headline: "Which name?", question: "Which name?", planHtml: null, changes: [], youWillSee: [], size: [], options: [{ value: 1, label: "Short", effect: "Uses the short name.", recommended: true, builds: false, leads: "Starts nothing" }] })],
  hands: [
    { key: "agent-a", title: "Fix the sidebar", detail: "Frapp Devs Admin · #7001 · last call 5 min ago", symbol: "hand", word: "Blocked: needs a key", href: "/agents/a", grant: null },
    { key: "gap-4", title: "Frapp Devs Admin cannot reach Sentry", detail: "Needed for: errors", symbol: "bad", word: "Stopped by it", href: "/issues/7001", grant: 4 },
    { key: "issue-22", title: "Check on a phone", detail: "#22 · Backlog · P1", symbol: "hand", word: "By hand", href: "/issues/22", grant: null },
  ],
  answered: 2,
};

const EMPTY: InboxData = { words: WORDS, decisions: [], hands: [], answered: 0 };
const WORK: WorkData = { atATime: 2, running: 0, owner: true, sections: [], synced: "" };
const ANSWERED: AnsweredData = { title: "Answered", total: 1, cards: [{ id: 9, question: "Build the plan for #7009?", answer: "Build it", detail: "octo-owner · Frapp Devs Admin asked · #7009 Issue 9", issueHref: "/issues/7009" }] };

/** The Inbox at `/inbox`, with a console that answers presses with `said` and changes the next read when it should. */
async function opened(data: InboxData = INBOX, said: (path: string) => { status: number; body: unknown } = () => ({ status: 200, body: { notice: "Answer sent" } }), at = "/inbox") {
  const reads: Record<string, unknown> = { "/shell.json": SHELL, "/inbox.json": data, "/work.json": WORK, "/inbox/answered.json": ANSWERED };
  const asked = answer(reads, 200, (path) => said(path));
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Inbox" });
  return { asked, reads, ...drawn };
}

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

describe("the Inbox page (#7180)", () => {
  it("draws its three sections in order, each card with where each answer leads, and the answered as one quiet link", async () => {
    await opened();
    const sections = screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"));
    expect(sections).toEqual(["Decisions", "Only you can do"]);
    const plan = screen.getByRole("article", { name: "Outcome 1" });
    expect(within(plan).getByRole("link", { name: "#7001" }).getAttribute("href")).toBe("/issues/7001");
    expect(within(plan).getByRole("button", { name: /Build it.*Lines up its build on Work/ })).toBeTruthy();
    expect(within(plan).getByRole("button", { name: /Hold.*Starts nothing/ })).toBeTruthy();
    expect(within(plan).getByRole("img", { name: "Green" })).toBeTruthy();
    // The plan's words and the person's own answer open in place.
    expect(within(plan).getByText("Read the whole plan")).toBeTruthy();
    expect(within(plan).getByRole("heading", { name: "Steps" })).toBeTruthy();
    expect(within(plan).getByText("Answer in your own words")).toBeTruthy();
    // The steps only the reader can do: each leads where it is done; a gap carries Granted.
    expect(screen.getByRole("link", { name: /Fix the sidebar/ }).getAttribute("href")).toBe("/agents/a");
    expect(screen.getByRole("link", { name: /Check on a phone/ }).getAttribute("href")).toBe("/issues/22");
    expect(screen.getByRole("button", { name: "Granted: Frapp Devs Admin cannot reach Sentry" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Answered" }).getAttribute("href")).toBe("/inbox/answered");
  });

  it("draws no empty section, no filler line, and no Answered link when nothing was answered", async () => {
    await opened(EMPTY);
    expect(screen.queryAllByRole("region")).toEqual([]);
    expect(screen.queryByRole("link", { name: "Answered" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/No card is waiting|Nothing waiting|Waiting on others/);
  });

  it("lands on the build's row of Work after a yes that starts or queues it, the button a status while it goes", async () => {
    const { asked, router } = await opened(INBOX, () => ({ status: 200, body: { href: "/work#row-41" } }));
    const plan = screen.getByRole("article", { name: "Outcome 1" });
    const press = within(plan).getByRole("button", { name: /Build it/ });
    fireEvent.click(press);
    // On its way: the answer is a status, not a button, and no other answer can be pressed.
    expect(within(plan).getByRole("status").textContent).toContain("Starting…");
    expect((within(plan).getByRole("button", { name: /Hold/ }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(router.state.location.pathname + router.state.location.hash).toBe("/work#row-41"));
    expect(posts(asked)).toEqual(["POST /inbox/1/answer option=1"]);
    await screen.findByRole("heading", { level: 1, name: "Work" });
  });

  it("starts a build at the depth its plan recommends, which the reader may switch, and holds Deep off with the reason where no account has one (#7010)", async () => {
    const deep = card(1, { depth: { recommended: "deep", deepOff: null } });
    const { asked } = await opened({ ...INBOX, decisions: [deep] }, () => ({ status: 200, body: { href: "/work#row-41" } }));
    const plan = screen.getByRole("article", { name: "Outcome 1" });
    const depths = within(plan).getByRole("group", { name: "Build depth" });
    expect(within(depths).getByRole("button", { name: /Deep/ }).getAttribute("aria-pressed")).toBe("true");
    expect(within(plan).getByRole("button", { name: /Build it \(deep\)/ })).toBeTruthy();
    // Switched to standard, the yes says so.
    fireEvent.click(within(depths).getByRole("button", { name: "Standard" }));
    fireEvent.click(within(plan).getByRole("button", { name: /^Build it/ }));
    await waitFor(() => expect(posts(asked)).toEqual(["POST /inbox/1/answer option=1&depth=standard"]));
  });

  it("holds Deep off, saying why, while no account has a deep task", async () => {
    await opened({ ...INBOX, decisions: [card(1, { depth: { recommended: "deep", deepOff: "No Claude account has a deep task yet. Add one in Settings, Starting agents." } })] });
    const depths = within(screen.getByRole("article", { name: "Outcome 1" })).getByRole("group", { name: "Build depth" });
    const deep = within(depths).getByRole("button", { name: /Deep/ }) as HTMLButtonElement;
    expect([deep.disabled, deep.title]).toEqual([true, "No Claude account has a deep task yet. Add one in Settings, Starting agents."]);
    expect(within(depths).getByRole("button", { name: "Standard" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("says what came of any other answer, and folds the card away on the next read", async () => {
    const { asked, reads } = await opened(INBOX, (path) => {
      reads["/inbox.json"] = { ...INBOX, decisions: [], answered: 3 };
      return { status: 200, body: { notice: path.includes("/2/") ? "Answer sent" : "?" } };
    });
    fireEvent.click(within(screen.getByRole("article", { name: "Which name?" })).getByRole("button", { name: /Short/ }));
    expect((await screen.findByText("Answer sent")).getAttribute("role")).toBe("status");
    await waitFor(() => expect(screen.queryByRole("article", { name: "Which name?" })).toBeNull());
    expect(posts(asked)).toEqual(["POST /inbox/2/answer option=1"]);
  });

  it("draws an ask card's carry-on line, and no answer on it starts anything (#6887)", async () => {
    const asked = card(3, { headline: "Keep the old route?", question: "Keep the old route?", planHtml: null, changes: [], youWillSee: [], size: [], carryOn: "The agent carries on with the recommended answer until you pick.", options: [
      { value: 1, label: "Keep it", effect: "Keeps the old route for a week.", recommended: true, builds: false, leads: "Starts nothing" },
      { value: 2, label: "Drop it", effect: "Removes the old route now.", recommended: false, builds: false, leads: "Starts nothing" },
    ] });
    await opened({ ...INBOX, decisions: [...INBOX.decisions.slice(0, 1), asked] });
    const article = screen.getByRole("article", { name: "Keep the old route?" });
    expect(within(article).getByRole("note").textContent).toBe("The agent carries on with the recommended answer until you pick.");
    expect(within(article).getAllByText("Starts nothing")).toHaveLength(2);
    expect(within(article).queryByText("Lines up its build on Work")).toBeNull();
    // A decision without it draws no such line.
    expect(within(screen.getByRole("article", { name: "Outcome 1" })).queryByText(/carries on/)).toBeNull();
  });

  it("says a refusal on the card it was about, and keeps the card", async () => {
    await opened(INBOX, () => ({ status: 502, body: { problem: "Anthropic did not take the token." } }));
    const plan = screen.getByRole("article", { name: "Outcome 1" });
    fireEvent.click(within(plan).getByRole("button", { name: /Build it/ }));
    expect((await within(plan).findByRole("alert")).textContent).toBe("Not done. Anthropic did not take the token.");
    expect(within(plan).getByRole("button", { name: /Build it/ })).toBeTruthy();
  });

  it("says a refusal at the top when the card it was about folds away, so the press never ends in silence", async () => {
    const { reads } = await opened(INBOX, () => {
      reads["/inbox.json"] = { ...INBOX, decisions: INBOX.decisions.filter((one) => one.id !== 1) };
      return { status: 409, body: { problem: "A newer plan was posted on #7001, so nothing was started." } };
    });
    fireEvent.click(within(screen.getByRole("article", { name: "Outcome 1" })).getByRole("button", { name: /Build it/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("Not done. A newer plan was posted on #7001, so nothing was started.");
    expect(screen.queryByRole("article", { name: "Outcome 1" })).toBeNull();
  });

  it("gives each row its anchor, so a link from Settings lands on a gap, and draws a cut-off link without failing", async () => {
    await opened(INBOX, undefined, "/inbox#%E0");
    expect(document.getElementById("gap-4")?.textContent).toContain("Frapp Devs Admin cannot reach Sentry");
    expect(document.getElementById("issue-22")).not.toBeNull();
  });

  it("sends the person's own words, and a Granted press on a gap", async () => {
    const { asked } = await opened(INBOX, (path) => ({ status: 200, body: { notice: path.endsWith("/granted") ? "Marked granted" : "Answer sent" } }));
    const plan = screen.getByRole("article", { name: "Outcome 1" });
    fireEvent.change(within(plan).getByRole("textbox"), { target: { value: "Split it in two first." } });
    fireEvent.click(within(plan).getByRole("button", { name: "Send" }));
    await screen.findByText("Answer sent");
    fireEvent.click(screen.getByRole("button", { name: "Granted: Frapp Devs Admin cannot reach Sentry" }));
    await screen.findByText("Marked granted");
    expect(posts(asked)).toEqual(["POST /inbox/1/answer text=Split+it+in+two+first.", "POST /inbox/gaps/4/granted"]);
  });

  it("opens the answered cards from the foot, and goes back to the Inbox", async () => {
    const { router } = await opened();
    fireEvent.click(screen.getByRole("link", { name: "Answered" }));
    await screen.findByRole("heading", { level: 1, name: "Answered" });
    expect(screen.getByRole("link", { name: /Build the plan for #7009\?/ }).getAttribute("href")).toBe("/issues/7009");
    fireEvent.click(screen.getByRole("link", { name: "Back to Inbox" }));
    await screen.findByRole("heading", { level: 1, name: "Inbox" });
    expect(router.state.location.pathname).toBe("/inbox");
  });
});
