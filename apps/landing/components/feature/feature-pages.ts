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
    aiLine: "You can be away for a day and still know what happened.",
    you: "Open Frapp when you get back.",
    frapp:
      "Tells you what you missed, and answers a question right where you asked it.",
  },
  events: {
    name: "Events",
    path: "/events",
    line: "Take attendance for the whole chapter from one list.",
    sub: "Mark who's here, late or excused. Anybody who can't make it can ask to be excused.",
    aiLine: "Less to run before and after every meeting.",
    you: "Put the meeting on the calendar and mark it required.",
    frapp:
      "Suggests the agenda, and remembers what the chapter did this time last year.",
  },
  tasks: {
    name: "Tasks",
    path: "/tasks",
    line: "Your officers can see who has a task and when it's due.",
    sub: "Give a task to a committee or to one person, or leave it up for grabs.",
    aiLine: "Frapp can set the task up for you.",
    you: "Say who has it and when it is due.",
    frapp:
      "Sets up the task, gives out the ones from the minutes, and can give somebody one more day.",
  },
  minutes: {
    name: "Meetings",
    path: "/minutes",
    line: "Record the meeting, and Frapp drafts the minutes.",
    sub: "Everybody who said they'd do something gets a task for it.",
    aiLine: "You check the minutes instead of writing them.",
    you: "Hit Record, or take notes.",
    frapp: "Drafts the minutes, and pulls out the tasks and the dates.",
  },
  documents: {
    name: "Documents",
    path: "/documents",
    line: "The bylaws, the budget, the files.",
    sub: "Folders for the whole chapter, or only for the people who need them.",
    aiLine: "Ask a question, and Frapp finds the file it's in.",
    you: "Upload the file once.",
    frapp: "Answers from it, and shows you the file.",
  },
  ask: {
    name: "Ask",
    path: "/ask",
    line: "Ask about something from three years ago.",
    sub: "Answers come from your chapter's own messages, minutes and documents, with the source shown.",
    aiLine: "Ask for it, and it is set up.",
    you: "Type what you want in one sentence.",
    frapp:
      "Finds the answer, or sets up the task or the event for you to approve.",
  },
};
