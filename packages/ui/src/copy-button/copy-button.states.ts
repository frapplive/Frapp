import type { CopyWordsButtonProps } from "./copy-button.model";

/** Every state a copy button in words can be in, and what it then says. */
export const copyWordsStates: Record<
  string,
  { props: Omit<CopyWordsButtonProps, "onCopy" | "size">; says: string }
> = {
  "to press": {
    props: { label: "Copy the link", shown: null },
    says: "Copy the link",
  },
  "just copied": {
    props: { label: "Copy the link", shown: "copied" },
    says: "Copied",
  },
  "the clipboard refused": {
    props: { label: "Copy the link", shown: "failed" },
    says: "Couldn't copy",
  },
  "what it copies is still being made": {
    props: { label: "Copy the link", shown: null, pending: true },
    says: "Copy the link",
  },
};
