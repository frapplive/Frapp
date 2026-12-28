import type { FormRowProps, TypeRowProps } from "./form-row.model";

export const formRowStates: Record<string, Omit<FormRowProps, "children">> = {
  named: { title: "Birthday" },
  "with something wrong": { title: "Birthday", error: "Pick a day too." },
  "what it holds is the row": {},
};

export const typeRowStates: Record<string, Omit<TypeRowProps, "onChange">> = {
  blank: { title: "Major", value: "", placeholder: "Add" },
  typed: { title: "Major", value: "Economics", maxLength: 80 },
  "a phone number": {
    title: "Phone",
    value: "(555) 010-0199",
    kind: "phone",
  },
  "with something wrong": {
    title: "Graduating",
    value: "28",
    kind: "number",
    maxLength: 4,
    error: "Enter a year like 2028.",
  },
};
