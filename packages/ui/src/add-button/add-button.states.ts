import type { AddButtonProps } from "./add-button.model";

const press = () => {};

/** Every plus there can be, and whether a press opens a list. */
export const addButtonStates: Record<
  string,
  { props: AddButtonProps; opens?: true }
> = {
  "one thing to add": {
    props: {
      label: "Upload backwork",
      adds: [{ label: "Upload backwork", icon: "upload", onSelect: press }],
    },
  },
  "a few to pick from": {
    props: {
      label: "Add files",
      adds: [
        { label: "Upload files", icon: "upload", onSelect: press },
        { label: "New folder", icon: "newFolder", onSelect: press },
      ],
    },
    opens: true,
  },
  'beside a "..."': {
    props: {
      label: "Upload to Finance",
      surface: "plain",
      adds: [{ label: "Upload here", icon: "upload", onSelect: press }],
    },
  },
};
