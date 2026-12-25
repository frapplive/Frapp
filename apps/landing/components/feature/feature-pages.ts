/*
 * The words on Tasks, Documents and Ask, the feature pages still in the old
 * look, from the canvas's `features.mjs`. One statement, one scene, then what
 * Frapp Intelligence does there.
 */

export type FeatureKey = "tasks" | "documents" | "ask";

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
  tasks: {
    name: "Tasks",
    path: "/tasks",
    line: "Your officers can see who has a task and when it's due.",
    sub: "Give a task to a committee or to one person, or leave it up for grabs.",
    aiLine: "Frapp can set the task up for you.",
    you: "Say who has it and when it is due.",
    frapp: "Sets up the task, and gives out the ones from the minutes.",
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
