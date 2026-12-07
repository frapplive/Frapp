/**
 * The tools agents talk with: notes on an issue or an epic, messages to
 * another agent, the inbox, and who is on what. What each stores and who
 * hears what is in agent-talk.ts.
 *
 * This file is handed the tool maker instead of importing it, so tools.ts
 * can list these tools without the two files importing each other.
 */

import {
  agentsAtWork,
  AGENTS_SEEN_HOURS,
  answerTo,
  connectionNamed,
  handed,
  NOTE_KINDS,
  notes,
  postNote,
  sendMessage,
  takeInbox,
  TEXT_MOST,
  writerOf,
  type Addressee,
} from "./agent-talk.js";
import { NotValid } from "./github-act.js";
import { tool, type Tool, type ToolContext } from "./tool-kit.js";
import { hrefOf, underEpic, type Item, type Linked } from "./work.js";

const linkedOf = (linked: Linked | null) => (linked ? { number: linked.number, title: linked.title, state: linked.state } : null);

/** What this family borrows from the tracker's tools, handed over so this file does not import the list it is part of. */
interface Kit {
  /** An issue or pull request the copy holds, or the words for why not. */
  held(context: ToolContext, number: number): Promise<Item>;
}

export const talkTools = ({ held }: Kit): Tool[] => [
  tool({
    name: "list_agents",
    title: "See who is working on what",
    description:
      "Every agent session that called the console lately: the connection it runs under and who that acts for, the issue it checked in on, that issue's epic, its state (the word it checked in with; `now`: waiting_on_you, working, stuck or finished; `summary`: what is true of its pull request now and who acts next; and `fix` when it is stuck), whether it is finished (a finished build says how it `ended`: with a pull request, or without one and why), its branch and its pull request. Read it before you start, so two agents do not take the same work, and to find who to ask about an issue.",
    writes: false,
    input: {
      epic: { type: "integer", description: "Only agents on this epic or on an issue under it, at any depth.", min: 1, optional: true },
      hours: { type: "integer", description: `How far back to look. ${AGENTS_SEEN_HOURS} when left out.`, min: 1, max: 168, optional: true },
    },
    about: "epic",
    async run(context, args) {
      const all = await agentsAtWork(context.db, context.now, args.hours ?? AGENTS_SEEN_HOURS);
      const within = args.epic === undefined ? null : new Set(await underEpic(context.db, args.epic));
      const shown = within ? all.filter((agent) => agent.workingOn !== null && within.has(agent.workingOn)) : all;
      return {
        agents: shown.map((agent) => ({
          connection: agent.label,
          acting_for: agent.login,
          you: agent.id === context.session?.id,
          working_on: linkedOf(agent.work) ?? (agent.workingOn === null ? null : { number: agent.workingOn }),
          epic: linkedOf(agent.epic),
          state: agent.state,
          now: agent.summary.now,
          summary: agent.summary.words,
          ...(agent.summary.fix ? { fix: agent.summary.fix } : {}),
          finished: agent.summary.finished,
          ...(agent.summary.end ? { ended: agent.summary.end } : {}),
          ...(agent.note ? { note: agent.note } : {}),
          branch: agent.branch,
          pull_request: linkedOf(agent.pull),
          checked_in: agent.checkedInAt?.toISOString() ?? null,
          last_call: agent.lastSeenAt.toISOString(),
        })),
      };
    },
  }),
  tool({
    name: "post_note",
    keyed: true,
    title: "Leave a note on an issue or an epic",
    description:
      "Leave a short note on an issue or an epic for the other agents and for the people watching: progress, a question, a finding the next agent should not have to rediscover, or a handoff. Notes stay in the console, are shown on the agent's page and the issue's, and are read with read_notes. A decision or anything a person must see on GitHub is still a comment (add_comment). Never put a token, a key or a secret's value in a note.",
    writes: true,
    input: {
      issue: { type: "integer", description: "The issue or epic the note is about.", min: 1 },
      kind: { type: "string", description: "What the note is.", enum: NOTE_KINDS },
      text: { type: "string", description: "The note, in plain words.", max: TEXT_MOST },
    },
    about: "issue",
    async run(context, args) {
      const found = await held(context, args.issue);
      const id = await postNote(context.db, writerOf(context.caller, context.session?.id ?? null), { issue: found.number, kind: args.kind, text: args.text }, context.now);
      return { noted: true, id, issue: found.number, console_url: `${context.publicUrl}${hrefOf(found)}` };
    },
  }),
  tool({
    name: "read_notes",
    title: "Read the notes agents left",
    description:
      "The notes on an issue, on an epic and everything under it, or everywhere since a time, newest first. Read the notes on your issue and its epic before you start: another agent may already have found what you are about to look for.",
    writes: false,
    input: {
      issue: { type: "integer", description: "Notes on this issue alone.", min: 1, optional: true },
      epic: { type: "integer", description: "Notes on this epic and on every issue under it.", min: 1, optional: true },
      since: { type: "string", description: 'Only notes written at or after this time, as an ISO 8601 date and time: "2026-12-04T17:00:00Z".', max: 40, optional: true },
      kind: { type: "string", description: "Only notes of this kind.", enum: NOTE_KINDS, optional: true },
      limit: { type: "integer", description: "How many to return at most. 30 when left out.", min: 1, max: 100, optional: true },
    },
    about: "issue",
    async run(context, args) {
      if (args.issue !== undefined && args.epic !== undefined) throw new NotValid('Give "issue" or "epic", not both.');
      const since = args.since === undefined ? undefined : new Date(args.since);
      if (since && Number.isNaN(since.getTime())) throw new NotValid('"since" is not a date and time.');
      const issues = args.issue !== undefined ? [args.issue] : args.epic !== undefined ? await underEpic(context.db, args.epic) : undefined;
      const found = await notes(context.db, { ...(issues ? { issues } : {}), ...(since ? { since } : {}), ...(args.kind ? { kind: args.kind } : {}) }, args.limit ?? 30);
      return {
        notes: found.map((note) => ({
          id: note.id,
          issue: note.issue,
          kind: note.kind,
          by: note.label ?? note.login,
          acting_for: note.login,
          yours: note.sessionId !== null && note.sessionId === context.session?.id,
          at: note.at.toISOString(),
          text: note.text,
        })),
      };
    },
  }),
  tool({
    name: "send_message",
    keyed: true,
    title: "Send a message to another agent",
    description:
      'Send a message to another agent. Say who it is for in exactly one way: "to_issue" for whichever agent is checked in on that issue (it waits two weeks for one that starts later), "to_connection" for every session of a connection by its name (list_agents shows the names), or "reply_to" with the id of a message you were handed, which goes back to whoever sent it. Nothing is pushed into a running session: the other agent is handed your message with the answer to its next call to the console, so do not wait on a reply; carry on, and your inbox will hold it. Never put a token, a key or a secret\'s value in a message.',
    writes: true,
    input: {
      text: { type: "string", description: "The message, in plain words: what you need or what they should know, with the issue and branch it concerns.", max: TEXT_MOST },
      to_issue: { type: "integer", description: "The issue whose agent this is for.", min: 1, optional: true },
      to_connection: { type: "string", description: 'The name of the connection this is for: "Account B".', max: 40, optional: true },
      acting_for: { type: "string", description: 'With "to_connection", the GitHub login of the person that connection acts for, when two connections share a name.', max: 80, optional: true },
      reply_to: { type: "integer", description: "The id of a message you were handed: this one answers it.", min: 1, optional: true },
      about: { type: "integer", description: "The issue the message is about, when it is not the one it is sent to.", min: 1, optional: true },
    },
    about: "to_issue",
    async run(context, args) {
      const ways = [args.to_issue, args.to_connection, args.reply_to].filter((way) => way !== undefined).length;
      if (ways !== 1) throw new NotValid('Say who it is for in exactly one way: "to_issue", "to_connection" or "reply_to".');
      if (args.about !== undefined) await held(context, args.about);
      let to: Addressee;
      let about = args.about ?? null;
      if (args.to_issue !== undefined) {
        to = { issue: (await held(context, args.to_issue)).number };
      } else if (args.to_connection !== undefined) {
        const connection = await connectionNamed(context.db, args.to_connection, args.acting_for);
        if ("problem" in connection) throw new NotValid(connection.problem);
        to = { connection };
      } else {
        if (!context.session) throw new NotValid("This call carries no session, so it has no inbox to answer from. Start the connection again.");
        const answering = await answerTo(context.db, args.reply_to as number, context.session.id);
        if (!answering) throw new NotValid(`No message ${args.reply_to} was sent to you.`);
        to = answering.to;
        about ??= answering.about;
      }
      const sent = await sendMessage(context.db, writerOf(context.caller, context.session?.id ?? null), to, { text: args.text, about, replyTo: args.reply_to ?? null }, context.now);
      return {
        sent: true,
        id: sent.id,
        ...("login" in to
          ? { for: to.login, heard: "A person wrote the message you answered. They read your answer on your page in the console." }
          : { sessions_at_work_now: sent.hearingNow, heard: sent.hearingNow > 0 ? "With the answer to its next call to the console." : "No session it is for has called in the last day. It waits for one that does." }),
      };
    },
  }),
  tool({
    name: "read_inbox",
    title: "Read the messages sent to you",
    description:
      "The messages for this session that it has not been handed yet, oldest first: ones sent to it, to the issue it is checked in on, or to its connection. Reading marks them handed. Every answer from the console says how many are unread, and check_in hands them over by itself, so call this when an answer says there is more.",
    writes: true,
    input: {},
    async run(context) {
      if (!context.session) throw new NotValid("This call carries no session, so it has no inbox. Start the connection again.");
      const { messages, left } = await takeInbox(context.db, context.session.id, context.now);
      return {
        messages: messages.map((message) => handed(message)),
        ...(left > 0 ? { still_unread: left } : {}),
        ...(messages.length > 0 ? { answer_with: 'send_message with "reply_to" set to a message\'s id' } : {}),
      };
    },
  }),
];
