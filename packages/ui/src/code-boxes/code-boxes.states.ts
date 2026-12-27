import type { CodeBoxesProps } from "./code-boxes.model";

type State = Pick<CodeBoxesProps, "value" | "checking" | "invalid">;

/** Every state an emailed code's boxes can be in, on a page or the house. */
export const codeBoxesStates: Record<string, State> = {
  empty: { value: "" },
  "half typed": { value: "482" },
  "being checked": { value: "482915", checking: true },
  wrong: { value: "", invalid: true },
};
