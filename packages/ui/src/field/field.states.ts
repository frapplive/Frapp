import type { FieldProps, SearchFieldProps } from "./field.model";

type FieldState = {
  field: FieldProps;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  /** The words around the control, in order. */
  says: string[];
};

/** Every state a field can be in, with a line or several in it. */
export const fieldStates: Record<string, FieldState> = {
  empty: {
    field: { label: "Major" },
    value: "",
    placeholder: "Economics",
    says: ["Major"],
  },
  "with words in it": {
    field: { label: "Major" },
    value: "Economics",
    says: ["Major"],
  },
  "with what is wrong under it": {
    field: { label: "Major", error: "Add your major" },
    value: "",
    says: ["Major", "Add your major"],
  },
  "with what is wrong in its label's place": {
    field: { label: "Email", wrong: "Check your email" },
    value: "jordan@",
    says: ["Check your email"],
  },
  "asked for by the page's title": {
    field: { label: "Email", labelHidden: true },
    value: "",
    placeholder: "you@school.edu",
    says: [],
  },
  "that can't change": {
    field: { label: "Email" },
    value: "jordan@school.edu",
    disabled: true,
    says: ["Email"],
  },
};

type SearchState = Omit<SearchFieldProps, "onChange" | "autoFocus">;

/** Every state a search can be in. */
export const searchStates: Record<string, SearchState> = {
  "nothing typed": { value: "", placeholder: "Search 47 members" },
  "with words in it": { value: "Jordan" },
  "that can't be typed in": { value: "", disabled: true },
};
