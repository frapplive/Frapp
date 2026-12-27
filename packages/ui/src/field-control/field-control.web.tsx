"use client";

import { createContext, useContext } from "react";

export { filledPicks } from "./filled";

/**
 * What a browser draws in and around a field, set once for all of them: no
 * outline of its own, the empty one's words, and its autofill, whose color is
 * kept off by drawing the field's fill from inside.
 */
const TYPED_CLASS =
  "fr:font-sans fr:outline-none fr:transition-colors fr:placeholder:text-text-faint fr:autofill:shadow-field-autofill fr:disabled:cursor-default";

/**
 * A field that draws its own edge. It is faint when it can't change, also
 * where the form round it says so (`fieldset disabled`), which only the
 * browser knows.
 */
export const ENTRY_CLASS = `fr:disabled:opacity-disabled ${TYPED_CLASS}`;

/** The field inside a box that draws the edge: nothing of its own but words. */
export const BARE_ENTRY_CLASS = `fr:border-0 fr:bg-transparent fr:p-0 ${TYPED_CLASS}`;

/**
 * What the `Field` around a control wired for it: its id, its label and its
 * error. `null` outside a `Field`, where the control names itself.
 */
export type FieldControl = {
  /** The control's id, which the label points at. */
  id: string;
  labelId: string;
  /**
   * The label's words, for what the control opens and names itself (a
   * date's month, a time's list), which the label element can't point at.
   */
  label: string;
  /** The error line's id, when there is one. */
  describedBy: string | undefined;
  invalid: boolean;
};

const FieldControlContext = createContext<FieldControl | null>(null);
export const FieldControlProvider = FieldControlContext.Provider;
export const useFieldControl = () => useContext(FieldControlContext);
