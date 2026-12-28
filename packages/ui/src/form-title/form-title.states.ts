import type { FormTitleProps } from "./form-title.model";

export const formTitleStates: Record<
  string,
  Omit<FormTitleProps, "onChange">
> = {
  blank: { label: "Question", value: "", maxLength: 200 },
  "with words of its own while blank": {
    label: "Title",
    placeholder: "What should we do?",
    value: "",
    maxLength: 80,
  },
  written: {
    label: "Question",
    value: "Which weekend works for the spring retreat?",
    maxLength: 200,
  },
  "a page's name": {
    label: "Name",
    value: "Officer training",
    maxLength: 80,
    display: true,
  },
};
