/*
 * The six feature pages' words, from the canvas's `features.mjs` (the
 * approved boards Chat, Events, Tasks, Minutes, Documents and Ask; Minutes is
 * named Meetings since #8871, and keeps its address). One
 * statement, one scene, then what Frapp Intelligence does there.
 */

export type FeatureKey =
  "chat" | "events" | "tasks" | "minutes" | "documents" | "ask";

export type FeaturePageCopy = {
  name: string;
  path: `/${FeatureKey}`;
  line: string;
  sub: string;
  aiLine: string;
  you: string;
  frapp: string;
};

export const FEATURE_PAGES: Record<FeatureKey, FeaturePageCopy> = {
  chat: {
    name: "Chat",
    path: "/chat",
    line: "Chat for the whole chapter.",
    sub: "Channels for chapter business, the committees and the tailgate. Direct messages for everything else.",
    aiLine: "Back in a busy channel in one tap.",
    you: "Open the channel.",
    frapp:
      "Sums up what you missed, line by line, and answers a question right where you asked it.",
  },
  events: {
    name: "Events",
    path: "/events",
    line: "Attendance without the roll call.",
    sub: "Mark a meeting required. Everyone scans the code at the door, and the chapter sees who is here, who is excused and who is not.",
    aiLine: "Less to run before and after every meeting.",
    you: "Put the meeting on the calendar and mark it required.",
    frapp:
      "Suggests the agenda from last week's minutes, counts who checked in, and notices what the chapter did this time last year.",
  },
  tasks: {
    name: "Tasks",
    path: "/tasks",
    line: "Who has it, and by when.",
    sub: "Give a task to a committee or to one person, or leave it up for grabs.",
    aiLine: "Nobody has to chase anybody.",
    you: "Say who has it and when it is due.",
    frapp:
      "Sets a task up when you ask for one, suggests the ones your minutes named, and approves one more day when the reason holds up.",
  },
  minutes: {
    name: "Meetings",
    path: "/minutes",
    line: "Notes that turn into tasks.",
    sub: "Record the meeting, or write down what the chapter decided. Frapp suggests the tasks that came out of it, and you add the ones you want.",
    aiLine: "You don't have to write the minutes.",
    you: "Hit Record on your phone, or take notes.",
    frapp:
      "Drafts the minutes, pulls out the tasks with the line each one came from, and lists every date the meeting named.",
  },
  documents: {
    name: "Documents",
    path: "/documents",
    line: "The bylaws, the budget, the files.",
    sub: "Folders for the whole chapter, or only for the people who need them.",
    aiLine: "Nobody digs through folders.",
    you: "Upload the file once.",
    frapp:
      "Reads it, answers from it, and shows which file the answer came from.",
  },
  ask: {
    name: "Ask",
    path: "/ask",
    line: "Ask about something from three years ago.",
    sub: "Answers come from your chapter's own messages, minutes and documents, with the source shown.",
    aiLine: "Ask for it, and it is set up.",
    you: "Type what you want in one sentence.",
    frapp:
      "Finds the answer with its source, or sets up the task, the event or the points and waits for your yes.",
  },
};
