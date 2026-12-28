import type { SuggestRow } from "./suggest-list.model";

const TINT = { fill: "#33302a", text: "#e8c468" };

/** Every list there is, by what is typed to open it. */
export const suggestListStates: Record<
  string,
  { label: string; title?: string; rows: SuggestRow<never>[] }
> = {
  "people, then roles": {
    label: "People and roles",
    rows: [
      {
        key: "cole",
        lead: { face: { tint: TINT } },
        label: "Cole Hartman",
        after: "Recruitment Chair",
      },
      { key: "maya", lead: { face: { tint: TINT } }, label: "Maya Kim" },
      {
        key: "chairs",
        lead: { symbol: "people", tint: "#8fa7ff" },
        label: "Committee chairs",
        after: "8 people",
        ruled: true,
      },
      {
        key: "everyone",
        lead: { symbol: "people" },
        label: "everyone",
        after: "Everyone in the chapter",
      },
    ],
  },
  "tasks, events and documents": {
    label: "Tasks, events and documents",
    rows: [
      {
        key: "van",
        lead: { symbol: "task" },
        label: "Book the van for the retreat",
        detail: "Ben Castillo · Due December 4",
        late: true,
      },
      {
        key: "deposit",
        lead: { symbol: "task" },
        label: "Pay the deposit",
        detail: "Done",
        quiet: true,
      },
      {
        key: "formal",
        lead: { symbol: "event" },
        label: "Formal",
        detail: "Saturday, December 12",
      },
      {
        key: "bylaws",
        lead: { symbol: "document" },
        label: "Bylaws",
        detail: "Document",
      },
    ],
  },
  "commands, and what each does": {
    label: "Commands",
    rows: [
      { key: "poll", label: "/poll", detail: "Ask a question" },
      { key: "hours", label: "/hours", detail: "Log service hours" },
    ],
  },
  "which one a name meant": {
    label: "Which Jake?",
    title: "Which Jake?",
    rows: [
      { key: "a", label: "Jake Smith", detail: "Sophomore" },
      { key: "b", label: "Jake Stone", detail: "Junior" },
    ],
  },
};
