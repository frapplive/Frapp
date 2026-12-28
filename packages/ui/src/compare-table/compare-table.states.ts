import type { CompareTableProps } from "./compare-table.model";

const parts: Omit<CompareTableProps, "rows"> = {
  heads: [
    { name: "Jordan Ellis", line: "Signed up Sep 2" },
    { name: "Jordan Ellis", line: "Added Aug 28" },
  ],
  words: {
    none: "None",
    notKept: "not kept",
    moreNotes: (more) => `+${more} more`,
  },
  faceOf: ({ name }) => ({ name }),
};

export const compareTableStates: Record<string, CompareTableProps> = {
  "one of each": {
    ...parts,
    rows: [
      {
        key: "stage",
        label: "Stage",
        cells: [
          { text: "New", kept: false },
          { text: "Engaged", kept: true },
        ],
      },
      {
        key: "owner",
        label: "Owner",
        cells: [
          { text: null, kept: true },
          {
            text: "Finn Gallagher",
            member: { id: "finn", name: "Finn Gallagher" },
            kept: true,
          },
        ],
      },
      {
        key: "email",
        label: "Email",
        cells: [
          { text: "jordan.ellis@example.com", kept: true },
          { text: "jellis@example.edu", kept: false },
        ],
      },
      {
        key: "class",
        label: "Class",
        cells: [
          { text: "2029", kept: true },
          { text: null, kept: false },
        ],
      },
      {
        key: "notes",
        label: "Notes",
        cells: [
          { text: null, kept: true },
          { text: "Met at the cookout.", kept: true, more: 2 },
        ],
      },
    ],
  },
};
