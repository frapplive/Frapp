import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AgentData, AgentsAtWorkData, DecisionCard, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const ID = "a".repeat(43);
const EARLIER = "b".repeat(43);
const SHELL: ShellData = {
  login: "octo-owner",
  work: 0,
  incident: false,
  agents: [
    {
      id: ID,
      label: "Frapp Devs Admin",
      on: "#7402",
      words: "Working",
      symbol: "run",
      needsPerson: false,
    },
  ],
  moreAgents: 2,
};

const row = (id: string, title: string, over: Partial<AgentsAtWorkData["groups"][number]["rows"][number]> = {}) => ({
  id,
  href: `/agents/${id}`,
  title,
  named: true,
  number: 7402,
  detail: "Frapp Devs Admin · Working · for octo-owner · last call just now",
  symbol: "run" as const,
  words: "Working",
  ...over,
});

const GROUPS: AgentsAtWorkData = {
  view: "groups",
  groups: [
    {
      key: "waiting_on_you",
      title: "Waiting on you",
      rows: [
        row("c".repeat(43), "Plan the agents page", {
          href: "/work#issue-7402",
          symbol: "wt",
          words: "Plan 195 waits for a yes",
        }),
      ],
      empty: "Nothing waits on a person.",
      folded: false,
      link: null,
    },
    {
      key: "working",
      title: "Working",
      rows: [row(ID, "Agents in React")],
      empty: "No agent is working.",
      folded: false,
      link: null,
    },
    {
      key: "finished",
      title: "Finished today",
      rows: [
        row("d".repeat(43), "Merged work", {
          symbol: "mg",
          words: "#40 merged",
        }),
      ],
      empty: null,
      folded: true,
      link: null,
    },
  ],
};
const EPICS: AgentsAtWorkData = {
  view: "epic",
  groups: [
    {
      key: "e7174",
      title: "Console rebuild",
      rows: [row(ID, "Agents in React")],
      empty: null,
      folded: false,
      link: { label: "Open the epic", href: "/issues/7174" },
    },
    {
      key: "none",
      title: "No issue named",
      rows: [row("e".repeat(43), "No issue named", { named: false, number: null })],
      empty: null,
      folded: false,
      link: null,
    },
  ],
};
const EMPTY: AgentsAtWorkData = {
  view: "groups",
  groups: [
    {
      key: "waiting_on_you",
      title: "Waiting on you",
      rows: [],
      empty: "Nothing waits on a person.",
      folded: false,
      link: null,
    },
    {
      key: "working",
      title: "Working",
      rows: [],
      empty: "No agent is working.",
      folded: false,
      link: null,
    },
  ],
};

const CARD: DecisionCard = {
  id: 12,
  issue: 7402,
  title: "Agents in React",
  issueHref: "/issues/7402",
  headline: "Agents and the agent page are React pages",
  question: "Build it?",
  by: "Frapp Devs Admin",
  askedAt: "2026-12-08T14:06:30.654Z",
  reason: "It is the whole job.",
  returned: null,
  pull: null,
  claims: [],
  claimsMissing: null,
  changes: [],
  youWillSee: [],
  size: [],
  options: [
    {
      value: 1,
      label: "Build it as written",
      effect: "Starts the build.",
      recommended: true,
      builds: true,
      leads: "Lines up its build on Work",
    },
    {
      value: 2,
      label: "Hold",
      effect: "Starts nothing.",
      recommended: false,
      builds: false,
      leads: "Starts nothing",
    },
  ],
  planHtml: "<p>The plan.</p>",
  answeredBy: null,
  carryOn: null,
};

