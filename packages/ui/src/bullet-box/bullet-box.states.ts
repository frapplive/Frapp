import type { BulletBoxProps } from "./bullet-box.model";

/** Every state it can be in, and the lines both drawings show in it. */
export const bulletBoxStates: Record<
  string,
  { props: Omit<BulletBoxProps, "onChange">; lines: string[]; says: string }
> = {
  "nothing written yet": {
    props: { value: "", label: "In short", placeholder: "What happened" },
    lines: [""],
    says: "What happened",
  },
  "lines written before, with the marks they were typed with": {
    props: {
      value: "- Formal moves\n• Crews of three",
      label: "In short",
      placeholder: "What happened",
    },
    lines: ["Formal moves", "Crews of three"],
    says: "",
  },
};
