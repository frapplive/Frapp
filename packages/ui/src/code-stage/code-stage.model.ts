import type { ReactNode } from "react";
import type { ScanCodeProps } from "../scan-code/scan-code.model";

export type CodeStageProps = {
  /** Whose form it is: the chapter's name, or the council's. An event's name. */
  name: string;
  /** What scanning it does: "Scan to sign up for rush", or why there is none. */
  line: string;
  /** `null` while there is none to scan: check-in has closed. */
  code: Omit<ScanCodeProps, "size"> | null;
  /**
   * Under it: its link as a person reads it out
   * ("app.frapp.live/f/94vqd4wd9a"), or how many have scanned it.
   */
  foot?: string | null;
  /** What there is to do about a code that isn't there. */
  children?: ReactNode;
  /** What puts it away. */
  close?: ReactNode;
};