const AGENT: AgentData = {
  id: ID,
  title: "Agents in React",
  number: 7402,
  account: "Frapp Devs Admin",
  sessionLink: "https://claude.ai/code/session_abc",
  callsHref: `/settings/gateway?session=${ID}#calls`,
  card: CARD,
  thread: [
    {
      key: "note-1",
      at: "2026-12-08T14:00:00.000Z",
      by: "Frapp Devs Admin",
      chip: "Progress",
      issue: null,
      heard: null,
      when: "10 min ago",
      html: "<p>Halfway <strong>there</strong>.</p>",
    },
    {
      key: "message-2",
      at: "2026-12-08T14:05:00.000Z",
      by: "octo-owner",
      chip: "To this agent",
      issue: null,
      heard: { symbol: "wt", word: "Waits for its next call" },
      when: "5 min ago",
      html: "<p>Hold on.</p>",
    },
  ],
  textMost: 4000,
  calls: {
    total: 40,
    link: "All of them",
    rows: [
      {
        id: 1,
        symbol: "ok",
        word: "Done",
        tool: "check_in",
        about: { number: 7402, href: "/issues/7402" },
        when: "just now",
      },
    ],
  },
  state: { symbol: "run", words: "Working", lastCall: "Last call just now" },
  work: [
    {
      number: 7402,
      title: "Agents in React",
      href: "/issues/7402",
      symbol: "hand",
      word: "In progress",
    },
    {
      number: 7174,
      title: "Console rebuild",
      href: "/issues/7174",
      symbol: "idle",
      word: "Backlog",
    },
  ],
  workEmpty: null,
  earlier: [
    {
      id: EARLIER,
      href: `/agents/${EARLIER}`,
      symbol: "ok",
      words: "Plan session · Plan 195 built",
      when: "1 h ago",
    },
  ],
  details: [
    { label: "Connection", value: "Frapp Devs Admin", mono: false },
    { label: "Branch", value: "claude/clever-davinci-rxlb3r", mono: true },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

async function agents(
  data: Record<string, unknown> = {
    "/agents.json": GROUPS,
    "/agents.json?view=epic": EPICS,
  },
  at = "/agents",
) {
  const asked = answer({ "/shell.json": SHELL, ...data });
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Agents" });
  return { asked, ...drawn };
}

describe("the Agents page (#7402)", () => {
  it("groups the rows by what needs to happen, folds Finished, and opens a waiting plan's card on Work", async () => {
    await agents();
    await screen.findByRole("region", { name: "Working" });
    expect(screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"))).toEqual(["Waiting on you", "Working"]);
    expect(screen.getByRole("link", { name: /Plan the agents page/ }).getAttribute("href")).toBe("/work#issue-7402");
    expect(screen.getByRole("link", { name: /Agents in React/ }).getAttribute("href")).toBe(`/agents/${ID}`);
    // Finished today is folded, count only, and opens in place.
    const finished = screen.getByText("Finished today").closest("details");
    expect(finished?.open).toBe(false);
    expect(within(finished as HTMLElement).getByText("1")).toBeTruthy();
    // The one button goes to the MCP gateway.
    const header = screen.getByRole("heading", { level: 1, name: "Agents" }).closest("header") as HTMLElement;
    expect(within(header).getByRole("link", { name: "MCP gateway" }).getAttribute("href")).toBe("/settings/gateway");
    // The accounts are Health › Agents', not this page's.
    expect(screen.queryByText("Claude accounts")).toBeNull();
  });

  it("has By epic as an address, so Back returns to what needs to happen", async () => {
    const { asked, router } = await agents();
    const tabs = screen.getByRole("navigation", { name: "Agents views" });
    expect(within(tabs).getByRole("link", { name: "What needs to happen" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(tabs).getByRole("link", { name: "By epic" }));
    await screen.findByRole("region", { name: "Console rebuild" });
    expect(asked).toContain("/agents.json?view=epic");
    expect(screen.getByRole("link", { name: "Open the epic" }).getAttribute("href")).toBe("/issues/7174");
    expect(within(tabs).getByRole("link", { name: "By epic" }).getAttribute("aria-current")).toBe("page");
    await act(() => router.navigate(-1));
    await screen.findByRole("region", { name: "Waiting on you" });
    expect(router.state.location.search).toBe("");
  });

  it("says when nothing waits and nothing is working", async () => {
    await agents({ "/agents.json": EMPTY });
    expect(await screen.findByText("Nothing waits on a person.")).toBeTruthy();
    expect(screen.getByText("No agent is working.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Stuck" })).toBeNull();
  });

  it("is reached from the sidebar's Running agents, its rows and N more", async () => {
    const { router } = await agents({
      "/agents.json": GROUPS,
      [`/agents/${ID}.json`]: AGENT,
    });
    expect((await screen.findByRole("link", { name: "Running agents" })).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "2 more" }).getAttribute("href")).toBe("/agents");
    await act(() => router.navigate(`/agents/${ID}`));
    await screen.findByRole("heading", { level: 1, name: "Agents in React" });
  });
});

async function agentPage(data: AgentData | null = AGENT, write?: (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined, at = `/agents/${ID}`) {
  const reads: Record<string, unknown> = {
    "/shell.json": SHELL,
    "/agents.json": GROUPS,
    ...(data ? { [`/agents/${ID}.json`]: data } : {}),
  };
  const asked = answer(reads, 200, write);
  liveStream();
  const drawn = drawApp(at);
  return { asked, reads, ...drawn };
}

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

describe("an agent's page (#7402)", () => {
  it("draws its plan's card, its thread, its calls, its state, its work, the session before it and its details", async () => {
    await agentPage();
    await screen.findByRole("heading", { level: 1, name: "Agents in React" });
    expect(
      screen.getByRole("article", {
        name: "Agents and the agent page are React pages",
      }),
    ).toBeTruthy();
    const talk = screen.getByRole("region", { name: "Notes and messages" });
    expect(within(talk).getByText("there").tagName).toBe("STRONG");
    expect(within(talk).getByRole("img", { name: "Waits for its next call" })).toBeTruthy();
    const calls = screen.getByRole("region", { name: "Calls" });
    expect(within(calls).getByRole("link", { name: "All of them" }).getAttribute("href")).toBe(`/settings/gateway?session=${ID}#calls`);
    expect(within(calls).getByRole("link", { name: "#7402" }).getAttribute("href")).toBe("/issues/7402");
    expect(
      within(screen.getByRole("region", { name: "Working on" }))
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/issues/7402", "/issues/7174"]);
    expect(
      within(screen.getByRole("region", { name: "Before it on this work" }))
        .getByRole("link")
        .getAttribute("href"),
    ).toBe(`/agents/${EARLIER}`);
    expect(within(screen.getByRole("region", { name: "Details" })).getByText("claude/clever-davinci-rxlb3r")).toBeTruthy();
    // Its sidebar row is the one marked.
    await screen.findByRole("link", { name: "Running agents" });
    expect((await screen.findByRole("link", { name: /Frapp Devs Admin\s*#7402/ })).getAttribute("aria-current")).toBe("page");
  });

  it("has a menu with its calls in the log and its own Claude link, which says it opens a new tab as its account", async () => {
    const { router } = await agentPage();
    await screen.findByRole("heading", { level: 1, name: "Agents in React" });
    const opened = vi.spyOn(window, "open").mockImplementation(() => null);
    fireEvent.click(screen.getByRole("button", { name: "More for this agent" }));
    // The MCP gateway is a React page (#7403): its calls open in the app.
    fireEvent.click(screen.getByRole("menuitem", { name: "Its calls in the log" }));
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe(`/settings/gateway?session=${ID}`));
    await act(() => router.navigate(-1));
    fireEvent.click(await screen.findByRole("button", { name: "More for this agent" }));
    fireEvent.click(
      screen.getByRole("menuitem", {
        name: "Open in Claude, as Frapp Devs Admin (new tab)",
      }),
    );
    expect(opened).toHaveBeenCalledWith("https://claude.ai/code/session_abc", "_blank", "noopener,noreferrer");
  });

  it("goes Back to where the person came from, or to Agents from a link opened outside", async () => {
    const { router } = await agentPage(AGENT, undefined, "/agents");
    await screen.findByRole("heading", { level: 1, name: "Agents" });
    fireEvent.click(await screen.findByRole("link", { name: /Agents in React/ }));
    await screen.findByRole("heading", { level: 1, name: "Agents in React" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { level: 1, name: "Agents" });
    expect(router.state.location.pathname).toBe("/agents");
  });

  it("goes Back to Agents when the page was the first one opened", async () => {
    const { router } = await agentPage();
    await screen.findByRole("heading", { level: 1, name: "Agents in React" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { level: 1, name: "Agents" });
    expect(router.state.location.pathname).toBe("/agents");
  });

  it("sends a message once on Send or Ctrl+Enter, says it was sent, and keeps what was typed when it is refused", async () => {
    let refuse = true;
    const { asked } = await agentPage(AGENT, (path) =>
      path.endsWith("/message")
        ? refuse
          ? {
              status: 422,
              body: { problem: "That looks like it holds a token or a key." },
            }
          : { status: 201, body: { notice: "Message sent" } }
        : undefined,
    );
    const box = await screen.findByRole("textbox", {
      name: "Message Frapp Devs Admin",
    });
    fireEvent.change(box, { target: { value: "use ghp_secret" } });
    const talk = screen.getByRole("region", { name: "Notes and messages" });
    fireEvent.click(within(talk).getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Not sent. That looks like it holds a token or a key.")).toBeTruthy();
    expect((box as HTMLTextAreaElement).value).toBe("use ghp_secret");
    refuse = false;
    fireEvent.change(box, { target: { value: "Hold until #12 merges." } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    expect(await screen.findByText("Message sent")).toBeTruthy();
    expect((box as HTMLTextAreaElement).value).toBe("");
    expect(posts(asked)).toEqual([`POST /agents/${ID}/message text=use+ghp_secret`, `POST /agents/${ID}/message text=Hold+until+%2312+merges.`]);
  });

  it("answers its plan's card in place, saying a refusal on the card", async () => {
    const { asked } = await agentPage(AGENT, (path) => (path === "/cards/12/answer" ? { status: 409, body: { problem: "The plan was replaced." } } : undefined));
    await screen.findByRole("heading", { level: 1, name: "Agents in React" });
    fireEvent.click(screen.getByRole("button", { name: /Hold.*Starts nothing/ }));
    const card = screen.getByRole("article", {
      name: "Agents and the agent page are React pages",
    });
    await waitFor(() => expect(within(card).getByRole("alert").textContent).toBe("Not done. The plan was replaced."));
    expect(posts(asked)).toEqual(["POST /cards/12/answer option=2"]);
  });

  it("sends a message once, however often Ctrl+Enter is pressed while it is on its way", async () => {
    const { asked } = await agentPage(AGENT, (path) => (path.endsWith("/message") ? { status: 201, body: { notice: "Message sent" } } : undefined));
    const box = await screen.findByRole("textbox", {
      name: "Message Frapp Devs Admin",
    });
    fireEvent.change(box, { target: { value: "Once." } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
    expect(await screen.findByText("Message sent")).toBeTruthy();
    expect(posts(asked)).toEqual([`POST /agents/${ID}/message text=Once.`]);
  });

  it("starts empty on another agent's page, so nothing typed for one is sent to another", async () => {
    const { router } = await agentPage(AGENT, undefined, `/agents/${ID}`);
    const reads = {
      "/shell.json": SHELL,
      [`/agents/${ID}.json`]: AGENT,
      [`/agents/${EARLIER}.json`]: {
        ...AGENT,
        id: EARLIER,
        title: "The plan before it",
        card: null,
      },
    };
    answer(reads);
    const box = await screen.findByRole("textbox", {
      name: "Message Frapp Devs Admin",
    });
    fireEvent.change(box, { target: { value: "Stop, wrong branch." } });
    await act(() => router.navigate(`/agents/${EARLIER}`));
    await screen.findByRole("heading", {
      level: 1,
      name: "The plan before it",
    });
    expect(
      (
        screen.getByRole("textbox", {
          name: "Message Frapp Devs Admin",
        }) as HTMLTextAreaElement
      ).value,
    ).toBe("");
  });

  it("says in a toast a refusal for a card that left the page meanwhile", async () => {
    const reads: Record<string, unknown> = {
      "/shell.json": SHELL,
      [`/agents/${ID}.json`]: AGENT,
    };
    answer(reads, 200, (path) => {
      if (path !== "/cards/12/answer") return undefined;
      // A newer plan replaced it: the next read has no card.
      reads[`/agents/${ID}.json`] = { ...AGENT, card: null };
      return {
        status: 409,
        body: { problem: "A newer plan was posted on #7402." },
      };
    });
    liveStream();
    drawApp(`/agents/${ID}`);
    fireEvent.click(await screen.findByRole("button", { name: /Hold.*Starts nothing/ }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(await within(toasts).findByText("A newer plan was posted on #7402.")).toBeTruthy();
    expect(within(toasts).getByText("Not sent: Hold: #7402")).toBeTruthy();
    expect(within(toasts).getByRole("button", { name: "Retry: Hold: #7402" })).toBeTruthy();
    expect(
      screen.queryByRole("article", {
        name: "Agents and the agent page are React pages",
      }),
    ).toBeNull();
  });

  it("lists a card's answers without a button for someone who may not answer it, and says who does", async () => {
    await agentPage({
      ...AGENT,
      card: {
        ...CARD,
        answeredBy: "winston, whose account asked, or the owner answers this.",
      },
    });
    const card = await screen.findByRole("article", {
      name: "Agents and the agent page are React pages",
    });
    expect(within(card).queryAllByRole("button")).toEqual([]);
    expect(within(card).queryByText("Answer in your own words")).toBeNull();
    expect(within(card).getByText("Build it as written")).toBeTruthy();
    expect(within(card).getByText("winston, whose account asked, or the owner answers this.")).toBeTruthy();
  });

  it("draws a plan's claims first, the refuted one marked, and says when a brief's claims were not sent (#7617)", async () => {
    await agentPage({
      ...AGENT,
      card: {
        ...CARD,
        claims: [
          { n: 1, claim: "post_plan has no claims field", verdict: "CONFIRMED", evidence: "tools-agents.ts" },
          { n: 2, claim: "The Hub posts to #dev", verdict: "REFUTED", evidence: "HUB_ENABLED is false" },
        ],
      },
    });
    const card = await screen.findByRole("article", { name: "Agents and the agent page are React pages" });
    const claims = within(card).getByRole("list", { name: "Claims from the brief" });
    const rows = within(claims).getAllByRole("listitem");
    expect(rows.map((row) => row.className)).toEqual(["cclr", "cclr bad"]);
    expect(within(rows[1] as HTMLElement).getByRole("img", { name: "Refuted" })).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("Refuted:")).toBeTruthy();
    // First: before the issue and the changes.
    expect(claims.compareDocumentPosition(within(card).getByText("Issue")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says on the card when the brief had claims and the plan sent none (#7617)", async () => {
    await agentPage({ ...AGENT, card: { ...CARD, claimsMissing: "The brief has claims to check, and this plan sent none: read the plan for what it found." } });
    const card = await screen.findByRole("article", { name: "Agents and the agent page are React pages" });
    expect(within(card).getByRole("note").textContent).toMatch(/this plan sent none/);
    expect(within(card).queryByRole("list", { name: "Claims from the brief" })).toBeNull();
  });

  it("says when the console knows no such agent", async () => {
    await agentPage(null);
    expect(await screen.findByText("The console knows no agent at this address.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "No such agent" })).toBeTruthy();
  });
});
