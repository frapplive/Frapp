import { describe, expect, it } from "vitest";

import type { Message, Note, WorkingAgent } from "../agent-talk.js";
import type { Call } from "../call-log.js";
import type { Card } from "../cards.js";
import { agentData } from "./agents-data.js";

const NOW = new Date("2026-12-08T12:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const agent = {
  id: "a".repeat(43),
  workingOn: 7402,
  title: "Agents in React",
  label: "Frapp Devs Admin",
  login: "octo-owner",
  githubId: 1,
  branch: null,
  sessionLink: null,
  clientName: null,
  lastSeenAt: at(1),
  checkedInAt: null,
  startedAt: at(60),
  start: null,
  ownPlan: null,
  kind: null,
  work: null,
  epic: null,
  pull: null,
  summary: { words: "Working", symbol: "run" },
} as unknown as WorkingAgent;

const note = (id: number, minutes: number): Note => ({
  id,
  at: at(minutes),
  issue: 7402,
  kind: "progress",
  text: `Note ${id}`,
  login: "octo-owner",
  label: "Frapp Devs Admin",
  sessionId: agent.id,
});
const message = (id: number, minutes: number): Message =>
  ({
    id,
    at: at(minutes),
    text: `Message ${id}`,
    about: 7402,
    fromLogin: "octo-owner",
    fromLabel: null,
    fromSessionId: null,
    toSessionId: agent.id,
    toIssue: null,
    toLabel: null,
    toLogin: null,
    replyTo: null,
    readAt: null,
  }) as Message;
const call = (id: number): Call =>
  ({
    id,
    at: at(id),
    tool: "check_in",
    method: "tools/call",
    outcome: "ok",
    target: null,
    workingOn: 7402,
  }) as Call;

const card = {
  id: 12,
  issue: 7402,
  title: "Agents in React",
  byGithubId: 2,
  byLogin: "winston",
  byLabel: "Winston's account",
  bySession: null,
  planId: 195,
  planBody: "The plan.",
  planDepth: "standard",
  deepReady: false,
  question: "Build it?",
  options: [
    {
      label: "Build it",
      effect: "Starts the build.",
      recommended: true,
      builds: true,
    },
    {
      label: "Hold",
      effect: "Starts nothing.",
      recommended: false,
      builds: false,
    },
  ],
  reason: "It is ready.",
  state: "open",
  answerOption: null,
  answerText: null,
  answeredBy: null,
  answeredAt: null,
  said: null,
  relayedBy: null,
  askedAt: at(30),
  facts: { outcome: null, changes: [], youWillSee: [], pull: null, size: null },
  claims: [],
  claimsMissing: false,
  pull: null,
  returned: null,
  carryOn: false,
  go: null,
  givesGo: false,
    finding: false,
  askedFrom: null,
  answerHandedAt: null,
  answeredByGithubId: null,
  resumed: null,
  resumeWaiting: false,
} as Card;

const read = (over: Partial<Parameters<typeof agentData>[0]> = {}) =>
  agentData({
    agent,
    notes: [],
    messages: [],
    calls: { total: 0, rows: [] },
    earlier: [],
    card: null,
    reader: { githubId: 1, owner: true },
    now: NOW,
    ...over,
  });

describe("an agent's page read (#7402)", () => {
  it("runs its notes and messages as one thread, oldest first, whatever order each arrives in", () => {
    // Both reads arrive newest first (`order by id desc`).
    const thread = read({
      notes: [note(3, 5), note(1, 40)],
      messages: [message(4, 1), message(2, 20)],
    }).thread;
    expect(thread.map((entry) => entry.key)).toEqual(["note-1", "message-2", "note-3", "message-4"]);
  });

  it("says In the log while every call is shown, and All of them when more are in the log", () => {
    expect(read({ calls: { total: 2, rows: [call(1), call(2)] } }).calls.link).toBe("In the log");
    expect(read({ calls: { total: 40, rows: [call(1), call(2)] } }).calls.link).toBe("All of them");
  });

  it("offers its plan's card to whoever may answer it, and tells anyone else who does", () => {
    expect(read({ card, reader: { githubId: 1, owner: true } }).card?.answeredBy).toBeNull();
    expect(read({ card, reader: { githubId: 2, owner: false } }).card?.answeredBy).toBeNull();
    expect(read({ card, reader: { githubId: 3, owner: false } }).card?.answeredBy).toBe("winston, whose account asked, or the owner answers this.");
    // A card no longer open is not drawn.
    expect(read({ card: { ...card, state: "answered" } }).card).toBeNull();
  });
});
