"use client";

import { createContext, useContext } from "react";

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
