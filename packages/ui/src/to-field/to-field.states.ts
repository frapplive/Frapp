type State = {
  /** Who or what is picked so far. */
  picked: string[];
  value: string;
  placeholder?: string;
  closed?: boolean;
};

/** Every state a To line can be in. */
export const toFieldStates: Record<string, State> = {
  empty: { picked: [], value: "", placeholder: "Name or role" },
  "with one picked": { picked: ["Jordan Ellis"], value: "" },
  "with the next being typed": {
    picked: ["Jordan Ellis", "Devin Okafor"],
    value: "Mar",
  },
  "Many people": {
    picked: [
      "Jordan Ellis",
      "Devin Okafor",
      "Marcus Hale",
      "Alexander Castellanos",
      "Theodore Whitfield",
      "Sam Whitaker",
      "Christopher Montgomery",
      "Eli Navarro",
      "Noah Brandt",
      "Bartholomew Featherstone",
    ],
    value: "",
  },
  "with someone written to alone": {
    picked: ["Jordan Ellis"],
    value: "",
    closed: true,
  },
};
